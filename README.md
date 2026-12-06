# Spillway · [Try Spillway](https://spillway.onrender.com)

[![Spillway CI](https://img.shields.io/github/actions/workflow/status/harishwaranvijayakumar-code/spillway/ci.yml?style=for-the-badge&label=Spillway%20CI)](https://github.com/harishwaranvijayakumar-code/spillway/actions/workflows/ci.yml)
[![Node.js](https://img.shields.io/badge/Node.js-22-339933?style=for-the-badge&logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Proxy](https://img.shields.io/badge/Proxy-Hono-E36002?style=for-the-badge&logo=hono&logoColor=white)](https://hono.dev/)
[![Control Room](https://img.shields.io/badge/Control%20Room-Next.js%2015-000000?style=for-the-badge&logo=nextdotjs&logoColor=white)](https://nextjs.org/)
[![State](https://img.shields.io/badge/State-Upstash%20Redis%20Lua-00E9A3?style=for-the-badge&logo=redis&logoColor=black)](https://upstash.com/)

**Spillway** is an adaptive edge traffic shield that protects latency-sensitive backend endpoints under contention through nested priority load shedding, 500 ms `p95`-driven AIMD concurrency control, and single-roundtrip Upstash Redis Lua slot metering. Paired with a Next.js 15 Chaos Control Room (`/control-room`) streaming live telemetry over Server-Sent Events (`/events`), it prevents queue collapse when downstream connection pools saturate.

> **Interactive Control Room:** Explore live dual-axis AIMD telemetry, request stream decisions, and one-click chaos injections at `https://spillway.onrender.com/control-room`.

---

## 1. Problem Formulation: Priority Inversion & Queue Collapse

Static rate limiters treat backend service capacity as a fixed constant, ignoring real-time degradation in downstream databases, connection pools, or upstream workers. By Little's Law ($L = \lambda W$), when service time $W$ rises during a traffic burst or database slowdown, queue occupancy $L$ expands proportionally and inflates tail latency across every caller.

Under an unprotected first-in, first-out (FIFO) queue, high-volume background or analytical endpoints (`/api/analytics/*`, `/api/recommendations/*`) consume shared worker and database connections alongside revenue-critical paths (`/api/checkout/*`, `/api/pay/*`). Critical checkouts stall behind non-essential traffic, driving client timeouts and retry storms.

Spillway enforces admission control at the Hono reverse-proxy boundary before requests reach `/upstream/*`:

1. **Nested Priority Load Shedding:** Reserves concurrency headroom for `CRITICAL` traffic while shedding `BACKGROUND` and `STANDARD` requests early under saturation.
2. **Closed-Loop AIMD Concurrency Control:** Adjusts the global concurrency ceiling every **500 ms** using rolling `p95` latency feedback rather than static thresholds.
3. **Atomic Distributed Slot Metering:** Coordinates global in-flight slot counts across proxy instances via single-roundtrip Redis Lua scripts (`EVALSHA`), with lease expiration and a deterministic `memory-fallback` mode when Redis credentials are omitted.

---

## 2. Core Mechanisms & Mathematical Model

### Nested Priority Bands (`apps/proxy/src/classifier.ts`)
Spillway applies **nested capacity ceilings** rather than rigid static partitions so idle capacity remains usable during normal load while shedding lower-priority tiers first during congestion:

| Priority Tier | Default Route Matchers | Capacity Share | Ceiling at `AIMD = 25` | Shedding Order |
| :--- | :--- | :---: | :---: | :--- |
| `CRITICAL` | `/api/checkout/*`, `/api/pay/*` | **100%** | `25` slots | Last to shed; protected until full ceiling saturation |
| `STANDARD` | `/api/feed/*`, remaining `/api/*` | **85%** | `21` slots | Sheds once active slots reach 85% of the AIMD limit |
| `BACKGROUND` | `/api/analytics/*`, `/api/recommendations/*` | **65%** | `16` slots | First to shed at 65% to preserve pool headroom |

Requests may supply an explicit `X-Priority` header (`CRITICAL`, `STANDARD`, or `BACKGROUND`) to override route-based classification.

### AIMD Adaptive Concurrency Loop (`apps/proxy/src/aimd.ts`)
Every **500 ms**, `AimdController.tick()` evaluates the rolling 95th-percentile latency (`p95`) across requests completed in that window against a `150 ms` target (`initialLimit = 25`, `minLimit = 5`, `maxLimit = 100`, `decreaseFactor = 0.7`):

$$\text{limit}_{t+1} = \begin{cases} \max(\text{minLimit},\ \lfloor \text{limit}_t \times 0.7 \rfloor) & \text{if } p_{95} \ge 150\text{ ms} \\ \min(\text{maxLimit},\ \text{limit}_t + 1) & \text{if } p_{95} < 150\text{ ms and } \text{inflight} \ge 0.5 \times \text{limit}_t \\ \text{limit}_t & \text{otherwise} \end{cases}$$

Additive probing (`+1` slot) requires active utilization at or above **50%** (`inflight >= 0.5 * limit`), preventing artificial ceiling inflation during quiet intervals ahead of a sudden spike.

### Atomic Redis Lua Metering & Crash Safety (`apps/proxy/src/redis.ts`)
Spillway meters global concurrency in `spillway:inflight` using an atomic Lua script executed via `EVALSHA`:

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

* **TTL Lease Reclamation:** Each slot acquisition sets a **30-second** expiration (`ARGV[2] = "30"`). If a proxy worker crashes before releasing a slot in its `finally` block, Redis automatically reclaims the expired lease instead of permanently stranding capacity.
* **Local Fallback:** When `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` are unset, Spillway runs in `memory-fallback` mode for zero-setup local runs and CI tests.

---

## 3. System Architecture & Repository Layout

```mermaid
flowchart TD
    Client["Incoming Client Requests (/api/*)"] --> Classifier["Priority Classifier (classifier.ts)<br/>CRITICAL 100% · STANDARD 85% · BACKGROUND 65%"]
    Classifier --> Redis["Atomic Slot Meter (redis.ts)<br/>Upstash Redis Lua EVALSHA + 30s TTL<br/>(or memory-fallback)"]
    AIMD["AIMD Feedback Loop (aimd.ts · 500ms tick)<br/>p95 >= 150ms -> x0.7 | p95 < 150ms & util >= 50% -> +1"] -.-> Redis

    Redis -->|"Slot Admitted"| Upstream["Upstream Service (/upstream/*)<br/>Bounded DB Connection Pool"]
    Redis -->|"Over Tier Ceiling"| Shed["Edge Shed Response<br/>HTTP 503 + Retry-After: 2"]

    Upstream --> Release["Latency Sample + Slot Release (finally)"]
    Release --> Redis
    Release --> SSE["SSE Telemetry Stream<br/>GET /events (250ms cadence)"]
    Shed --> SSE
    SSE --> UI["Next.js 15 Chaos Control Room<br/>(/control-room)"]
```

### Repository Layout

```text
spillway/
├── .github/workflows/ci.yml              # CI pipeline: typecheck, unit/concurrency tests, build
├── apps/
│   ├── proxy/
│   │   ├── src/
│   │   │   ├── index.ts                  # Hono gateway, SSE stream, chaos/traffic endpoints, static host
│   │   │   ├── classifier.ts             # Route/header priority classification & tier ceilings
│   │   │   ├── aimd.ts                   # 500ms p95-driven AIMD concurrency controller
│   │   │   ├── redis.ts                  # Upstash Redis Lua scripts & in-memory fallback
│   │   │   ├── classifier.test.ts        # Classification & nested band unit tests
│   │   │   ├── aimd.test.ts              # AIMD probing & multiplicative backoff unit tests
│   │   │   └── concurrency.test.ts       # Concurrent burst slot-bounding & release tests
│   │   ├── .env.example
│   │   ├── package.json
│   │   └── tsconfig.json
│   └── web/
│       ├── src/
│       │   ├── app/
│       │   │   ├── page.tsx              # Showcase landing page with live SSE telemetry card
│       │   │   ├── control-room/page.tsx # Interactive Chaos Control Room route
│       │   │   ├── layout.tsx
│       │   │   └── globals.css
│       │   └── components/
│       │       ├── Navbar.tsx
│       │       ├── HeroTelemetryCard.tsx
│       │       ├── ControlRoom.tsx
│       │       └── AimdChart.tsx         # Dual-axis SVG chart (AIMD ceiling & inflight vs. p95)
│       ├── next.config.ts                # Static export (output: "export") for single-service bundle
│       └── package.json
├── experiments/
│   ├── run-benchmark.ts                  # 48-worker FIFO vs. Spillway surge harness
│   └── results.json                      # Recorded benchmark metrics
├── package.json                          # npm workspaces root scripts
└── tsconfig.json
```

---

## 4. Controlled Surge Benchmark

`experiments/run-benchmark.ts` evaluates Spillway against an unprotected FIFO baseline using **48 concurrent workers** over a **5-second** burst (`20% CRITICAL`, `40% STANDARD`, `40% BACKGROUND`) against a simulated upstream backed by an **18-connection database pool** (`35 ms ± 15%` query time plus `14 ms` queueing delay per request exceeding pool capacity):

| Mode | Priority Tier | Total | Admitted (`200`) | Shed (`503`) | Survival | `p50` | `p95` |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **Unprotected FIFO** | `CRITICAL` | 115 | 115 | 0 | 100% | 456 ms | 472 ms |
| **Unprotected FIFO** | `STANDARD` | 230 | 230 | 0 | 100% | 456 ms | 473 ms |
| **Unprotected FIFO** | `BACKGROUND` | 228 | 228 | 0 | 100% | 456 ms | 472 ms |
| **Spillway Shield** | `CRITICAL` | 2,274 | **1,128** | 1,146 | **50%** | **56 ms** | **156 ms** |
| **Spillway Shield** | `STANDARD` | 4,541 | 381 | 4,160 | 8% | 57 ms | 88 ms |
| **Spillway Shield** | `BACKGROUND` | 4,545 | 47 | 4,498 | 1% | 67 ms | 117 ms |

### Empirical Takeaways
* **88% Lower Critical `p50` Latency:** Shedding non-essential load at the edge reduced `CRITICAL` median latency from **456 ms** to **56 ms**.
* **67% Lower Critical `p95` Latency:** Tail latency for `CRITICAL` traffic fell from **472 ms** to **156 ms**, tracking closely to the `150 ms` AIMD latency target.
* **9.8x Critical Throughput Gain:** Completed `CRITICAL` requests rose from **115** under FIFO queue contention to **1,128** under Spillway while shedding 99% of `BACKGROUND` load (`4,498` of `4,545` shed).

---

## 5. HTTP API, Control Room & Diagnostic Headers

### Control Room & HTTP Endpoints
The Next.js 15 Control Room (`/control-room`) consumes `GET /events` (`text/event-stream`, emitted every `250 ms`), plots AIMD limit, active inflight slots, and rolling `p95` latency on a dual-axis SVG chart, and provides preset chaos triggers including **Flash Sale Spike** (`220 req/s` for 20s with `120 ms` DB latency) and **DB Slowdown** (`380 ms` DB latency at `90 req/s`):

| Method | Path | Function |
| :--- | :--- | :--- |
| `ALL` | `/api/*` | Classifies tier, acquires a Redis/memory slot lease, and proxies to `/upstream/*`. |
| `GET` | `/events` | Streams `telemetry` SSE frames every `250 ms`. |
| `GET` | `/health` | Returns `instanceId`, active storage backend (`upstash-redis` or `memory-fallback`), AIMD state, and chaos config. |
| `GET` | `/ready` | Executes a live Redis `PING` check (`200` when healthy, `503` when Redis is unreachable). |
| `POST` | `/admin/chaos` | Updates simulated upstream `dbLatencyMs` (`0–5000`) and `errorRate` (`0.0–1.0`). |
| `POST` | `/admin/traffic` | Starts or stops a time-bounded internal load generator (`rps`: `0–250`, `durationSec`: `5–60`). |
| `POST` | `/admin/reset` | Halts synthetic traffic, restores `35 ms` baseline latency, clears event history, and resets `spillway:inflight`. |

### Response Headers
Every `/api/*` response attaches routing and shed diagnostics:

```http
X-Spillway-Decision: ADMITTED | SHED
X-Spillway-Tier: CRITICAL | STANDARD | BACKGROUND
X-Spillway-Instance: spillway-prod-1
Retry-After: 2
```

---

## 6. Local Development & Render Deployment

### Local Setup & Verification

```bash
git clone [https://github.com/harishwaranvijayakumar-code/spillway.git](https://github.com/harishwaranvijayakumar-code/spillway.git)
cd spillway
npm install

# Optional: configure Upstash Redis Lua credentials in apps/proxy/.env
cp apps/proxy/.env.example apps/proxy/.env

# Run Hono proxy (:4000) and Next.js frontend (:3000) in separate terminals
npm run dev:proxy
npm run dev:web
```

Run typechecks, unit/concurrency tests (`node:test`), and the 48-worker benchmark:

```bash
npm run typecheck
npm test
npm run benchmark
```

### Production Deployment (Render)
Spillway exports the Next.js app into `apps/web/out` and serves static assets directly from the Hono Node.js process on a single Render Web Service:

* **Build Command:** `npm ci && npm run build`
* **Start Command:** `npm run start --workspace=@spillway/proxy`
* **Health Check Path:** `/health`
* **Environment Variables:** `NODE_VERSION=22`, `INSTANCE_ID=spillway-prod-1`, `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`
