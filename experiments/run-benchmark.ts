import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

interface RequestMetric {
    tier: "CRITICAL" | "STANDARD" | "BACKGROUND";
    status: number;
    latencyMs: number;
}

function percentile(values: number[], p: number): number {
    if (values.length === 0) return 0;
    const sorted = [...values].sort((a, b) => a - b);
    const idx = Math.min(sorted.length - 1, Math.floor(sorted.length * p));
    return Math.round(sorted[idx]);
}

async function waitForHealth(baseUrl: string, timeoutMs = 10_000): Promise<void> {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
        try {
            const res = await fetch(`${baseUrl}/health`);
            if (res.ok) return;
        } catch {
            // Server still booting
        }
        await new Promise((r) => setTimeout(r, 150));
    }
    throw new Error(`Timed out waiting for ${baseUrl}/health`);
}

async function runWorkload(
    baseUrl: string,
    mode: "unprotected" | "spillway",
    concurrency: number,
    durationMs: number
): Promise<RequestMetric[]> {
    const metrics: RequestMetric[] = [];
    const deadline = Date.now() + durationMs;

    const mix: Array<{ tier: RequestMetric["tier"]; route: string }> = [
        { tier: "CRITICAL", route: "/checkout" },
        { tier: "STANDARD", route: "/feed" },
        { tier: "STANDARD", route: "/feed" },
        { tier: "BACKGROUND", route: "/analytics" },
        { tier: "BACKGROUND", route: "/analytics" },
    ];

    const prefix = mode === "unprotected" ? "/upstream" : "/api";

    const workers = Array.from({ length: concurrency }, async (_, workerIdx) => {
        let cursor = workerIdx;
        while (Date.now() < deadline) {
            const target = mix[cursor % mix.length];
            cursor += 1;

            const t0 = performance.now();
            const res = await fetch(`${baseUrl}${prefix}${target.route}`);
            await res.arrayBuffer();
            const latencyMs = Math.round(performance.now() - t0);

            metrics.push({
                tier: target.tier,
                status: res.status,
                latencyMs,
            });
        }
    });

    await Promise.all(workers);
    return metrics;
}

function summarize(metrics: RequestMetric[]) {
    const tiers: RequestMetric["tier"][] = [
        "CRITICAL",
        "STANDARD",
        "BACKGROUND",
    ];
    return tiers.map((tier) => {
        const subset = metrics.filter((m) => m.tier === tier);
        const ok = subset.filter((m) => m.status === 200);
        const shed = subset.filter((m) => m.status === 503);
        const okLatencies = ok.map((m) => m.latencyMs);

        return {
            tier,
            total: subset.length,
            admitted: ok.length,
            shed503: shed.length,
            survivalPct:
                subset.length === 0 ? 0 : Math.round((ok.length / subset.length) * 100),
            p50Ms: percentile(okLatencies, 0.5),
            p95Ms: percentile(okLatencies, 0.95),
        };
    });
}

async function main() {
    const port = 4099;
    const baseUrl = `http://localhost:${port}`;

    // Spawn an isolated proxy process using deterministic in-memory metering
    const serverProc = spawn(
        process.execPath,
        ["--import", "tsx", "apps/proxy/src/index.ts"],
        {
            env: {
                ...process.env,
                PORT: String(port),
                INSTANCE_ID: "bench-4099",
                UPSTASH_REDIS_REST_URL: "",
                UPSTASH_REDIS_REST_TOKEN: "",
            },
            stdio: "ignore",
        }
    );

    try {
        await waitForHealth(baseUrl);

        console.log("\nRunning Phase A: Unprotected Baseline (48 concurrent callers, 5s)...");
        await fetch(`${baseUrl}/admin/reset`, { method: "POST" });
        const baselineRaw = await runWorkload(baseUrl, "unprotected", 48, 5_000);
        const baselineSummary = summarize(baselineRaw);

        console.log("Running Phase B: Spillway Shield Enabled (48 concurrent callers, 5s)...");
        await fetch(`${baseUrl}/admin/reset`, { method: "POST" });
        const spillwayRaw = await runWorkload(baseUrl, "spillway", 48, 5_000);
        const spillwaySummary = summarize(spillwayRaw);

        console.log("\n=== BENCHMARK RESULTS (48 Concurrent Workers · DB Pool = 18) ===");
        console.log("\n1. Unprotected Upstream (FIFO Queueing Collapse):");
        console.table(baselineSummary);

        console.log("2. Spillway Shield (Priority Bands + AIMD):");
        console.table(spillwaySummary);

        mkdirSync(resolve("experiments"), { recursive: true });
        writeFileSync(
            resolve("experiments/results.json"),
            JSON.stringify(
                {
                    timestamp: new Date().toISOString(),
                    concurrency: 48,
                    dbPoolCapacity: 18,
                    baseline: baselineSummary,
                    spillway: spillwaySummary,
                },
                null,
                2
            )
        );
        console.log("Saved structured report to experiments/results.json\n");
    } finally {
        serverProc.kill();
    }
}

void main();