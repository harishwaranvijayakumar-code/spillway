import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { classifyRequest, getTierLimit } from "./classifier.js";

describe("Priority Classifier", () => {
    it("maps checkout and payment routes to CRITICAL", () => {
        assert.equal(classifyRequest("/api/checkout"), "CRITICAL");
        assert.equal(classifyRequest("/api/pay/intent"), "CRITICAL");
    });

    it("maps analytics and recommendations routes to BACKGROUND", () => {
        assert.equal(classifyRequest("/api/analytics"), "BACKGROUND");
        assert.equal(classifyRequest("/api/recommendations/home"), "BACKGROUND");
    });

    it("defaults uncategorized routes to STANDARD", () => {
        assert.equal(classifyRequest("/api/feed"), "STANDARD");
        assert.equal(classifyRequest("/api/profile"), "STANDARD");
    });

    it("honors explicit X-Priority header overrides", () => {
        assert.equal(classifyRequest("/api/analytics", "CRITICAL"), "CRITICAL");
        assert.equal(classifyRequest("/api/checkout", "background"), "BACKGROUND");
    });

    it("calculates nested reservation ceilings from the AIMD limit", () => {
        assert.equal(getTierLimit("CRITICAL", 25).tierLimit, 25);
        assert.equal(getTierLimit("STANDARD", 25).tierLimit, 21);
        assert.equal(getTierLimit("BACKGROUND", 25).tierLimit, 16);
        assert.equal(getTierLimit("BACKGROUND", 1).tierLimit, 1);
    });
});