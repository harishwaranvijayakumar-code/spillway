import "dotenv/config";
import { relative } from "node:path";
import { fileURLToPath } from "node:url";
import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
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
    timestamp: number;
    instanceId: string;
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

app.use(
    "*",
    cors({
        origin: "*",
        exposeHeaders: [
            "X-Spillway-Decision",
            "X-Spillway-Tier",
            "X-Spillway-Instance",
            "Retry-After",
        ],
    })
);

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

const trafficState = {
    rps: 0,
    expiresAt: 0,
};

const TRAFFIC_ROUTES = [
    "/api/checkout", // CRITICAL (20%)
    "/api/feed", // STANDARD (40%)
    "/api/feed",
    "/api/analytics", // BACKGROUND (40%)
    "/api/analytics",
];

const DB_POOL_CAPACITY = 18;
let activeUpstreamQueries = 0;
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

const trafficInterval = setInterval(() => {
    if (trafficState.rps <= 0) return;
    if (Date.now() > trafficState.expiresAt) {
        trafficState.rps = 0;
        return;
    }

    const batchCount = Math.max(1, Math.round(trafficState.rps / 10));
    for (let i = 0; i < batchCount; i++) {
        const route =
            TRAFFIC_ROUTES[Math.floor(Math.random() * TRAFFIC_ROUTES.length)];
        void app.fetch(new Request(`http://localhost:${port}${route}`));
    }
}, 100);

// 1. Liveness check
app.get("/health", (c) => {
    return c.json({
        status: "ok",
        service: "spillway-proxy",
        instanceId,
        storage: getStorageMode(),
        aimd: aimd.getSnapshot(),
        chaos: chaosState,
        traffic: {
            rps: trafficState.rps,
            remainingSec:
                trafficState.rps > 0
                    ? Math.max(0, Math.ceil((trafficState.expiresAt - Date.now()) / 1000))
                    : 0,
        },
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

// 4. Built-in traffic generator endpoint (auto-expires after max 60s)
app.post("/admin/traffic", async (c) => {
    const body = await c.req.json<{ rps?: number; durationSec?: number }>();
    if (typeof body.rps === "number") {
        trafficState.rps = Math.max(0, Math.min(250, Math.round(body.rps)));
        const durationSec = Math.max(5, Math.min(60, body.durationSec ?? 45));
        trafficState.expiresAt =
            trafficState.rps > 0 ? Date.now() + durationSec * 1000 : 0;
    }
    return c.json({
        ok: true,
        instanceId,
        traffic: {
            rps: trafficState.rps,
            remainingSec:
                trafficState.rps > 0
                    ? Math.max(0, Math.ceil((trafficState.expiresAt - Date.now()) / 1000))
                    : 0,
        },
    });
});

// 5. Reset traffic, chaos, inflight counter & event buffer
app.post("/admin/reset", async (c) => {
    trafficState.rps = 0;
    trafficState.expiresAt = 0;
    chaosState.dbLatencyMs = 35;
    chaosState.errorRate = 0;
    await resetConcurrencySlots();
    latestInflight = 0;
    recentEvents.length = 0;
    return c.json({ ok: true, instanceId, inflight: 0 });
});

// 6. Simulated upstream service with realistic connection-pool queueing
app.all("/upstream/*", async (c) => {
    activeUpstreamQueries += 1;
    try {
        const queueDepth = Math.max(0, activeUpstreamQueries - DB_POOL_CAPACITY);
        const queueingPenaltyMs = queueDepth * 14;
        const jitter = 0.85 + Math.random() * 0.3;
        const delay = Math.round(
            chaosState.dbLatencyMs * jitter + queueingPenaltyMs
        );

        await new Promise((resolve) => setTimeout(resolve, delay));

        if (Math.random() < chaosState.errorRate) {
            return c.json({ error: "Simulated upstream database failure" }, 502);
        }

        return c.json({
            ok: true,
            upstreamPath: c.req.path.replace("/upstream", ""),
            simulatedDelayMs: delay,
            queueDepth,
        });
    } finally {
        activeUpstreamQueries = Math.max(0, activeUpstreamQueries - 1);
    }
});

// 7. Protected API gateway route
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
            timestamp: Date.now(),
            instanceId,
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
            timestamp: Date.now(),
            instanceId,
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

// 8. Server-Sent Events telemetry stream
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
                    timestamp: Date.now(),
                    instanceId,
                    inflight: latestInflight,
                    aimd: aimd.getSnapshot(),
                    chaos: chaosState,
                    traffic: {
                        rps: trafficState.rps,
                        remainingSec:
                            trafficState.rps > 0
                                ? Math.max(
                                    0,
                                    Math.ceil((trafficState.expiresAt - Date.now()) / 1000)
                                )
                                : 0,
                    },
                    storage: getStorageMode(),
                    events: freshEvents.slice(-25),
                }),
            });

            await stream.sleep(250);
        }
    });
});

// 9. Serve compiled Next.js static UI when built (single-service deployment)
const webOutDir = relative(
    process.cwd(),
    fileURLToPath(new URL("../../web/out", import.meta.url))
);
app.use("/*", serveStatic({ root: webOutDir }));

const server = serve({ fetch: app.fetch, port }, (info) => {
    console.log(
        `Spillway [${instanceId}] listening on http://localhost:${info.port} (${getStorageMode()})`
    );
});

process.on("SIGINT", () => {
    clearInterval(aimdInterval);
    clearInterval(trafficInterval);
    server.close();
    process.exit(0);
});