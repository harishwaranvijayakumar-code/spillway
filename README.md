# Spillway

**Adaptive API traffic shield with priority-based load shedding, atomic Redis Lua concurrency metering, and AIMD feedback control.**

Spillway sits in front of latency-sensitive backends to prevent cascading failures during sudden flash-sale spikes or downstream database slowdowns. Instead of letting background analytics saturate connection pools and stall checkout flows, Spillway classifies requests into nested capacity bands and dynamically adjusts concurrency ceilings from live p95 latency.

---

## Architecture

```text
Incoming Traffic
      │
      ▼
┌───────────────────────────────────────────────────────────┐
│ Spillway Edge Proxy (Hono + TypeScript)                   │
│                                                           │
│  1. Priority Classifier                                   │
│     ├─ CRITICAL   (/api/checkout, /api/pay)  → 100% band  │
│     ├─ STANDARD   (/api/feed, default)       →  85% band  │
│     └─ BACKGROUND (/api/analytics, /recs)    →  65% band  │
│                                                           │
│  2. Atomic Slot Metering (Upstash Redis Lua EVALSHA)      │
│     └─ Single-roundtrip INCR + EXPIRE lease check         │
│                                                           │
│  3. AIMD Concurrency Controller (500ms feedback loop)     │
│     ├─ p95 < 150ms & util ≥ 50%  → +1 slot (additive)     │
│     └─ p95 ≥ 150ms               → ×0.7 (multiplicative)  │
└───────────────┬───────────────────────────┬───────────────┘
                │ Admitted                  │ Over Band (503 + Retry-After)
                ▼                           ▼
      Upstream Service            Shed Excess Load Early