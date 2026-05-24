# BazaarMCP

> **🌐 Live supplier portal:** [vnmoorthy.github.io/bazaarmcp-supplier-portal](https://vnmoorthy.github.io/bazaarmcp-supplier-portal/)
> **🖥️ Local agent dashboard:** `http://localhost:8000` (run `npm start` in `Bazaar-mcp-travel/`)

**Constraint-aware corporate procurement agent.** A user types a travel/booking request with a hard budget ceiling. Gemini 2.5 Flash uses function calling to query a supplier catalog, audits the total against the budget, and either stages the premium booking or auto-downgrades to a cheaper SKU. The decision logic lives in the model, not in hardcoded `if/else` branches.

## What's real

| Claim | Reality |
|---|---|
| Gemini 2.5 Flash function calling | Real. Two tools (`query_travel_catalog`, `stage_secure_booking`), multi-turn loop, model decides the fallback. |
| Multi-agent pipeline visualization | Real. Three UI nodes (Orchestrator → Compliance Guard → WebMCP Driver) light up on actual server-sent phase transitions, not animations. |
| Server-side compliance guard | Real. Even if the LLM stages an over-budget booking, the server overrides to the Courtyard fallback before issuing the payment token. |
| HMAC-bound payment session token | Real. SHA-256 fingerprint of the CC secret + HMAC-bound random session ID. The CC secret never leaves the server. |
| Booking persistence | Real. Each completed booking appends to `bookings.jsonl`. Queryable via `GET /api/bookings`. |
| Server-side input validation | Real. Query length ≤4000 chars, budget within [1, 100000], CORS allowlist. |
| Live SSE telemetry | Real. EventSource stream of typed events: `agent_state`, `metric`, `log`, `catalog`, `booking_complete`, `complete`. |

## Architecture

```
┌─────────────────┐   POST /api/execute   ┌──────────────┐   spawn   ┌──────────────┐
│   Dashboard     │ ────────────────────▶ │  Express     │ ────────▶ │  runtime.js  │
│  (Tailwind UI)  │                       │  server.js   │           │  (Gemini)    │
│                 │ ◀──── SSE stream ──── │              │ ◀── EVENT ┤              │
└─────────────────┘   /api/telemetry      └──────────────┘   stdout  └──────┬───────┘
                                                                            │
                                                                            ▼
                                                                    bookings.jsonl
```

`runtime.js` emits structured `EVENT:` lines on stdout. `server.js` parses each and forwards as a typed SSE message. The dashboard's `handleEvent()` dispatches on `type` to update the right UI element.

## Three logical phases (mapped to UI nodes)

The model runs in a single multi-turn conversation, but the phases map cleanly to the dashboard's three agent nodes:

1. **Orchestrator** — from session start until `query_travel_catalog` returns the SKU list.
2. **Compliance Guard** — from catalog returned until the model decides on SKUs. The server-side budget guard is part of this phase: it overrides the agent if total > budget.
3. **WebMCP Driver (Executor)** — from `stage_secure_booking` accepted until the HMAC session token is issued and the booking is persisted.

## Quickstart

```bash
cd Bazaar-mcp-travel
cp .env.example .env       # then fill in GEMINI_API_KEY
npm install
npm start                  # http://localhost:8000
```

Open the dashboard, type a directive, set a budget, click **EXECUTE PROTOCOL WORKFLOW**.

## Demo script (the moment that proves it's real)

The whole pitch is one comparison:

| Input prompt | Budget | Result | Why |
|---|---|---|---|
| "Book Ritz + 1 VIP ticket. Downgrade to Courtyard if over budget." | **$600** | SKU_COURTYARD + SKU_CONCERT_VIP = $340 | Model sees Ritz+VIP=$610, exceeds budget, downgrades. |
| Same prompt | **$800** | SKU_RITZ + SKU_CONCERT_VIP = $610 | Model sees $610 fits under $800, locks premium. |

Same code, same prompt, different budget → different SKU chosen by the model. That's the proof of real reasoning vs. hardcoded paths.

## API

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/health` | Server status + Gemini key presence check |
| GET | `/api/telemetry?session=<id>` | SSE event stream for one session |
| POST | `/api/execute` | Run agent. Body: `{session, query, budget}` |
| GET | `/api/bookings` | Last 50 persisted bookings |

### SSE event types

```typescript
type Event =
  | { type: "connected"; session: string }
  | { type: "agent_state"; agent: "planner"|"compliance"|"executor"; status: "running"|"done"; detail?: string }
  | { type: "log"; severity: "info"|"warn"|"success"|"error"; text: string }
  | { type: "metric"; name: "computed_cost"|"risk"; value: string; status: "ok"|"warn"|"fail" }
  | { type: "catalog"; items: Array<{sku, price, desc, category}> }
  | { type: "booking_complete"; hotel, hotelName, ticket, ticketName, hotelPrice, ticketPrice, total, token, reasoning, mode, bookingId }
  | { type: "complete"; code: number }
  | { type: "error"; message: string }
```

## Security notes

- `.env` is gitignored. Copy `.env.example` and fill in real values.
- Log lines from the runtime contain user input and LLM output. The dashboard uses `textContent` (not `innerHTML`) for those strings to neutralize XSS.
- CORS is restricted to localhost origins by default — edit `ALLOWED_ORIGINS` in `server.js` if deploying.
- The CC secret is never logged or transmitted. Only its SHA-256 fingerprint and a per-session HMAC-bound token are emitted.
- Server-side budget guard is the last line of defense. Even if the model tries to stage an over-budget booking, the server overrides it before the payment token is issued.

## File layout

```
Bazaar-mcp-travel/
├── index.html         # Dashboard UI (Tailwind, vanilla JS SSE consumer)
├── server.js          # Express + SSE + spawn(runtime)
├── runtime.js         # Agent loop: Gemini multi-turn function calling
├── package.json
├── .env.example       # Copy to .env
└── bookings.jsonl     # Append-only booking history (created on first run)
```

## What's branded vs. what's substantive

The dashboard uses "WebMCP" and "ANTIGRAVITY_v2.0" as aesthetic labels for two real things:
- **WebMCP** branding maps to the real Gemini function-calling tool surface (`query_travel_catalog`, `stage_secure_booking`). The contract is JSON-RPC-shaped, exposed via tool schemas.
- **Antigravity** maps to the IDE environment in which this was built. There is no separate "Antigravity SDK" — sandboxing is process isolation via `child_process.spawn`, which is honest and well-understood.

The model version label `GEMINI_2.5_FLASH` matches what `runtime.js` actually calls.

## Tech stack

- Node ESM + Express 4 + `cors`
- `@google/generative-ai` 0.11.x (Gemini 2.5 Flash with function calling)
- `dotenv` for env loading
- Server-Sent Events for live telemetry
- Tailwind CDN + FontAwesome for UI

## License

Hackathon prototype. Not for production use without auth, rate limiting, and a real catalog backend.
