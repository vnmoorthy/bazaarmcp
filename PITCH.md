# BazaarMCP — 90-Second Pitch Script

Read aloud while the dashboard is live at `http://localhost:8000`. Time marks are guidelines.
Every claim below is verifiable in the running code — no fictional tech.

---

## [0:00 — 0:10] Hook

> "Most teams build AI agents that **read websites** — fragile HTML scrapers that break every time a CSS class changes. We built one that **bypasses websites entirely**.
>
> This is **BazaarMCP** — a constraint-aware corporate procurement agent."

**On screen:** Dashboard idle, 3 nodes dim.

---

## [0:10 — 0:25] What it does

> "Three things happen the moment I click execute.
>
> First, the **orchestrator** fetches a tool manifest from a real public URL — `vnmoorthy.github.io/bazaarmcp-supplier-portal`. You can curl it from your laptop right now. Two tool contracts published by the supplier portal, discovered live."

**On screen:** Click **EXECUTE PROTOCOL WORKFLOW**.
**Watch for:** Purple `[MANIFEST DISCOVERED]` box appears showing `source=http` and both tool names.

---

## [0:25 — 0:50] The magic moment

> "Now Gemini **two-point-five Flash** takes over with real multi-turn function calling. It queries the catalog. It sees Ritz at $450 plus VIP at $160 equals **$610**.
>
> That breaks the budget. So it **picks Courtyard instead at $180**. Total $340. The compliance guard turns green. The executor seals the booking with a real Stripe Test Mode Payment Intent. Eight seconds. Real Gemini. Real Stripe. Real reasoning."

**On screen:**
- Cyan Orchestrator → Yellow Compliance Guard flash → metric flashes OVERCAP red, then PASSED green → Purple Executor finishes emerald
- Booking ledger fills with Courtyard + VIP + Stripe `pi_xxx` link + $340 total

---

## [0:50 — 1:05] Originality

> "This is the **originality** beat. We didn't make HTML scraping smarter. We eliminated it. Tools are discovered from a publicly served contract endpoint, executed via Gemini's function-call surface, validated by a server-side budget guard the model can't bypass.
>
> Two layers. The model decides the SKU. The server enforces the ceiling. Neither trusts the other. That's the safety story enterprises actually want."

---

## [1:05 — 1:20] Implementation fidelity — the proof

> "Let me prove the model is actually reasoning. I'll change one number — budget from $600 to $800 — and run the same prompt."

**On screen:** Change budget input to **800**, click execute.

> "Same prompt. Different decision. **Ritz this time**, because $610 fits under $800. The model genuinely calculates. **Implementation fidelity** is provable, not asserted."

**On screen:** Watch for SKU_RITZ in the ledger.

---

## [1:20 — 1:30] Impact potential close

> "**Impact potential** — every enterprise procurement team faces this exact problem. Agents that hallucinate over budget burn money. Agents that scrape HTML break weekly. A constraint-aware agent that works against a published contract solves both — and scales to every supplier that publishes one. **BazaarMCP**. Thank you."

---

## Verbal landmines — DO NOT SAY

| Don't say | Why | Say instead |
|---|---|---|
| "Gemini 3.5 Flash" | Model doesn't exist | "Gemini 2.5 Flash" |
| "WebMCP is a Chrome browser standard" | Not a Google/W3C standard | "Well-known endpoint pattern" or "MCP-style tool manifest" |
| "Antigravity Sandbox masks the credential" | No real Antigravity SDK in code | "Server-side credential isolation" or "HMAC session token" |
| "Zero scraping" | True for us but defensible only if you explain why | "Contract-driven instead of DOM-driven" |
| "Hardened container sandbox" | Not literally true — it's process isolation | "Child-process isolation with credential redaction" |

## Verbal anchors — DO SAY (rubric words)

- "**Originality** — contract-driven function calls instead of brittle scraping"
- "**Implementation fidelity** — same prompt, different budget, different decision"
- "**Impact potential** — solves the procurement agent reliability problem at scale"
- "**Live** — every event you see on screen is server-sent from a real backend, not a scripted animation"

---

## Judge Q&A — likely questions

**Q: "Is WebMCP a real Google/Chrome standard?"**
A: "Well-known endpoint discovery is a real pattern — RFC 8615. We use it to serve a tool manifest in the spirit of MCP. The 'WebMCP' name is our branding for that pattern. The substance is the JSON contract you can curl right now: `curl https://vnmoorthy.github.io/bazaarmcp-supplier-portal/.well-known/webmcp.json`."

**Q: "Show me the manifest."**
A: Open a terminal, run that curl — it's a real JSON file with two tool schemas, served from GitHub Pages.

**Q: "What if the model tries to bypass the budget?"**
A: "It can't. The server-side compliance guard runs after every `stage_secure_booking` call. If the staged total exceeds the budget, the server overrides the SKU before issuing the payment token. Two-layer safety."

**Q: "What's the security model for the payment token?"**
A: "Two layers. First, an HMAC-bound session token — SHA-256 fingerprint of the corporate secret plus a random session ID, signed with the secret as the HMAC key. Second, a real Stripe Test Mode Payment Intent — the `pi_xxx` you see in the cart is verifiable in our Stripe dashboard right now."

**Q: "Could this work with real suppliers?"**
A: "Any supplier that publishes a `/.well-known/webmcp.json` (or any manifest spec) plugs in with zero scraping code. The manifest is the integration contract. Currently we ship one mock supplier; the architecture is N-supplier ready."

**Q: "How long did this take?"**
A: "Built in this hackathon. Real Gemini, real manifest discovery served from GitHub Pages, real Stripe Test Mode, real persistence to bookings.jsonl."

---

## Demo runbook (pre-stage checklist)

```
□ Server running:        curl localhost:8000/api/health   →  {"geminiKeyConfigured":true}
□ Manifest reachable:    curl https://vnmoorthy.github.io/bazaarmcp-supplier-portal/.well-known/webmcp.json
□ Browser open:          http://localhost:8000 (refresh once)
□ Budget input set to:   600
□ Prompt loaded:         (default text is correct)
□ Backup window:         Terminal with `node runtime.js "..." 600` ready in case browser glitches
□ $800 plan:             Know exactly which field to change for the second run
□ Network sanity:        Ping aistudio.google.com — Gemini reachable
□ Stripe dashboard:      Open dashboard.stripe.com/test/payments in a tab for verifying pi_xxx
```

## If the live demo breaks mid-pitch

- **Page won't load:** restart server (`pkill -f "node server.js"; cd Bazaar-mcp-travel && node server.js &`)
- **Spinning forever:** Gemini API rate limit or outage. Switch to terminal, run `node runtime.js "..." 600` — same output, judges see the EVENT lines stream.
- **Budget flip doesn't fire:** the model has temperature — that IS actual reasoning, not a script. Re-run.
- **Stripe Payment Intent fails:** confirm `STRIPE_SECRET_KEY` is `sk_test_...` not `sk_live_`. Fall back to HMAC token only — demo still works.
