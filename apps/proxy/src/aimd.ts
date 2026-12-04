export interface AimdSnapshot {
    limit: number;
    minLimit: number;
    maxLimit: number;
    p95LatencyMs: number;
    targetLatencyMs: number;
    sampleCount: number;
}

export class AimdController {
    private limit: number;
    private readonly minLimit: number;
    private readonly maxLimit: number;
    private readonly targetLatencyMs: number;
    private readonly decreaseFactor: number;
    private latenciesMs: number[] = [];
    private lastP95Ms = 0;

    constructor(options?: {
        initialLimit?: number;
        minLimit?: number;
        maxLimit?: number;
        targetLatencyMs?: number;
        decreaseFactor?: number;
    }) {
        this.limit = options?.initialLimit ?? 25;
        this.minLimit = options?.minLimit ?? 5;
        this.maxLimit = options?.maxLimit ?? 100;
        this.targetLatencyMs = options?.targetLatencyMs ?? 150;
        this.decreaseFactor = options?.decreaseFactor ?? 0.7;
    }

    getLimit(): number {
        return this.limit;
    }

    recordLatency(durationMs: number): void {
        this.latenciesMs.push(durationMs);
    }

    tick(currentInflight: number): AimdSnapshot {
        const sampleCount = this.latenciesMs.length;

        if (sampleCount > 0) {
            const sorted = [...this.latenciesMs].sort((a, b) => a - b);
            const p95Index = Math.min(
                sorted.length - 1,
                Math.floor(sorted.length * 0.95)
            );
            this.lastP95Ms = Math.round(sorted[p95Index]);
            this.latenciesMs = [];

            if (this.lastP95Ms >= this.targetLatencyMs) {
                this.limit = Math.max(
                    this.minLimit,
                    Math.floor(this.limit * this.decreaseFactor)
                );
            } else if (currentInflight >= Math.max(1, Math.floor(this.limit * 0.5))) {
                this.limit = Math.min(this.maxLimit, this.limit + 1);
            }
        }

        return this.getSnapshot();
    }

    getSnapshot(): AimdSnapshot {
        return {
            limit: this.limit,
            minLimit: this.minLimit,
            maxLimit: this.maxLimit,
            p95LatencyMs: this.lastP95Ms,
            targetLatencyMs: this.targetLatencyMs,
            sampleCount: this.latenciesMs.length,
        };
    }
}