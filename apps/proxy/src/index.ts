import "dotenv/config";
import { serve } from "@hono/node-server";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { streamSSE } from "hono/streaming";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { AimdController } from "./aimd.js";
import {
    classifyRequest,
    getTierLimit,
    type PriorityTier,
} from "./classifier.js";
import {
    acquireConcurrencySlot,
    checkStorageHealth,
    getStorageMode,
    releaseConcurrencySlot,
    resetConcurrencySlots,
} from "./redis.js";

export interface TelemetryEvent {
    id: string;
    instanceId: string;
    timestamp: number;
    path: string;
    tier: PriorityTier;
    outcome: "ADMITTED" | "SHED_503" | "UPSTREAM_ERROR";
    statusCode: number;
    latencyMs: number;
    inflight: number;
    aimdLimit: number;
    tierLimit: number;
}

const app = new Hono();
const port = Number(process.env.PORT ?? 4000);
const instanceId = process.env.INSTANCE_ID ?? `proxy-${port}`;

app.use("*", cors());

const aimd = new AimdController({
    initialLimit: 25,
    minLimit: 5,
    maxLimit: 100,
    targetLatencyMs: 150,
    decreaseFactor: 0.7,
});

const chaosState = {
    dbLatencyMs: 35,
    errorRate: 0.0,
};

let latestInflight = 0;
const recentEvents: TelemetryEvent[] = [];

function pushEvent(event: TelemetryEvent): void {
    recentEvents.push(event);
    if (recentEvents.length > 100) {
        recentEvents.shift();
    }
}

const aimdInterval = setInterval(() => {
    aimd.tick(latestInflight);
}, 500);

// 1. Liveness check
app.get("/health", (c) => {
    return c.json({
        status: "ok",
        service: "spillway-proxy",
        instanceId,
        storage: getStorageMode(),
        aimd: aimd.getSnapshot(),
        chaos: chaosState,
    });
});

// 2. Readiness check (verifies Redis connectivity when configured)
app.get("/ready", async (c) => {
    const storage = await checkStorageHealth();
    if (!storage.ok) {
        return c.json(
            { status: "unavailable", service: "spillway-proxy", instanceId, storage },
            503
        );
    }
    return c.json({
        status: "ready",
        service: "spillway-proxy",
        instanceId,
        storage,
    });
});

// 3. Chaos control endpoint
app.post("/admin/chaos", async (c) => {
    const body = await c.req.json<{ dbLatencyMs?: number; errorRate?: number }>();
    if (typeof body.dbLatencyMs === "number") {
        chaosState.dbLatencyMs = Math.max(0, Math.min(5000, body.dbLatencyMs));
    }
    if (typeof body.errorRate === "number") {
        chaosState.errorRate = Math.max(0, Math.min(1, body.errorRate));
    }
    return c.json({ ok: true, instanceId, chaos: chaosState });
});

// 4. Reset inflight counters and recent telemetry
app.post("/admin/reset", async (c) => {
    await resetConcurrencySlots();
    latestInflight = 0;
    recentEvents.length = 0;
    return c.json({ ok: true, instanceId, inflight: 0 });
});

// 5. Simulated upstream service
app.all("/upstream/*", async (c) => {
    const jitter = 0.8 + Math.random() * 0.4;
    const delay = Math.round(chaosState.dbLatencyMs * jitter);
    await new Promise((resolve) => setTimeout(resolve, delay));

    if (Math.random() < chaosState.errorRate) {
        return c.json({ error: "Simulated upstream database failure" }, 502);
    }

    return c.json({
        ok: true,
        upstreamPath: c.req.path.replace("/upstream", ""),
        simulatedDelayMs: delay,
    });
});

// 6. Protected API gateway route
app.all("/api/*", async (c) => {
    const start = performance.now();
    const path = c.req.path;
    const tier = classifyRequest(path, c.req.header("X-Priority"));
    const currentAimdLimit = aimd.getLimit();
    const { tierLimit } = getTierLimit(tier, currentAimdLimit);

    const slot = await acquireConcurrencySlot(tierLimit);
    latestInflight = slot.inflight;

    if (!slot.admitted) {
        const latencyMs = Math.round(performance.now() - start);
        c.header("Retry-After", "2");
        c.header("X-Spillway-Decision", "SHED");
        c.header("X-Spillway-Tier", tier);
        c.header("X-Spillway-Instance", instanceId);

        pushEvent({
            id: crypto.randomUUID(),
            instanceId,
            timestamp: Date.now(),
            path,
            tier,
            outcome: "SHED_503",
            statusCode: 503,
            latencyMs,
            inflight: slot.inflight,
            aimdLimit: currentAimdLimit,
            tierLimit,
        });

        return c.json(
            {
                error: "Server overloaded — low-priority traffic shed by Spillway",
                instanceId,
                tier,
                inflight: slot.inflight,
                tierLimit,
                aimdLimit: currentAimdLimit,
            },
            503
        );
    }

    try {
        const upstreamUrl = new URL(c.req.url);
        upstreamUrl.pathname = path.replace(/^\/api/, "/upstream");

        const hasBody = c.req.method !== "GET" && c.req.method !== "HEAD";
        const bodyBuffer = hasBody ? await c.req.arrayBuffer() : undefined;

        const upstreamRes = await app.fetch(
            new Request(upstreamUrl.toString(), {
                method: c.req.method,
                headers: c.req.raw.headers,
                body: bodyBuffer,
            })
        );

        const latencyMs = Math.round(performance.now() - start);
        aimd.recordLatency(latencyMs);

        const outcome = upstreamRes.ok ? "ADMITTED" : "UPSTREAM_ERROR";
        pushEvent({
            id: crypto.randomUUID(),
            instanceId,
            timestamp: Date.now(),
            path,
            tier,
            outcome,
            statusCode: upstreamRes.status,
            latencyMs,
            inflight: slot.inflight,
            aimdLimit: currentAimdLimit,
            tierLimit,
        });

        const payload = await upstreamRes.json();
        c.header("X-Spillway-Decision", "ADMITTED");
        c.header("X-Spillway-Tier", tier);
        c.header("X-Spillway-Instance", instanceId);

        return c.json(
            {
                ...payload,
                spillway: {
                    instanceId,
                    tier,
                    inflight: slot.inflight,
                    tierLimit,
                    aimdLimit: currentAimdLimit,
                    latencyMs,
                },
            },
            upstreamRes.status as ContentfulStatusCode
        );
    } finally {
        latestInflight = await releaseConcurrencySlot();
    }
});

// 7. Server-Sent Events telemetry stream
app.get("/events", (c) => {
    return streamSSE(c, async (stream) => {
        let lastSentTimestamp = 0;

        while (true) {
            const freshEvents = recentEvents.filter(
                (e) => e.timestamp > lastSentTimestamp
            );
            if (freshEvents.length > 0) {
                lastSentTimestamp = freshEvents[freshEvents.length - 1].timestamp;
            }

            await stream.writeSSE({
                event: "telemetry",
                data: JSON.stringify({
                    instanceId,
                    timestamp: Date.now(),
                    inflight: latestInflight,
                    aimd: aimd.getSnapshot(),
                    chaos: chaosState,
                    storage: getStorageMode(),
                    events: freshEvents.slice(-25),
                }),
            });

            await stream.sleep(250);
        }
    });
});

const server = serve({ fetch: app.fetch, port }, (info) => {
    console.log(
        `Spillway [${instanceId}] listening on http://localhost:${info.port} (${getStorageMode()})`
    );
});

process.on("SIGINT", () => {
    clearInterval(aimdInterval);
    server.close();
    process.exit(0);
});