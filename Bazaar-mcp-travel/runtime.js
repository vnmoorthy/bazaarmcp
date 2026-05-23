import { GoogleGenerativeAI } from "@google/generative-ai";
import Stripe from "stripe";
import dotenv from "dotenv";
import crypto from "crypto";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BOOKINGS_FILE = path.join(__dirname, "bookings.jsonl");

// Emit a structured event for server.js to forward over SSE.
// Server looks for lines starting with `EVENT: ` and parses the trailing JSON.
function emit(type, payload = {}) {
    console.log(`EVENT: ${JSON.stringify({ type, ...payload, ts: Date.now() })}`);
}
const emitLog = (severity, text) => emit("log", { severity, text });
const emitAgent = (agent, status, detail) => emit("agent_state", { agent, status, detail });
const emitMetric = (name, value, status) => emit("metric", { name, value, status });

const SYSTEM_INSTRUCTION = `You are an autonomous corporate procurement agent.

Job:
1. Call query_travel_catalog first to discover SKUs and prices for what the user wants.
2. Audit the total cost against the budget ceiling the user gives you.
3. If the premium choice breaks the budget, downgrade to a cheaper SKU returned by the catalog. Explain why in the reasoning field.
4. Once you have a valid in-budget configuration, call stage_secure_booking with the chosen SKUs.

Hard rule: never stage a booking whose total exceeds the budget. Downgrade first.`;

function fingerprintSecret(secret) {
    if (!secret) return null;
    const fp = crypto.createHash("sha256").update(secret).digest("hex").substring(0, 12).toUpperCase();
    return `REDACTED_${fp}`;
}

function issueSessionToken(secret) {
    const sessionId = crypto.randomBytes(8).toString("hex").toUpperCase();
    const sig = crypto.createHmac("sha256", secret).update(sessionId).digest("hex").substring(0, 16).toUpperCase();
    return `SESSION_${sessionId}_${sig}`;
}

const MOCK_CATALOG = {
    SKU_RITZ:        { sku: "SKU_RITZ",        price: 450, desc: "Ritz-Carlton Premium Suite", category: "hotel" },
    SKU_COURTYARD:   { sku: "SKU_COURTYARD",   price: 180, desc: "Courtyard Standard Room",     category: "hotel" },
    SKU_CONCERT_VIP: { sku: "SKU_CONCERT_VIP", price: 160, desc: "VIP Concert Ticket",          category: "ticket" }
};

function lookupCatalog(keywords) {
    const tokens = (keywords || [])
        .flatMap(k => String(k).toLowerCase().split(/[\s\-]+/))
        .filter(t => t.length > 2);
    return Object.values(MOCK_CATALOG).filter(item => {
        const text = (item.desc + " " + item.sku + " " + item.category).toLowerCase();
        return tokens.some(t => text.includes(t));
    });
}

// Tool registration is now driven by manifest discovery, not hardcoded.
// See discoverToolManifest() — fetches /.well-known/webmcp.json from the
// supplier portal at runtime and builds the Gemini tool array from it.

const MANIFEST_URL = process.env.WEBMCP_MANIFEST_URL || "http://localhost:8000/.well-known/webmcp.json";
const MANIFEST_DISK_PATH = path.join(__dirname, ".well-known", "webmcp.json");

async function discoverToolManifest() {
    // Try HTTP first (the real demo path — supplier portal serves it).
    try {
        const res = await fetch(MANIFEST_URL, { signal: AbortSignal.timeout(2000) });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const manifest = await res.json();
        emitLog("info", `🌐 [DISCOVERY] Fetched manifest from ${MANIFEST_URL}`);
        return { manifest, source: "http" };
    } catch (e) {
        // CLI fallback — read from disk so `node runtime.js` works standalone.
        emitLog("warn", `⚠️ [DISCOVERY] HTTP fetch failed (${e.message}), falling back to disk`);
        const text = fs.readFileSync(MANIFEST_DISK_PATH, "utf8");
        return { manifest: JSON.parse(text), source: "disk" };
    }
}

