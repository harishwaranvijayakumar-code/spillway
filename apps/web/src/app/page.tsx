import Link from "next/link";
import {
    Activity,
    ArrowRight,
    ArrowUpRight,
    Cpu,
    Database,
    Gauge,
    Layers,
    Pause,
    RotateCcw,
    ShieldCheck,
    Target,
} from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { HeroTelemetryCard } from "@/components/HeroTelemetryCard";

export default function HomePage() {
    const capabilities = [
        {
            icon: Layers,
            accent: "text-cyan-400 bg-cyan-500/15",
            title: "Priority classification",
            description:
                "Segment incoming requests into Critical, Standard, and Background tiers so checkout flows never compete with analytics.",
            cta: "Inspect tier rules",
        },
        {
            icon: Gauge,
            accent: "text-violet-400 bg-violet-500/15",
            title: "AIMD concurrency",
            description:
                "Probe capacity gradually during healthy traffic and cut concurrency limits sharply the millisecond p95 latency spikes.",
            cta: "How AIMD adapts",
        },
        {
            icon: Database,
            accent: "text-pink-400 bg-pink-500/15",
            title: "Atomic Redis Lua",
            description:
                "Enforce exact global concurrency ceilings across multiple proxy nodes using single-roundtrip Lua slot scripts.",
            cta: "Explore slot metering",
        },
        {
            icon: Cpu,
            accent: "text-cyan-400 bg-cyan-500/15",
            title: "Controlled chaos",
            description:
                "Inject artificial database latency and flash-sale traffic surges live to validate resilience before real outages hit.",
            cta: "Open chaos controls",
        },
        {
            icon: Activity,
            accent: "text-violet-400 bg-violet-500/15",
            title: "Live SSE telemetry",
            description:
                "Stream real-time admission decisions, 503 shed events, and p95 latency windows directly to the browser without polling.",
            cta: "View live stream",
        },
        {
            icon: ShieldCheck,
            accent: "text-pink-400 bg-pink-500/15",
            title: "Crash-safe leases",
            description:
                "Protect shared Redis counters with automatic TTL expiry so a crashed proxy node never permanently leaks capacity.",
            cta: "Explore recovery",
        },
    ];

    return (
        <div className="min-h-screen bg-black text-white">
            <Navbar />

            {/* 1. HERO SECTION */}
            <section className="mx-auto max-w-7xl px-4 pt-16 pb-24 sm:px-6 lg:px-8 lg:pt-24 lg:pb-32">
                <div className="grid items-center gap-14 lg:grid-cols-12">
                    <div className="lg:col-span-7">
                        <div className="inline-flex items-center gap-2 text-xs font-medium text-zinc-300">
                            <span className="h-2 w-2 rounded-full bg-cyan-400" />
                            <span>The adaptive load-shedding layer for APIs</span>
                        </div>

                        <h1 className="mt-5 text-5xl font-extrabold tracking-[-0.035em] text-white sm:text-6xl lg:text-[4.25rem] lg:leading-[1.04]">
                            Traffic under
                            <br />
                            control.
                        </h1>

                        <p className="mt-6 max-w-xl text-base leading-relaxed text-zinc-400 sm:text-lg">
                            Keep critical endpoints fast during sudden viral spikes. Classify
                            with priority tiers. Meter with Redis Lua. Shed excess load
                            before cascading failures begin.
                        </p>

                        <div className="mt-8 flex flex-wrap items-center gap-3.5">
                            <Link
                                href="/control-room"
                                className="inline-flex items-center gap-2 rounded-xl bg-white px-5 py-3 text-sm font-semibold text-black transition hover:bg-zinc-200"
                            >
                                Open Control Room
                                <ArrowRight className="h-4 w-4" />
                            </Link>
                            <a
                                href="#aimd-engine"
                                className="inline-flex items-center rounded-xl border border-white/15 bg-zinc-900/90 px-5 py-3 text-sm font-semibold text-white transition hover:bg-zinc-800"
                            >
                                Meet AIMD Engine
                            </a>
                        </div>

                        <p className="mt-8 text-xs text-zinc-500">
                            Priority-tiered shedding · Atomic Redis Lua · Adaptive concurrency limits
                        </p>
                    </div>

                    <div className="lg:col-span-5">
                        <HeroTelemetryCard />
                    </div>
                </div>
            </section>

            {/* 2. CAPABILITY GRID */}
            <section
                id="platform"
                className="mx-auto max-w-7xl border-t border-white/[0.08] px-4 py-24 sm:px-6 lg:px-8"
            >
                <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
                    <h2 className="max-w-2xl text-3xl font-extrabold tracking-[-0.03em] text-white sm:text-5xl sm:leading-[1.08]">
                        Everything your API needs to survive spikes. Everything you need to
                        stay fast.
                    </h2>
                    <p className="max-w-sm text-sm leading-relaxed text-zinc-400">
                        From the first incoming edge request to downstream database
                        recovery, Spillway keeps capacity bounded and observable.
                    </p>
                </div>

                <div className="mt-14 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
                    {capabilities.map((cap) => {
                        const Icon = cap.icon;
                        return (
                            <div
                                key={cap.title}
                                className="flex flex-col justify-between rounded-2xl border border-white/[0.07] bg-[#141416] p-7 transition hover:border-white/20"
                            >
                                <div>
                                    <div
                                        className={`flex h-10 w-10 items-center justify-center rounded-xl ${cap.accent}`}
                                    >
                                        <Icon className="h-5 w-5" />
                                    </div>
                                    <h3 className="mt-6 text-lg font-bold tracking-tight text-white">
                                        {cap.title}
                                    </h3>
                                    <p className="mt-2.5 text-sm leading-relaxed text-zinc-400">
                                        {cap.description}
                                    </p>
                                </div>

                                <Link
                                    href="/control-room"
                                    className="mt-8 inline-flex items-center gap-1 text-xs font-semibold text-white underline decoration-white/30 underline-offset-4 transition hover:decoration-white"
                                >
                                    {cap.cta}
                                    <ArrowUpRight className="h-3.5 w-3.5" />
                                </Link>
                            </div>
                        );
                    })}
                </div>
            </section>

            {/* 3. WARM ALABASTER 3-STEP SECTION */}
            <section
                id="how-it-works"
                className="bg-[#F6F6F3] py-24 text-zinc-950"
            >
                <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
                    <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
                        <h2 className="text-3xl font-extrabold tracking-[-0.03em] text-zinc-950 sm:text-5xl">
                            From surge to stability.
                        </h2>
                        <p className="max-w-sm text-sm leading-relaxed text-zinc-600">
                            A deterministic path from edge classification to real-time
                            concurrency adaptation.
                        </p>
                    </div>

                    <div className="mt-14 grid gap-8 md:grid-cols-3">
                        {[
                            {
                                step: "01. Classify priority",
                                desc: "Tag requests at the proxy boundary into Critical (100%), Standard (85%), and Background (65%) capacity bands.",
                                badgeBg: "bg-cyan-300",
                                symbol: "✳",
                            },
                            {
                                step: "02. Meter via Redis Lua",
                                desc: "Acquire in-flight slots atomically in a single Redis EVALSHA script so concurrent nodes never overshoot.",
                                badgeBg: "bg-violet-300",
                                symbol: "⌘",
                            },
                            {
                                step: "03. Adapt with AIMD",
                                desc: "Continuously sample p95 latency every 500ms, shrinking concurrency limits on saturation and recovering smoothly.",
                                badgeBg: "bg-pink-300",
                                symbol: "✓",
                            },
                        ].map((item) => (
                            <div key={item.step}>
                                <div className="flex h-48 items-center justify-center rounded-2xl bg-[#161618] shadow-sm">
                                    <div className="flex h-24 w-24 items-center justify-center rounded-full border border-white/10">
                                        <div
                                            className={`flex h-12 w-12 items-center justify-center rounded-xl text-xl font-bold text-zinc-950 ${item.badgeBg}`}
                                        >
                                            {item.symbol}
                                        </div>
                                    </div>
                                </div>
                                <h3 className="mt-5 text-base font-bold text-zinc-950">
                                    {item.step}
                                </h3>
                                <p className="mt-2 text-sm leading-relaxed text-zinc-600">
                                    {item.desc}
                                </p>
                            </div>
                        ))}
                    </div>
                </div>
            </section>

            {/* 4. AIMD ENGINE SHOWCASE */}
            <section
                id="aimd-engine"
                className="mx-auto max-w-7xl px-4 py-24 sm:px-6 lg:px-8"
            >
                <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
                    <h2 className="max-w-xl text-3xl font-extrabold tracking-[-0.03em] text-white sm:text-5xl sm:leading-[1.08]">
                        Meet AIMD. The feedback loop behind your gateway.
                    </h2>
                    <p className="max-w-sm text-sm leading-relaxed text-zinc-400">
                        Inspired by Netflix adaptive concurrency limits and TCP congestion
                        control—no brittle static rate caps.
                    </p>
                </div>

                <div className="mt-12 rounded-3xl border border-white/[0.08] bg-[#141416] p-8 sm:p-12">
                    <div className="grid items-center gap-10 lg:grid-cols-12">
                        <div className="lg:col-span-6">
                            <div className="inline-flex items-center gap-2 text-xs font-medium text-violet-300">
                                <span className="h-2 w-2 rounded-full bg-violet-400" />
                                <span>Closed-loop latency feedback</span>
                            </div>

                            <h3 className="mt-4 text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
                                Probe gently.
                                <br />
                                Back off fast.
                            </h3>

                            <p className="mt-4 text-sm leading-relaxed text-zinc-400">
                                Static rate limits fail when downstream databases slow down.
                                Spillway watches live p95 round-trip times, cutting concurrency
                                immediately on congestion while keeping checkout traffic flowing.
                            </p>

                            <Link
                                href="/control-room"
                                className="spectrum-gradient mt-7 inline-flex items-center gap-2 rounded-xl px-5 py-3 text-sm font-bold text-black transition hover:opacity-90"
                            >
                                Test in Control Room
                                <ArrowRight className="h-4 w-4" />
                            </Link>
                        </div>

                        <div className="lg:col-span-6">
                            <div className="rounded-2xl border border-white/10 bg-[#0B0B0C] p-6 font-mono text-xs">
                                <div className="flex items-center justify-between border-b border-white/10 pb-3.5">
                                    <div className="flex items-center gap-1.5">
                                        <span className="h-2.5 w-2.5 rounded-full bg-zinc-700" />
                                        <span className="h-2.5 w-2.5 rounded-full bg-zinc-700" />
                                        <span className="h-2.5 w-2.5 rounded-full bg-zinc-700" />
                                    </div>
                                    <span className="text-[10px] tracking-widest text-zinc-500 uppercase">
                                        AIMD LOOP · 500MS TICK
                                    </span>
                                </div>

                                <div className="mt-4 space-y-2.5 leading-relaxed">
                                    <p className="text-zinc-400">$ sample rolling p95 latency</p>
                                    <p className="text-cyan-400">
                                        ✓ p95 = 184ms (exceeds 150ms target)
                                    </p>
                                    <p className="text-violet-400">
                                        ✓ multiplicative cut: limit 25 → 17 slots
                                    </p>
                                    <p className="text-pink-400">
                                        → shed /api/analytics (503 Retry-After: 2)
                                    </p>
                                    <p className="text-zinc-300">
                                        → admit /api/checkout (200 OK · 41ms)
                                    </p>
                                    <p className="pt-2 text-zinc-500">
                                        <span className="text-cyan-300">SYSTEM</span> : critical
                                        SLO preserved under 10x surge
                                    </p>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </section>

            {/* 5. THREE WHITE BOUNDARY CARDS */}
            <section
                id="invariants"
                className="mx-auto max-w-7xl border-t border-white/[0.08] px-4 py-24 sm:px-6 lg:px-8"
            >
                <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
                    <h2 className="max-w-lg text-3xl font-extrabold tracking-[-0.03em] text-white sm:text-5xl sm:leading-[1.08]">
                        Overload needs boundaries.
                    </h2>
                    <p className="max-w-sm text-sm leading-relaxed text-zinc-400">
                        A gateway is only as reliable as its guarantees when dependencies
                        degrade under peak load.
                    </p>
                </div>

                <div className="mt-14 grid gap-6 md:grid-cols-3">
                    {[
                        {
                            icon: Target,
                            tint: "bg-cyan-50 text-cyan-700",
                            text: "Priority isolation ensures non-essential background jobs shed first while revenue-critical checkouts retain full capacity.",
                        },
                        {
                            icon: Pause,
                            tint: "bg-violet-50 text-violet-700",
                            text: "Explicit 503 Service Unavailable responses with Retry-After headers signal callers to back off cleanly instead of timing out.",
                        },
                        {
                            icon: RotateCcw,
                            tint: "bg-pink-50 text-pink-700",
                            text: "Atomic Lua scripts and TTL safety leases prevent multi-instance race conditions and recover leaked slots automatically.",
                        },
                    ].map((card, i) => {
                        const Icon = card.icon;
                        return (
                            <div
                                key={i}
                                className="rounded-2xl bg-[#F8F8F6] p-8 text-zinc-900 shadow-lg"
                            >
                                <div
                                    className={`flex h-10 w-10 items-center justify-center rounded-xl ${card.tint}`}
                                >
                                    <Icon className="h-5 w-5" />
                                </div>
                                <p className="mt-10 text-sm leading-relaxed text-zinc-700">
                                    {card.text}
                                </p>
                            </div>
                        );
                    })}
                </div>
            </section>

            {/* 6. SPECTRUM CLOSING BANNER */}
            <section className="spectrum-banner py-24 text-zinc-950">
                <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-8 px-4 sm:px-6 lg:flex-row lg:items-center lg:px-8">
                    <div className="max-w-2xl">
                        <h2 className="text-4xl font-extrabold tracking-[-0.035em] text-zinc-950 sm:text-5xl sm:leading-[1.06]">
                            Give your API room to scale.
                            <br />
                            Keep your hand on the throttle.
                        </h2>
                        <p className="mt-4 text-sm leading-relaxed text-zinc-800 sm:text-base">
                            Spillway brings priority load shedding, atomic Redis Lua
                            metering, and AIMD concurrency control into one edge layer.
                        </p>
                    </div>

                    <Link
                        href="/control-room"
                        className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-zinc-950 px-6 py-3.5 text-sm font-semibold text-white transition hover:bg-zinc-800"
                    >
                        Open Control Room
                        <ArrowUpRight className="h-4 w-4" />
                    </Link>
                </div>
            </section>

            {/* FOOTER */}
            <footer className="border-t border-white/[0.08] bg-black py-12 text-xs text-zinc-500">
                <div className="mx-auto flex max-w-7xl flex-col justify-between gap-6 px-4 sm:flex-row sm:items-center sm:px-6 lg:px-8">
                    <div className="flex items-center gap-2.5">
                        <span className="spectrum-gradient flex h-6 w-6 items-center justify-center rounded-md text-xs font-black text-black">
                            S
                        </span>
                        <span className="text-sm font-bold text-white">Spillway</span>
                    </div>

                    <div className="flex flex-wrap gap-6 text-zinc-400">
                        <a href="#platform" className="hover:text-white">
                            Platform
                        </a>
                        <a href="#how-it-works" className="hover:text-white">
                            How it works
                        </a>
                        <a href="#aimd-engine" className="hover:text-white">
                            AIMD Engine
                        </a>
                        <Link href="/control-room" className="hover:text-white">
                            Control Room
                        </Link>
                    </div>
                </div>
                <div className="mx-auto mt-8 flex max-w-7xl flex-col justify-between gap-2 border-t border-white/[0.06] px-4 pt-6 sm:flex-row sm:px-6 lg:px-8">
                    <span>© 2026 Spillway · Adaptive API Traffic Shield.</span>
                    <span>Priority load-shedding &amp; AIMD control plane</span>
                </div>
            </footer>
        </div>
    );
}