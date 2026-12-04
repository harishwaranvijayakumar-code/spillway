import { beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import {
    acquireConcurrencySlot,
    releaseConcurrencySlot,
    resetConcurrencySlots,
} from "./redis.js";

describe("Atomic Concurrency Slot Metering", () => {
    beforeEach(async () => {
        await resetConcurrencySlots();
    });

    it("strictly bounds concurrent admissions at tierLimit under simultaneous bursts", async () => {
        const tierLimit = 10;
        const burstSize = 25;

        const results = await Promise.all(
            Array.from({ length: burstSize }, () =>
                acquireConcurrencySlot(tierLimit)
            )
        );

        const admitted = results.filter((r) => r.admitted);
        const shed = results.filter((r) => !r.admitted);

        assert.equal(admitted.length, tierLimit);
        assert.equal(shed.length, burstSize - tierLimit);

        for (let i = 0; i < admitted.length; i++) {
            await releaseConcurrencySlot();
        }

        const postRelease = await acquireConcurrencySlot(1);
        assert.equal(postRelease.admitted, true);
        assert.equal(postRelease.inflight, 1);
    });
});