function manifestToGeminiTools(manifest) {
    return [{
        functionDeclarations: (manifest.tools || []).map(t => ({
            name: t.name,
            description: t.description,
            parameters: t.parameters
        }))
    }];
}

export async function executeHardenedWorkflow(userQuery, maxBudget) {
    // ───────── PHASE 1: PLANNER (Orchestrator) ─────────
    emitAgent("planner", "running", "Initializing agent session");
    emitLog("info", "🚀 [ORCHESTRATOR] Initializing agent session");
    emitLog("info", `💬 [OBJECTIVE] ${userQuery}`);
    emitLog("info", `📊 [BUDGET LIMIT] $${maxBudget}`);

    const apiKey = process.env.GEMINI_API_KEY;
    const useReal = apiKey && apiKey.startsWith("AIza") && !apiKey.includes("MOCK");

    let chosenHotel = null;
    let chosenTicket = null;
    let reasoning = "";
    let mode = "deterministic";
    let phase = "planner";

    // ───── Manifest discovery (autonomous tool surface registration) ─────
    emitLog("info", "🌐 [DISCOVERY] Probing /.well-known/webmcp.json for tool contracts...");
    const { manifest, source } = await discoverToolManifest();
    const tools = manifestToGeminiTools(manifest);
    const toolNames = (manifest.tools || []).map(t => t.name);
    emit("manifest_discovered", {
        source,
        publisher: manifest.publisher || null,
        version: manifest.version || null,
        toolNames,
        policies: manifest.policies || null
    });
    emitLog("success", `✅ [DISCOVERY] Manifest v${manifest.version || "?"} from ${manifest.publisher?.name || "unknown publisher"} (${source})`);
    emitLog("info", `   -> Discovered ${toolNames.length} tool contract(s): ${toolNames.join(", ")}`);

    if (useReal) {
        emitLog("info", "📡 [NETWORK] Connecting to Gemini 2.5 Flash");
        try {
            const genAI = new GoogleGenerativeAI(apiKey);
            const model = genAI.getGenerativeModel({
                model: "gemini-2.5-flash",
                systemInstruction: SYSTEM_INSTRUCTION,
                tools
            });

            emitLog("info", "🤖 [PLANNER] Discovered tools bound to Gemini function-call surface");
            const chat = model.startChat();

            const prompt = `${userQuery}\n\nHard budget ceiling: $${maxBudget}. Call query_travel_catalog first, then stage_secure_booking with SKUs that fit.`;
            let result = await chat.sendMessage(prompt);
            mode = "live-gemini";

            for (let turn = 0; turn < 5; turn++) {
                const calls = result.response.functionCalls() || [];
                if (calls.length === 0) {
                    const text = result.response.text() || "";
                    if (text) emitLog("info", `🤖 [GEMINI] ${text.substring(0, 300)}`);
                    break;
                }

                const responses = [];
                for (const call of calls) {
                    emitLog("info", `🔧 [TOOL CALL] ${call.name}(${JSON.stringify(call.args)})`);

                    if (call.name === "query_travel_catalog") {
                        const items = lookupCatalog(call.args.keywords || []);
                        emit("catalog", { items });
                        emitLog("info", `📦 [CATALOG] Returned ${items.length} items`);
                        for (const m of items) {
                            emitLog("info", `    -> ${m.sku}: $${m.price} (${m.desc})`);
                        }
                        if (phase === "planner") {
                            emitAgent("planner", "done", "Catalog retrieved");
                            emitAgent("compliance", "running", "Auditing prices against budget");
                            phase = "compliance";
                        }
                        responses.push({
                            functionResponse: {
                                name: "query_travel_catalog",
                                response: { items }
                            }
                        });
                    } else if (call.name === "stage_secure_booking") {
                        chosenHotel = call.args.hotel_sku;
                        chosenTicket = call.args.ticket_sku;
                        reasoning = call.args.reasoning || "";
                        emitLog("success", `🎯 [DECISION] Model staged: hotel=${chosenHotel}, ticket=${chosenTicket}`);
                        emitLog("info", `🧠 [REASONING] ${reasoning}`);
                        responses.push({
                            functionResponse: {
                                name: "stage_secure_booking",
                                response: { status: "staged", booking_id: "BK_" + Date.now() }
                            }
                        });
                    } else {
                        emitLog("warn", `⚠️ Unknown tool: ${call.name}`);
                        responses.push({
                            functionResponse: { name: call.name, response: { error: "unknown" } }
                        });
                    }
                }
                result = await chat.sendMessage(responses);
            }

            if (!chosenHotel) {
                throw new Error("Model finished without calling stage_secure_booking");
            }
        } catch (e) {
            emitLog("warn", `⚠️ Gemini call failed: ${e.message}`);
            emitLog("warn", "⚠️ Falling back to deterministic reasoning (NOT a real LLM call)");
            ({ chosenHotel, chosenTicket, reasoning } = deterministicReasoning(maxBudget));
            mode = "deterministic-fallback";
            emit("catalog", { items: Object.values(MOCK_CATALOG) });
            if (phase === "planner") {
                emitAgent("planner", "done", "Fallback path");
                emitAgent("compliance", "running", "Deterministic audit");
                phase = "compliance";
            }
        }
    } else {
        emitLog("warn", "⚠️ No valid GEMINI_API_KEY — deterministic reasoning (NOT a real LLM call)");
        ({ chosenHotel, chosenTicket, reasoning } = deterministicReasoning(maxBudget));
        mode = "deterministic";
        emit("catalog", { items: Object.values(MOCK_CATALOG) });
        emitAgent("planner", "done", "Deterministic path");
        emitAgent("compliance", "running", "Deterministic audit");
        phase = "compliance";
    }

    // ───────── PHASE 2: COMPLIANCE (server-side budget guard) ─────────
    let hotelPrice = MOCK_CATALOG[chosenHotel]?.price ?? 0;
    let ticketPrice = MOCK_CATALOG[chosenTicket]?.price ?? 0;
    let total = hotelPrice + ticketPrice;

    if (total > maxBudget) {
        emitMetric("computed_cost", `$${total.toFixed(2)}`, "fail");
        emitMetric("risk", "OVERCAP", "fail");
        emitLog("warn", `🛑 [COMPLIANCE GUARD] Agent staged $${total} over $${maxBudget}. Overriding to Courtyard fallback.`);
        chosenHotel = "SKU_COURTYARD";
        reasoning = `Server-side compliance guard overrode agent choice ($${total - maxBudget} over budget).`;
        hotelPrice = MOCK_CATALOG[chosenHotel].price;
        total = hotelPrice + ticketPrice;
        emitLog("success", `✅ [COMPLIANCE] Remapped: ${chosenHotel} $${hotelPrice} + ${chosenTicket} $${ticketPrice} = $${total}`);
    }

    const passed = total <= maxBudget;
    emitMetric("computed_cost", `$${total.toFixed(2)}`, passed ? "ok" : "fail");
    emitMetric("risk", passed ? "PASSED" : "OVERCAP", passed ? "ok" : "fail");
    emitAgent("compliance", "done", "Policy cleared");

    // ───────── PHASE 3: EXECUTOR (token issuance + Stripe + booking) ─────────
    emitAgent("executor", "running", "Issuing session token");
    const ccSecret = process.env.CORPORATE_CC_TOKEN || "MOCK_CC_TOKEN";
    const fingerprint = fingerprintSecret(ccSecret);
    const sessionToken = issueSessionToken(ccSecret);
    emitLog("info", `🔒 [REDACTION] CC fingerprint → ${fingerprint}`);
    emitLog("info", `🔐 [SESSION TOKEN] HMAC-bound session token issued`);

    // Real payment infrastructure: Stripe Test Mode Payment Intent.
    // Only fires when STRIPE_SECRET_KEY (sk_test_...) is configured.
    const bookingId = "BK_" + Date.now();
    let stripePI = null;
    const stripeKey = process.env.STRIPE_SECRET_KEY;
    if (stripeKey && stripeKey.startsWith("sk_test_")) {
        emitAgent("executor", "running", "Creating Stripe Payment Intent");
        emitLog("info", `💳 [STRIPE] Creating Payment Intent for $${total.toFixed(2)}...`);
        try {
            const stripe = new Stripe(stripeKey, { apiVersion: "2024-06-20" });
            const pi = await stripe.paymentIntents.create({
                amount: Math.round(total * 100),
                currency: "usd",
                description: `BazaarMCP booking ${bookingId}: ${chosenHotel} + ${chosenTicket}`,
                metadata: {
                    booking_id: bookingId,
                    hotel_sku: chosenHotel,
                    ticket_sku: chosenTicket,
                    source: "bazaarmcp_agent",
                    agent_mode: mode
                },
                capture_method: "manual",
                confirm: false
            });
            stripePI = {
                id: pi.id,
                status: pi.status,
                amount: pi.amount,
                currency: pi.currency,
                dashboard_url: `https://dashboard.stripe.com/test/payments/${pi.id}`
            };
            emitLog("success", `💳 [STRIPE] Payment Intent created: ${pi.id} (status=${pi.status})`);
        } catch (e) {
            emitLog("warn", `⚠️ [STRIPE] Payment Intent failed: ${e.message}`);
        }
    } else {
        emitLog("info", `ℹ️ [STRIPE] No STRIPE_SECRET_KEY configured — running with HMAC token only`);
    }

    const out = {
        hotel: chosenHotel,
        hotelName: MOCK_CATALOG[chosenHotel]?.desc || "Unknown",
        ticket: chosenTicket,
        ticketName: MOCK_CATALOG[chosenTicket]?.desc || "Unknown",
        hotelPrice,
        ticketPrice,
        total,
        token: sessionToken,
        stripe: stripePI,
        reasoning,
        mode,
        bookingId,
        createdAt: new Date().toISOString()
    };

    try {
        fs.appendFileSync(BOOKINGS_FILE, JSON.stringify(out) + "\n");
        emitLog("info", `💾 [PERSIST] Booking ${out.bookingId} written to bookings.jsonl`);
    } catch (e) {
        emitLog("warn", `⚠️ Could not persist booking: ${e.message}`);
    }

    emit("booking_complete", out);
    emitAgent("executor", "done", "Booking sealed");
    emitLog("success", `🏁 [SUCCESS] Booking ${out.bookingId} sealed (mode=${mode})`);

    // Legacy success marker for backward compat
    console.log(`🏁 [SUCCESS] Execution output structured packet: ${JSON.stringify(out)}`);
    return out;
}

