"use client";

export interface TelemetryPoint {
    timestamp: number;
    aimdLimit: number;
    inflight: number;
    p95LatencyMs: number;
}

interface AimdChartProps {
    history: TelemetryPoint[];
    targetLatencyMs: number;
    maxLimit: number;
}

export function AimdChart({
    history,
    targetLatencyMs,
    maxLimit,
}: AimdChartProps) {
    const width = 640;
    const height = 230;
    const padX = 38;
    const padY = 22;
    const innerW = width - padX * 2;
    const innerH = height - padY * 2;

    const maxLatencyScale = Math.max(
        400,
        targetLatencyMs * 2,
        ...history.map((h) => h.p95LatencyMs)
    );

    const toX = (index: number) => {
        if (history.length <= 1) return padX;
        return padX + (index / (history.length - 1)) * innerW;
    };

    const limitToY = (limit: number) =>
        padY + innerH - (Math.min(limit, maxLimit) / maxLimit) * innerH;

    const latencyToY = (ms: number) =>
        padY + innerH - (Math.min(ms, maxLatencyScale) / maxLatencyScale) * innerH;

    const limitPath = history
        .map(
            (pt, i) =>
                `${i === 0 ? "M" : "L"} ${toX(i).toFixed(1)} ${limitToY(pt.aimdLimit).toFixed(1)}`
        )
        .join(" ");

    const inflightPath = history
        .map(
            (pt, i) =>
                `${i === 0 ? "M" : "L"} ${toX(i).toFixed(1)} ${limitToY(pt.inflight).toFixed(1)}`
        )
        .join(" ");

    const latencyPath = history
        .map(
            (pt, i) =>
                `${i === 0 ? "M" : "L"} ${toX(i).toFixed(1)} ${latencyToY(pt.p95LatencyMs).toFixed(1)}`
        )
        .join(" ");

    const thresholdY = latencyToY(targetLatencyMs);

    return (
        <div className="rounded-2xl border border-white/[0.08] bg-[#111113] p-6">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <div>
                    <h2 className="text-base font-semibold tracking-tight text-white">
                        AIMD Concurrency Ceiling vs. p95 Latency
                    </h2>
                    <p className="text-xs text-zinc-400">
                        +1 slot when p95 &lt; {targetLatencyMs}ms · ×0.7 multiplicative cut on overload
                    </p>
                </div>
                <div className="flex items-center gap-4 font-mono text-xs">
                    <span className="flex items-center gap-1.5 text-cyan-400">
                        <span className="h-2 w-2 rounded-full bg-cyan-400" />
                        AIMD Limit
                    </span>
                    <span className="flex items-center gap-1.5 text-violet-400">
                        <span className="h-2 w-2 rounded-full bg-violet-400" />
                        In-Flight
                    </span>
                    <span className="flex items-center gap-1.5 text-pink-400">
                        <span className="h-2 w-2 rounded-full bg-pink-400" />
                        p95 RTT
                    </span>
                </div>
            </div>

            <svg
                viewBox={`0 0 ${width} ${height}`}
                className="h-56 w-full overflow-visible"
            >
                {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
                    const y = padY + innerH * ratio;
                    const limitLabel = Math.round(maxLimit * (1 - ratio));
                    const msLabel = Math.round(maxLatencyScale * (1 - ratio));
                    return (
                        <g key={ratio}>
                            <line
                                x1={padX}
                                y1={y}
                                x2={width - padX}
                                y2={y}
                                stroke="rgba(255,255,255,0.07)"
                                strokeWidth="1"
                            />
                            <text
                                x={padX - 8}
                                y={y + 3}
                                textAnchor="end"
                                className="fill-zinc-500 font-mono text-[10px]"
                            >
                                {limitLabel}
                            </text>
                            <text
                                x={width - padX + 8}
                                y={y + 3}
                                textAnchor="start"
                                className="fill-zinc-500 font-mono text-[10px]"
                            >
                                {msLabel}ms
                            </text>
                        </g>
                    );
                })}

                <line
                    x1={padX}
                    y1={thresholdY}
                    x2={width - padX}
                    y2={thresholdY}
                    stroke="#fb7185"
                    strokeDasharray="4 4"
                    strokeWidth="1.2"
                />
                <text
                    x={padX + 6}
                    y={thresholdY - 6}
                    className="fill-rose-400 font-mono text-[10px]"
                >
                    p95 threshold ({targetLatencyMs}ms)
                </text>

                {history.length > 1 && (
                    <>
                        <path
                            d={inflightPath}
                            fill="none"
                            stroke="#a78bfa"
                            strokeWidth="1.75"
                            strokeOpacity="0.9"
                        />
                        <path
                            d={latencyPath}
                            fill="none"
                            stroke="#f472b6"
                            strokeWidth="2"
                        />
                        <path
                            d={limitPath}
                            fill="none"
                            stroke="#22d3ee"
                            strokeWidth="2.5"
                        />
                    </>
                )}
            </svg>
        </div>
    );
}