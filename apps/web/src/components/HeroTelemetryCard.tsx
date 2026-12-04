"use client";

import { useEffect, useState } from "react";
import { Check, ArrowUpRight } from "lucide-react";

const PROXY_URL =
    process.env.NEXT_PUBLIC_PROXY_URL ?? "http://localhost:4000";

interface LiveStats {
    connected: boolean;
    aimdLimit: number;
    inflight: number;
    p95LatencyMs: number;
    storage: string;
}

export function HeroTelemetryCard() {
    const [stats, setStats] = useState<LiveStats>({
        connected: false,
        aimdLimit: 25,
        inflight: 4,
        p95LatencyMs: 38,
        storage: "upstash-redis",
    });

    useEffect(() => {
        const source = new EventSource(`${PROXY_URL}/events`);
        source.onopen = () =>
            setStats((prev) => ({ ...prev, connected: true }));
        source.onerror = () =>
            setStats((prev) => ({ ...prev, connected: false }));

        source.addEventListener("telemetry", (raw) => {
            const data = JSON.parse(raw.data);
            setStats({
                connected: true,
                aimdLimit: data.aimd?.limit ?? 25,
                inflight: data.inflight ?? 0,
                p95LatencyMs: data.aimd?.p95LatencyMs || 35,
                storage: data.storage ?? "upstash-redis",
            });
        });

        return () => source.close();
    }, []);

    const bars = [42, 65, 54, 88, 72, 95, 60];

    return (
        <div className="relative mx-auto w-full max-w-md py-6 lg:mx-0">
            {/* Subtle Apple Spectrum ambient glow behind the card */}
            <div className="pointer-events-none absolute -inset-4 rounded-full bg-gradient-to-tr from-cyan-500/15 via-violet-500/15 to-pink-500/15 blur-3xl" />

            {/* Top-Right Overlapping Frosted Dark Status Pill */}
            <div className="absolute -top-1 right-0 z-20 rounded-2xl border border-white/15 bg-zinc-900/90 px-4 py-3 shadow-2xl backdrop-blur-xl sm:-right-4">
                <p className="text-[11px] font-medium text-zinc-400">
                    Concurrency control
                </p>
                <div className="mt-1 flex items-center gap-2">
                    <span
                        className={`h-2 w-2 rounded-full ${stats.connected ? "animate-pulse bg-cyan-400" : "bg-violet-400"
                            }`}
                    />
                    <span className="font-mono text-xs font-semibold text-white">
                        AIMD ceiling: {stats.aimdLimit} slots
                    </span>
                </div>
            </div>

            {/* Main Tilted Crisp White Card */}
            <div className="relative z-10 -rotate-2 rounded-3xl border border-black/10 bg-[#F8F8F6] p-6 text-zinc-950 shadow-[0_25px_70px_-15px_rgba(0,0,0,0.9)] transition-transform duration-300 hover:rotate-0 sm:p-7">
                <div className="flex items-center gap-3.5">
                    <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-zinc-950 font-mono text-sm font-bold text-cyan-300">
                        SW
                    </div>
                    <div>
                        <h3 className="text-base font-bold tracking-tight text-zinc-950">
                            Spillway Edge Shield
                        </h3>
                        <p className="text-xs text-zinc-500">
                            Priority load-shedding &amp; Lua slot meter
                        </p>
                    </div>
                </div>

                <p className="mt-6 font-mono text-[11px] font-semibold tracking-wider text-zinc-400 uppercase">
                    Active Priority Tiers
                </p>

                <div className="mt-3 divide-y divide-zinc-200/80">
                    <div className="flex items-center justify-between py-3">
                        <div className="flex items-center gap-3">
                            <span className="flex h-6 w-6 items-center justify-center rounded-md bg-zinc-200/80 font-mono text-[11px] font-semibold text-zinc-700">
                                01
                            </span>
                            <div>
                                <p className="text-sm font-semibold text-zinc-900">
                                    Critical checkout path
                                </p>
                                <p className="font-mono text-[11px] text-zinc-500">
                                    100% AIMD capacity reserved
                                </p>
                            </div>
                        </div>
                        <Check className="h-4 w-4 text-cyan-600" />
                    </div>

                    <div className="flex items-center justify-between py-3">
                        <div className="flex items-center gap-3">
                            <span className="flex h-6 w-6 items-center justify-center rounded-md bg-zinc-200/80 font-mono text-[11px] font-semibold text-zinc-700">
                                02
                            </span>
                            <div>
                                <p className="text-sm font-semibold text-zinc-900">
                                    Standard API reads
                                </p>
                                <p className="font-mono text-[11px] text-zinc-500">
                                    Shed at 85% saturation
                                </p>
                            </div>
                        </div>
                        <Check className="h-4 w-4 text-violet-600" />
                    </div>

                    <div className="flex items-center justify-between py-3">
                        <div className="flex items-center gap-3">
                            <span className="flex h-6 w-6 items-center justify-center rounded-md bg-zinc-200/80 font-mono text-[11px] font-semibold text-zinc-700">
                                03
                            </span>
                            <div>
                                <p className="text-sm font-semibold text-zinc-900">
                                    Background analytics
                                </p>
                                <p className="font-mono text-[11px] text-zinc-500">
                                    Shed first at 65% with 503
                                </p>
                            </div>
                        </div>
                        <ArrowUpRight className="h-4 w-4 text-pink-600" />
                    </div>
                </div>

                <div className="mt-5 flex items-center justify-between border-t border-zinc-200/80 pt-4">
                    <span className="font-mono text-[11px] text-zinc-500">
                        p95 RTT: {stats.p95LatencyMs} ms
                    </span>
                    <span className="rounded-full bg-cyan-500/15 px-3 py-1 font-mono text-[11px] font-semibold text-cyan-800">
                        {stats.storage}
                    </span>
                </div>
            </div>

            {/* Bottom-Left Overlapping Spectrum Bar Card */}
            <div className="absolute -bottom-2 left-0 z-20 rounded-2xl border border-white/15 bg-zinc-900/95 px-4 py-3.5 shadow-2xl backdrop-blur-xl sm:-left-6">
                <p className="text-[11px] font-medium text-zinc-400">
                    In-flight slots ({stats.inflight}/{stats.aimdLimit})
                </p>
                <p className="mt-0.5 text-xs font-semibold text-white">
                    Traffic metered
                </p>
                <div className="mt-2.5 flex h-7 items-end gap-1.5">
                    {bars.map((height, idx) => (
                        <span
                            key={idx}
                            style={{ height: `${height}%` }}
                            className={`w-2 rounded-sm ${idx >= 5
                                    ? "bg-pink-400"
                                    : idx >= 3
                                        ? "bg-violet-400"
                                        : "bg-cyan-400"
                                }`}
                        />
                    ))}
                </div>
            </div>
        </div>
    );
}