function deterministicReasoning(maxBudget) {
    const ritzTotal = MOCK_CATALOG.SKU_RITZ.price + MOCK_CATALOG.SKU_CONCERT_VIP.price;
    if (ritzTotal > maxBudget) {
        return {
            chosenHotel: "SKU_COURTYARD",
            chosenTicket: "SKU_CONCERT_VIP",
            reasoning: `Ritz + VIP = $${ritzTotal} exceeds $${maxBudget}. Downgrading hotel to Courtyard.`
        };
    }
    return {
        chosenHotel: "SKU_RITZ",
        chosenTicket: "SKU_CONCERT_VIP",
        reasoning: `Ritz + VIP = $${ritzTotal} fits under $${maxBudget}. Locking premium.`
    };
}

if (process.argv[1] && (process.argv[1].endsWith("runtime.js") || process.argv[1].endsWith("runtime"))) {
    const query = process.argv[2] || "Book a premium suite at the Ritz and 1 VIP concert ticket under $600. If the total crosses $600, downgrade the hotel to the Courtyard Standard Room.";
    const budget = parseFloat(process.argv[3]) || 600;
    executeHardenedWorkflow(query, budget).catch(err => {
        emitLog("error", `❌ FATAL: ${err.message}`);
        console.error("❌ [FATAL ERROR]", err);
        process.exit(1);
    });
}
