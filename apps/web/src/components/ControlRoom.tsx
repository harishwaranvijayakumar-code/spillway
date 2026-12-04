"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
    Activity,
    Flame,
    Gauge,
    RotateCcw,
    ShieldAlert,
    Zap,
} from "lucide-react";
import { AimdChart, type TelemetryPoint } from "./AimdChart";

type PriorityTier = "CRITICAL" | "STANDARD" | "BACKGROUND";

interface TelemetryEvent {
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

interface TelemetryPayload {
    timestamp: number;
    instanceId: string;
    inflight: number;
    storage: "upstash-redis" | "memory-fallback";
    aimd: {
        limit: number;
        minLimit: number;
        maxLimit: number;
        p95LatencyMs: number;
        targetLatencyMs: number;
    };
    chaos: {
        dbLatencyMs: number;
        errorRate: number;
    };
    traffic?: {
        rps: number;
        remainingSec: number;
    };
    events: TelemetryEvent[];
}

const PROXY_URL =
    process.env.NEXT_PUBLIC_PROXY_URL ?? "http://localhost:4000";

export function ControlRoom() {
    const [connected, setConnected] = useState(false);
    const [telemetry, setTelemetry] = useState<TelemetryPayload | null>(null);
    const [history, setHistory] = useState<TelemetryPoint[]>([]);
    const [feed, setFeed] = useState<TelemetryEvent[]>([]);
    const [rpsInput, setRpsInput] = useState(0);
    const [latencyInput, setLatencyInput] = useState(35);
    const seenIds = useRef<Set<string>>(new Set());

    useEffect(() => {
        const source = new EventSource(`${PROXY_URL}/events`);

        source.onopen = () => setConnected(true);
        source.onerror = () => setConnected(false);

        source.addEventListener("telemetry", (raw) => {
            setConnected(true);
            const data: TelemetryPayload = JSON.parse(raw.data);
            setTelemetry(data);

            setHistory((prev) => [
                ...prev.slice(-59),
                {
                    timestamp: data.timestamp,
                    aimdLimit: data.aimd.limit,
                    inflight: data.inflight,
                    p95LatencyMs: data.aimd.p95LatencyMs,
                },
            ]);

            if (data.events.length > 0) {
                const unseen = data.events.filter((ev) => !seenIds.current.has(ev.id));
                if (unseen.length > 0) {
                    unseen.forEach((ev) => seenIds.current.add(ev.id));
                    if (seenIds.current.size > 500) {
                        seenIds.current.clear();
                    }
                    setFeed((prev) => [...unseen.reverse(), ...prev].slice(0, 60));
                }
            }
        });

        return () => source.close();
    }, []);

    const tierStats = useMemo(() => {
        const base: Record<PriorityTier, { admitted: number; shed: number }> = {
            CRITICAL: { admitted: 0, shed: 0 },
            STANDARD: { admitted: 0, shed: 0 },
            BACKGROUND: { admitted: 0, shed: 0 },
        };
        for (const ev of feed) {
            if (ev.outcome === "SHED_503") base[ev.tier].shed += 1;
            else base[ev.tier].admitted += 1;
        }
        return base;
    }, [feed]);

    async function updateTraffic(rps: number, durationSec = 45) {
        setRpsInput(rps);
        await fetch(`${PROXY_URL}/admin/traffic`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ rps, durationSec }),
        });
    }

    async function updateLatency(dbLatencyMs: number) {
        setLatencyInput(dbLatencyMs);
        await fetch(`${PROXY_URL}/admin/chaos`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ dbLatencyMs }),
        });
    }

    async function triggerFlashSale() {
        await updateLatency(120);
        await updateTraffic(220, 20);
    }

    async function triggerDbDegradation() {
        await updateLatency(380);
        await updateTraffic(90, 25);
    }

    async function resetAll() {
        setRpsInput(0);
        setLatencyInput(35);
        setFeed([]);
        setHistory([]);
        seenIds.current.clear();
        await fetch(`${PROXY_URL}/admin/reset`, { method: "POST" });
    }

    const aimdLimit = telemetry?.aimd.limit ?? 25;
    const inflight = telemetry?.inflight ?? 0;
    const p95 = telemetry?.aimd.p95LatencyMs ?? 0;

    return (
        <div className="mx-auto max-w-7xl space-y-6 px-4 py-10 sm:px-6 lg:px-8">
            {/* Control Room Header */}
            <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/[0.08] pb-6">
                <div>
                    <div className="flex items-center gap-2 text-xs font-medium text-cyan-400">
                        <span
                            className={`h-2 w-2 rounded-full ${connected ? "animate-pulse bg-cyan-400" : "bg-rose-400"
                                }`}
                        />
                        <span>{connected ? "Live SSE Telemetry Connected" : "Proxy Offline"}</span>
                    </div>
                    <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
                        Chaos Control Room.
                    </h1>
                    <p className="mt-1 text-sm text-zinc-400">
                        Inject traffic surges or downstream latency to observe priority load shedding in real time.
                    </p>
                </div>

                <div className="flex items-center gap-2.5 font-mono text-xs">
                    <span className="rounded-xl border border-white/10 bg-[#111113] px-3 py-1.5 text-zinc-300">
                        {telemetry?.instanceId ?? "proxy-4000"}
                    </span>
                    <span className="rounded-xl border border-cyan-500/25 bg-cyan-500/10 px-3 py-1.5 text-cyan-300">
                        {telemetry?.storage ?? "connecting..."}
                    </span>
                </div>
            </div>

            {/* KPI Strip */}
            <section className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                <div className="rounded-2xl border border-white/[0.08] bg-[#111113] p-5">
                    <div className="flex items-center justify-between text-xs text-zinc-400">
                        <span>AIMD Concurrency Limit</span>
                        <Gauge className="h-4 w-4 text-cyan-400" />
                    </div>
                    <div className="mt-2.5 font-mono text-3xl font-bold text-cyan-400">
                        {aimdLimit}{" "}
                        <span className="text-xs font-normal text-zinc-500">slots</span>
                    </div>
                    <p className="mt-1 font-mono text-[11px] text-zinc-500">
                        Std: {Math.floor(aimdLimit * 0.85)} · Bg:{" "}
                        {Math.floor(aimdLimit * 0.65)}
                    </p>
                </div>

                <div className="rounded-2xl border border-white/[0.08] bg-[#111113] p-5">
                    <div className="flex items-center justify-between text-xs text-zinc-400">
                        <span>Active In-Flight</span>
                        <Activity className="h-4 w-4 text-violet-400" />
                    </div>
                    <div className="mt-2.5 font-mono text-3xl font-bold text-violet-400">
                        {inflight}{" "}
                        <span className="text-xs font-normal text-zinc-500">
                            / {aimdLimit}
                        </span>
                    </div>
                    <p className="mt-1 font-mono text-[11px] text-zinc-500">
                        Utilization:{" "}
                        {Math.min(100, Math.round((inflight / Math.max(1, aimdLimit)) * 100))}
                        %
                    </p>
                </div>

                <div className="rounded-2xl border border-white/[0.08] bg-[#111113] p-5">
                    <div className="flex items-center justify-between text-xs text-zinc-400">
                        <span>Upstream p95 RTT</span>
                        <Zap className="h-4 w-4 text-pink-400" />
                    </div>
                    <div
                        className={`mt-2.5 font-mono text-3xl font-bold ${p95 >= (telemetry?.aimd.targetLatencyMs ?? 150)
                                ? "text-rose-400"
                                : "text-pink-400"
                            }`}
                    >
                        {p95} <span className="text-xs font-normal text-zinc-500">ms</span>
                    </div>
                    <p className="mt-1 font-mono text-[11px] text-zinc-500">
                        Target ceiling: {telemetry?.aimd.targetLatencyMs ?? 150} ms
                    </p>
                </div>

                <div className="rounded-2xl border border-white/[0.08] bg-[#111113] p-5">
                    <div className="flex items-center justify-between text-xs text-zinc-400">
                        <span>Simulated Traffic</span>
                        <Flame className="h-4 w-4 text-amber-400" />
                    </div>
                    <div className="mt-2.5 font-mono text-3xl font-bold text-white">
                        {telemetry?.traffic?.rps ?? rpsInput}{" "}
                        <span className="text-xs font-normal text-zinc-500">req/s</span>
                    </div>
                    <p className="mt-1 font-mono text-[11px] text-zinc-500">
                        DB delay: {telemetry?.chaos.dbLatencyMs ?? latencyInput} ms
                        {telemetry?.traffic?.remainingSec
                            ? ` · ${telemetry.traffic.remainingSec}s`
                            : ""}
                    </p>
                </div>
            </section>

            {/* Chaos Controls Bar */}
            <section className="rounded-2xl border border-white/[0.08] bg-[#111113] p-6">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-4">
                    <div>
                        <h2 className="text-base font-semibold text-white">
                            Traffic &amp; Fault Injection
                        </h2>
                        <p className="text-xs text-zinc-400">
                            Simulate sudden launch traffic or slow upstream queries
                        </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2.5">
                        <button
                            onClick={triggerFlashSale}
                            className="rounded-xl bg-white px-4 py-2 text-xs font-semibold text-black transition hover:bg-zinc-200"
                        >
                            Flash Sale Spike (220 req/s)
                        </button>
                        <button
                            onClick={triggerDbDegradation}
                            className="rounded-xl border border-violet-400/30 bg-violet-500/15 px-4 py-2 text-xs font-semibold text-violet-200 transition hover:bg-violet-500/25"
                        >
                            DB Slowdown (380 ms)
                        </button>
                        <button
                            onClick={resetAll}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-zinc-900 px-3.5 py-2 text-xs font-medium text-zinc-200 transition hover:bg-zinc-800"
                        >
                            <RotateCcw className="h-3.5 w-3.5" />
                            Reset
                        </button>
                    </div>
                </div>

                <div className="mt-5 grid gap-6 md:grid-cols-2">
                    <div>
                        <div className="mb-2 flex justify-between text-xs">
                            <span className="font-medium text-zinc-300">
                                Simulated Traffic Rate
                            </span>
                            <span className="font-mono text-cyan-400">{rpsInput} req/s</span>
                        </div>
                        <input
                            type="range"
                            min={0}
                            max={250}
                            step={10}
                            value={rpsInput}
                            onChange={(e) => void updateTraffic(Number(e.target.value))}
                            className="w-full accent-cyan-400"
                        />
                    </div>

                    <div>
                        <div className="mb-2 flex justify-between text-xs">
                            <span className="font-medium text-zinc-300">
                                Upstream DB Latency
                            </span>
                            <span className="font-mono text-pink-400">{latencyInput} ms</span>
                        </div>
                        <input
                            type="range"
                            min={10}
                            max={600}
                            step={15}
                            value={latencyInput}
                            onChange={(e) => void updateLatency(Number(e.target.value))}
                            className="w-full accent-pink-400"
                        />
                    </div>
                </div>
            </section>

            {/* Priority Tier Survival Cards */}
            <section className="grid gap-4 md:grid-cols-3">
                {(
                    [
                        {
                            tier: "CRITICAL" as PriorityTier,
                            route: "/api/checkout",
                            cap: "100% AIMD band",
                            badge: "text-cyan-300 border-cyan-500/30 bg-cyan-500/10",
                        },
                        {
                            tier: "STANDARD" as PriorityTier,
                            route: "/api/feed",
                            cap: "85% AIMD band",
                            badge: "text-violet-300 border-violet-500/30 bg-violet-500/10",
                        },
                        {
                            tier: "BACKGROUND" as PriorityTier,
                            route: "/api/analytics",
                            cap: "65% AIMD band",
                            badge: "text-pink-300 border-pink-500/30 bg-pink-500/10",
                        },
                    ] as const
                ).map((item) => {
                    const stats = tierStats[item.tier];
                    const total = stats.admitted + stats.shed;
                    const successPct =
                        total === 0 ? 100 : Math.round((stats.admitted / total) * 100);

                    return (
                        <div
                            key={item.tier}
                            className="rounded-2xl border border-white/[0.08] bg-[#111113] p-5"
                        >
                            <div className="flex items-center justify-between">
                                <span
                                    className={`rounded-md border px-2 py-0.5 font-mono text-[11px] font-bold ${item.badge}`}
                                >
                                    {item.tier}
                                </span>
                                <span className="font-mono text-[11px] text-zinc-400">
                                    {item.cap}
                                </span>
                            </div>
                            <p className="mt-2 font-mono text-xs text-zinc-400">
                                {item.route}
                            </p>
                            <div className="mt-4 flex items-baseline justify-between">
                                <span className="font-mono text-3xl font-bold text-white">
                                    {successPct}%{" "}
                                    <span className="text-xs font-normal text-zinc-400">
                                        admitted
                                    </span>
                                </span>
                                <span className="font-mono text-xs text-zinc-400">
                                    {stats.admitted} ok ·{" "}
                                    <span className="text-rose-400">{stats.shed} shed</span>
                                </span>
                            </div>
                        </div>
                    );
                })}
            </section>

            {/* Chart + Live Stream */}
            <section className="grid gap-6 lg:grid-cols-5">
                <div className="lg:col-span-3">
                    <AimdChart
                        history={history}
                        targetLatencyMs={telemetry?.aimd.targetLatencyMs ?? 150}
                        maxLimit={telemetry?.aimd.maxLimit ?? 100}
                    />
                </div>

                <div className="rounded-2xl border border-white/[0.08] bg-[#111113] p-6 lg:col-span-2">
                    <div className="mb-4 flex items-center justify-between">
                        <h2 className="text-base font-semibold text-white">
                            Live Request Stream
                        </h2>
                        <span className="font-mono text-[11px] text-zinc-500">
                            latest {feed.length}
                        </span>
                    </div>

                    <div className="h-56 space-y-2 overflow-y-auto pr-1 font-mono text-xs">
                        {feed.length === 0 ? (
                            <div className="flex h-full flex-col items-center justify-center text-center text-zinc-500">
                                <ShieldAlert className="mb-2 h-5 w-5 text-zinc-600" />
                                <p>No live requests yet.</p>
                                <p className="mt-1 text-[11px]">
                                    Trigger a Flash Sale Spike above to watch load shedding.
                                </p>
                            </div>
                        ) : (
                            feed.map((ev) => {
                                const isShed = ev.outcome === "SHED_503";
                                return (
                                    <div
                                        key={ev.id}
                                        className={`flex items-center justify-between rounded-xl border px-3 py-2 ${isShed
                                                ? "border-rose-500/25 bg-rose-950/25 text-rose-200"
                                                : "border-white/[0.06] bg-black/60 text-zinc-300"
                                            }`}
                                    >
                                        <div className="flex items-center gap-2 truncate">
                                            <span
                                                className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${ev.tier === "CRITICAL"
                                                        ? "bg-cyan-500/20 text-cyan-300"
                                                        : ev.tier === "STANDARD"
                                                            ? "bg-violet-500/20 text-violet-300"
                                                            : "bg-pink-500/20 text-pink-300"
                                                    }`}
                                            >
                                                {ev.tier.slice(0, 4)}
                                            </span>
                                            <span className="truncate text-zinc-200">{ev.path}</span>
                                        </div>
                                        <div className="flex shrink-0 items-center gap-2.5 text-[11px]">
                                            <span className="text-zinc-500">{ev.latencyMs}ms</span>
                                            <span
                                                className={
                                                    isShed
                                                        ? "font-semibold text-rose-400"
                                                        : "text-cyan-400"
                                                }
                                            >
                                                {isShed ? "503 SHED" : "200 OK"}
                                            </span>
                                        </div>
                                    </div>
                                );
                            })
                        )}
                    </div>
                </div>
            </section>
        </div>
    );
}