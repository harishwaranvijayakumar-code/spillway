# Spillway

**Adaptive API traffic shield with priority-based load shedding, atomic Redis Lua concurrency metering, and AIMD feedback control.**

[![Spillway CI](https://github.com/harishwaranvijayakumar-code/spillway/actions/workflows/ci.yml/badge.svg)](https://github.com/harishwaranvijayakumar-code/spillway/actions/workflows/ci.yml)
![Node.js 22](https://img.shields.io/badge/Node.js-22-339933?logo=nodedotjs&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6?logo=typescript&logoColor=white)
![Hono](https://img.shields.io/badge/Proxy-Hono-E36002?logo=hono&logoColor=white)
![Next.js 15](https://img.shields.io/badge/Control_Room-Next.js_15-000000?logo=nextdotjs&logoColor=white)
![Upstash Redis](https://img.shields.io/badge/State-Upstash_Redis_Lua-00E9A3?logo=redis&logoColor=black)

* **Live Product Showcase:** `https://spillway.onrender.com/`
* **Interactive Chaos Control Room:** `https://spillway.onrender.com/control-room`

---

## Table of Contents

1. [Why Spillway Exists](#why-spillway-exists)
2. [System Architecture](#system-architecture)
3. [Core Mechanisms](#core-mechanisms)
4. [Controlled Surge Benchmark](#controlled-surge-benchmark)
5. [Chaos Control Room & Telemetry](#chaos-control-room--telemetry)
6. [HTTP API & Headers Reference](#http-api--headers-reference)
7. [Repository Structure](#repository-structure)
8. [Local Development & Testing](#local-development--testing)
9. [Production Deployment](#production-deployment)

---

## Why Spillway Exists

Traditional static rate limiters assume backend capacity is constant. In production, capacity drops dynamically whenever downstream databases slow down, connection pools saturate, or traffic spikes unexpectedly.

Under standard FIFO queueing (governed by Little's Law, $L = \lambda W$), a sudden flash-sale surge or slow query causes high-volume, non-essential endpoints (analytics, recommendations) to occupy all available worker connections. Revenue-critical endpoints (`/api/checkout`, `/api/pay`) then queue behind background work, causing tail latency to spike and triggering cascading client retries.

**Spillway** solves this at the reverse-proxy boundary by combining three production resilience patterns:

1. **Nested Priority Load Shedding** (inspired by Stripe & Netflix) — isolates critical paths from low-priority traffic before downstream pools saturate.
2. **AIMD Adaptive Concurrency Control** (inspired by Netflix Concurrency Limits & TCP congestion control) — dynamically discovers safe concurrency ceilings from live p95 latency without static thresholds.
3. **Atomic Distributed Slot Metering** (inspired by Discord & Segment) — enforces exact global concurrency limits across multiple stateless proxy instances via single-roundtrip Upstash Redis Lua scripts.

---

## System Architecture

```text
                         Incoming Client Requests
                                    │
                                    ▼
┌───────────────────────────────────────────────────────────────────────┐
│ Spillway Edge Gateway (Hono + TypeScript)                             │
│                                                                       │
│  1. Priority Classifier (src/classifier.ts)                           │
│     ├─ CRITICAL   (/api/checkout, /api/pay)  ──► 100% of AIMD limit   │
│     ├─ STANDARD   (/api/feed, default)       ──►  85% of AIMD limit   │
│     └─ BACKGROUND (/api/analytics, /recs)    ──►  65% of AIMD limit   │
│                                                                       │
│  2. Atomic Slot Metering (src/redis.ts)                               │
│     └─ Upstash Redis Lua EVALSHA (INCR + 30s EXPIRE lease)            │
│        └─ Automatic in-memory fallback when Redis is unconfigured     │
│                                                                       │
│  3. AIMD Feedback Controller (src/aimd.ts · 500ms tick)               │
│     ├─ Rolling p95 < 150ms & util ≥ 50% ──► +1 slot (Additive)        │
│     └─ Rolling p95 ≥ 150ms              ──► ×0.7 (Multiplicative)     │
└──────────────────┬───────────────────────────────────┬────────────────┘
                   │ Slot Admitted                     │ Over Tier Band
                   ▼                                   ▼
      Upstream Service (/upstream/*)         Fast-Fail Edge Rejection
      (Bounded DB Connection Pool)           HTTP 503 + Retry-After: 2
                   │                                   │
                   └─────────────────┬─────────────────┘
                                     ▼
                    Live SSE Stream (GET /events · 250ms)
                                     │
                                     ▼
               Next.js 15 Chaos Control Room (/control-room)
```

### Request Lifecycle

1. **Classify:** Every `/api/*` request is mapped to `CRITICAL`, `STANDARD`, or `BACKGROUND` via route prefix rules or an explicit `X-Priority` header.
2. **Compute Band Ceiling:** The controller multiplies the current global AIMD concurrency limit by the tier's reservation ratio (`1.0`, `0.85`, or `0.65`).
3. **Atomic Acquire:** Spillway executes an atomic Lua `EVALSHA` script against Redis (`spillway:inflight`). If `current_inflight >= tier_limit`, the request is immediately rejected with `HTTP 503` and `Retry-After: 2` before touching the upstream service.
4. **Proxy & Measure:** Admitted requests forward to the upstream service. Round-trip latency is recorded into the current 500 ms AIMD sampling window, and the Redis slot is guaranteed to release in a `finally` block.

---

## Core Mechanisms

### 1. Nested Priority Bands (`apps/proxy/src/classifier.ts`)

Instead of hard-partitioning capacity (which wastes idle slots during normal traffic), Spillway uses **nested saturation thresholds**:

| Priority Tier | Default Route Matchers | Capacity Band | Example Ceiling (`AIMD = 25`) | Behavior Under Congestion |
| :--- | :--- | :---: | :---: | :--- |
| **`CRITICAL`** | `/api/checkout/*`, `/api/pay/*` | **100%** | `25` slots | Protected until total system saturation |
| **`STANDARD`** | `/api/feed/*`, all other `/api/*` | **85%** | `21` slots | Sheds when utilization exceeds 85% |
| **`BACKGROUND`** | `/api/analytics/*`, `/api/recommendations/*` | **65%** | `16` slots | Sheds first at 65% to preserve headroom |

Callers can override route-based classification per request using the `X-Priority` header (`CRITICAL`, `STANDARD`, or `BACKGROUND`).

### 2. AIMD Adaptive Concurrency Loop (`apps/proxy/src/aimd.ts`)

Every **500 ms**, `AimdController.tick()` computes the 95th-percentile latency (`p95`) of all requests completed during that window:

$$\text{limit}_{t+1} = \begin{cases} \max\left(\text{minLimit},\ \lfloor \text{limit}_t \times 0.7 \rfloor\right) & \text{if } p_{95} \ge 150\text{ ms} \\ \min\left(\text{maxLimit},\ \text{limit}_t + 1\right) & \text{if } p_{95} < 150\text{ ms and } \text{inflight} \ge 0.5 \times \text{limit}_t \\ \text{limit}_t & \text{otherwise} \end{cases}$$

* **Bounds:** `initialLimit = 25`, `minLimit = 5`, `maxLimit = 100`, `targetLatencyMs = 150`, `decreaseFactor = 0.7`.
* **Idle-Guard:** Additive probing only occurs when utilization is at or above 50%, preventing the limit from drifting upward during quiet periods and over-admitting the first burst of a traffic spike.

### 3. Atomic Redis Lua Metering & Crash Safety (`apps/proxy/src/redis.ts`)

When multiple proxy nodes share an upstream database, local in-memory counters drift out of sync. Spillway coordinates global concurrency in a single atomic Redis roundtrip:

```lua
local current = tonumber(redis.call("GET", KEYS[1]) or "0")
local limit = tonumber(ARGV[1])
if current >= limit then
  return {0, current}
end
local updated = redis.call("INCR", KEYS[1])
redis.call("EXPIRE", KEYS[1], tonumber(ARGV[2]))
return {1, updated}
```

* **Crash-Safe Leases:** Every slot acquisition refreshes a **30-second TTL** (`ARGV[2] = "30"`) on `spillway:inflight`. If a proxy process crashes mid-request before executing `RELEASE_SLOT_LUA`, Redis automatically reclaims the key so capacity never permanently leaks.
* **Zero-Config Fallback:** If `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` are unset, Spillway transparently switches to `memory-fallback` mode for deterministic local development and CI testing.

---

## Controlled Surge Benchmark

To validate Spillway under realistic database saturation, `experiments/run-benchmark.ts` models an upstream service backed by a finite **18-connection database pool** (`DB_POOL_CAPACITY = 18`, baseline query latency `35 ms ± 15%`, plus `14 ms` queueing penalty per request exceeding pool capacity).

**Workload:** 48 concurrent workers firing a continuous 5-second burst across a mixed traffic profile (`20% CRITICAL`, `40% STANDARD`, `40% BACKGROUND`).

| Mode | Priority Tier | Total Requests | Admitted (`200`) | Shed (`503`) | Survival Rate | p50 Latency | p95 Latency |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **Unprotected FIFO** | `CRITICAL` | 115 | 115 | 0 | 100% | 456 ms | 472 ms |
| **Unprotected FIFO** | `STANDARD` | 230 | 230 | 0 | 100% | 456 ms | 473 ms |
| **Unprotected FIFO** | `BACKGROUND` | 228 | 228 | 0 | 100% | 456 ms | 472 ms |
| **Spillway Shield** | `CRITICAL` | 2,274 | **1,128** | 1,146 | **50%** | **56 ms** | **156 ms** |
| **Spillway Shield** | `STANDARD` | 4,541 | 381 | 4,160 | 8% | 57 ms | 88 ms |
| **Spillway Shield** | `BACKGROUND` | 4,545 | 47 | 4,498 | 1% | 67 ms | 117 ms |

### Key Findings

* **88% Reduction in Median Checkout Latency:** `CRITICAL` `/checkout` p50 latency dropped from **456 ms** (FIFO queue collapse) to **56 ms**.
* **3× Lower Tail Latency:** `CRITICAL` p95 latency improved from **472 ms** to **156 ms**, tracking right along the 150 ms AIMD target.
* **9.8× Higher Critical Throughput:** By shedding 99% of `BACKGROUND` analytics requests at the edge in `< 1 ms`, Spillway completed **1,128** critical checkouts in 5 seconds versus **115** under unprotected FIFO queueing.

---

## Chaos Control Room & Telemetry

The Next.js 15 Control Room (`/control-room`) subscribes to `GET /events` over **Server-Sent Events (SSE)** (`250 ms` cadence) and renders:

* **Live AIMD Dual-Axis Chart:** Plots the adaptive concurrency ceiling, active in-flight slots, and upstream p95 latency against the 150 ms threshold in real time.
* **One-Click Chaos Scenarios:**
  * **Flash Sale Spike (`220 req/s`):** Launches a 20-second mixed-tier surge (`120 ms` DB latency) demonstrating immediate `BACKGROUND` shedding while `CRITICAL` stays green.
  * **DB Slowdown (`380 ms`):** Injects downstream database degradation (`90 req/s`) to trigger multiplicative AIMD backoff (`25 → 17 → 11` slots).
* **Priority Survival Cards & Request Stream:** Live admission ratios and per-request decision badges (`200 OK` vs. `503 SHED`).

---

## HTTP API & Headers Reference

### Endpoints

| Method | Path | Description |
| :--- | :--- | :--- |
| `ALL` | `/api/*` | Protected gateway route. Classifies priority, meters concurrency via Redis Lua, and proxies to `/upstream/*`. |
| `GET` | `/events` | Server-Sent Events (`text/event-stream`) telemetry feed emitting `telemetry` JSON frames every `250 ms`. |
| `GET` | `/health` | Liveness probe returning `instanceId`, storage backend (`upstash-redis` or `memory-fallback`), AIMD state, and chaos settings. |
| `GET` | `/ready` | Readiness probe executing a live Redis `PING` check (`200` when healthy, `503` if Redis is unreachable). |
| `POST` | `/admin/chaos` | Dynamically update simulated upstream `dbLatencyMs` (`0–5000`) and `errorRate` (`0.0–1.0`). |
| `POST` | `/admin/traffic` | Start or stop the built-in load generator (`rps`: `0–250`, `durationSec`: `5–60`, auto-expires for quota safety). |
| `POST` | `/admin/reset` | Stop simulated traffic, restore default latency (`35 ms`), clear the event buffer, and delete `spillway:inflight`. |

### Diagnostic Headers

Every response from `/api/*` includes edge decision metadata:

```http
X-Spillway-Decision: ADMITTED | SHED
X-Spillway-Tier: CRITICAL | STANDARD | BACKGROUND
X-Spillway-Instance: spillway-prod-1
Retry-After: 2   # Included on HTTP 503 shed responses
```

---

## Repository Structure

```text
spillway/
├── .github/workflows/ci.yml           # GitHub Actions CI (typecheck, unit tests, production build)
├── apps/
│   ├── proxy/                         # Hono + Node.js edge gateway & static host
│   │   ├── src/
│   │   │   ├── index.ts               # Gateway routes, SSE stream, chaos/load drivers & static serving
│   │   │   ├── classifier.ts          # Priority classification & nested band computation
│   │   │   ├── aimd.ts                # 500ms closed-loop p95 AIMD controller
│   │   │   ├── redis.ts               # Atomic Upstash Redis Lua scripts + memory fallback
│   │   │   ├── classifier.test.ts     # Unit tests for path/header classification & band ceilings
│   │   │   ├── aimd.test.ts           # Unit tests for additive probing & multiplicative backoff
│   │   │   └── concurrency.test.ts    # Concurrent burst slot-bounding & release tests
│   │   ├── .env.example
│   │   ├── package.json
│   │   └── tsconfig.json
│   └── web/                           # Next.js 15 + Tailwind CSS v4 frontend
│       ├── src/
│       │   ├── app/
│       │   │   ├── page.tsx           # Editorial showcase with live floating SSE telemetry card
│       │   │   ├── control-room/page.tsx # Interactive Chaos Control Room
│       │   │   ├── layout.tsx
│       │   │   └── globals.css
│       │   └── components/
│       │       ├── Navbar.tsx
│       │       ├── HeroTelemetryCard.tsx
│       │       ├── ControlRoom.tsx
│       │       └── AimdChart.tsx      # Real-time SVG dual-axis AIMD vs. p95 chart
│       ├── next.config.ts             # Static export (`output: "export"`) for single-service hosting
│       └── package.json
├── experiments/
│   ├── run-benchmark.ts               # Reproducible 48-worker surge benchmark (FIFO vs. Spillway)
│   └── results.json                   # Structured JSON output from the benchmark run
├── package.json                       # npm workspaces root scripts
└── tsconfig.json
```

---

## Local Development & Testing

### 1. Install Dependencies

```bash
git clone [https://github.com/harishwaranvijayakumar-code/spillway.git](https://github.com/harishwaranvijayakumar-code/spillway.git)
cd spillway
npm install
```

### 2. Configure Environment (Optional)

Spillway runs out of the box using `memory-fallback`. To enable distributed Upstash Redis Lua metering locally:

```bash
cp apps/proxy/.env.example apps/proxy/.env
```

Add your Upstash REST credentials (without quotes) to `apps/proxy/.env`:

```env
PORT=4000
UPSTASH_REDIS_REST_URL=[https://your-endpoint.upstash.io](https://your-endpoint.upstash.io)
UPSTASH_REDIS_REST_TOKEN=your-token
```

### 3. Run Locally

Start the Hono proxy (`http://localhost:4000`) and Next.js frontend (`http://localhost:3000`) in separate terminals:

```bash
npm run dev:proxy
npm run dev:web
```

### 4. Run Automated Tests & Surge Benchmark

```bash
# Typecheck both workspaces
npm run typecheck

# Run unit & burst concurrency tests (node:test)
npm test

# Reproduce the 48-worker FIFO vs. Spillway benchmark
npm run benchmark
```

---

## Production Deployment

Spillway compiles the Next.js frontend as a static bundle (`apps/web/out`) and serves it directly from the Hono Node.js server, allowing full-stack deployment on a single Render Web Service with zero cross-origin overhead:

* **Build Command:** `npm ci && npm run build`
* **Start Command:** `npm run start --workspace=@spillway/proxy`
* **Health Check Path:** `/health`
* **Environment Variables:** `NODE_VERSION=22`, `INSTANCE_ID=spillway-prod-1`, `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`