import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { AimdController } from "./aimd.js";

describe("AIMD Concurrency Controller", () => {
    it("increases limit additively (+1) when p95 is healthy and utilization >= 50%", () => {
        const aimd = new AimdController({
            initialLimit: 20,
            minLimit: 5,
            maxLimit: 100,
            targetLatencyMs: 150,
        });

        for (let i = 0; i < 10; i++) {
            aimd.recordLatency(45);
        }

        const snap = aimd.tick(12); // 12 >= 50% of 20
        assert.equal(snap.limit, 21);
        assert.equal(snap.p95LatencyMs, 45);
    });

    it("does not inflate limit during idle traffic (< 50% utilization)", () => {
        const aimd = new AimdController({ initialLimit: 20 });
        aimd.recordLatency(30);
        const snap = aimd.tick(2);
        assert.equal(snap.limit, 20);
    });

    it("cuts limit multiplicatively (x0.7) when p95 reaches or exceeds target latency", () => {
        const aimd = new AimdController({
            initialLimit: 30,
            minLimit: 5,
            targetLatencyMs: 150,
            decreaseFactor: 0.7,
        });

        for (let i = 0; i < 19; i++) aimd.recordLatency(50);
        aimd.recordLatency(210); // 95th percentile spikes to 210ms

        const snap = aimd.tick(25);
        assert.equal(snap.limit, 21); // floor(30 * 0.7)
    });

    it("never drops below minLimit or exceeds maxLimit", () => {
        const lowAimd = new AimdController({ initialLimit: 6, minLimit: 5 });
        lowAimd.recordLatency(500);
        assert.equal(lowAimd.tick(6).limit, 5);

        const highAimd = new AimdController({ initialLimit: 100, maxLimit: 100 });
        highAimd.recordLatency(20);
        assert.equal(highAimd.tick(90).limit, 100);
    });
});