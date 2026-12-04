import { Redis } from "@upstash/redis";

const INFLIGHT_KEY = "spillway:inflight";
const SAFETY_TTL_SECONDS = "30";

const ACQUIRE_SLOT_LUA = `
local current = tonumber(redis.call("GET", KEYS[1]) or "0")
local limit = tonumber(ARGV[1])
if current >= limit then
  return {0, current}
end
local updated = redis.call("INCR", KEYS[1])
redis.call("EXPIRE", KEYS[1], tonumber(ARGV[2]))
return {1, updated}
`;

const RELEASE_SLOT_LUA = `
local current = tonumber(redis.call("GET", KEYS[1]) or "0")
if current <= 1 then
  redis.call("DEL", KEYS[1])
  return 0
end
return redis.call("DECR", KEYS[1])
`;

export interface SlotResult {
    admitted: boolean;
    inflight: number;
    backend: "upstash-redis" | "memory-fallback";
}

const hasUpstashEnv =
    Boolean(process.env.UPSTASH_REDIS_REST_URL) &&
    Boolean(process.env.UPSTASH_REDIS_REST_TOKEN);

const redis = hasUpstashEnv
    ? new Redis({
        url: process.env.UPSTASH_REDIS_REST_URL!,
        token: process.env.UPSTASH_REDIS_REST_TOKEN!,
        retry: { retries: 1, backoff: () => 50 },
        signal: () => AbortSignal.timeout(2_000),
    })
    : null;

const acquireScript = redis?.createScript<[number, number]>(ACQUIRE_SLOT_LUA);
const releaseScript = redis?.createScript<number>(RELEASE_SLOT_LUA);

let localInflight = 0;

export async function acquireConcurrencySlot(
    tierLimit: number
): Promise<SlotResult> {
    if (acquireScript) {
        const [admittedFlag, inflight] = await acquireScript.exec(
            [INFLIGHT_KEY],
            [String(tierLimit), SAFETY_TTL_SECONDS]
        );
        return {
            admitted: admittedFlag === 1,
            inflight,
            backend: "upstash-redis",
        };
    }

    if (localInflight >= tierLimit) {
        return {
            admitted: false,
            inflight: localInflight,
            backend: "memory-fallback",
        };
    }
    localInflight += 1;
    return {
        admitted: true,
        inflight: localInflight,
        backend: "memory-fallback",
    };
}

export async function releaseConcurrencySlot(): Promise<number> {
    if (releaseScript) {
        return await releaseScript.exec([INFLIGHT_KEY], []);
    }

    localInflight = Math.max(0, localInflight - 1);
    return localInflight;
}

export async function checkStorageHealth(): Promise<{
    ok: boolean;
    backend: "upstash-redis" | "memory-fallback";
}> {
    if (!redis) {
        return { ok: true, backend: "memory-fallback" };
    }
    try {
        await redis.ping();
        return { ok: true, backend: "upstash-redis" };
    } catch {
        return { ok: false, backend: "upstash-redis" };
    }
}

export function getStorageMode(): "upstash-redis" | "memory-fallback" {
    return redis ? "upstash-redis" : "memory-fallback";
}

export async function resetConcurrencySlots(): Promise<void> {
    if (redis) {
        await redis.del(INFLIGHT_KEY);
    }
    localInflight = 0;
}