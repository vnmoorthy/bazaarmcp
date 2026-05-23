import express from "express";
import cors from "cors";
import { spawn } from "child_process";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";
import dotenv from "dotenv";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.join(__dirname, ".env") });

const app = express();
const PORT = process.env.PORT || 8000;
const BOOKINGS_FILE = path.join(__dirname, "bookings.jsonl");

// Restrict CORS to localhost during dev. Loosen later only if deployed.
const ALLOWED_ORIGINS = [
    `http://localhost:${PORT}`,
    `http://127.0.0.1:${PORT}`,
    "http://localhost:3000",
    "http://localhost:5173"
];
app.use(cors({
    origin: (origin, cb) => {
        if (!origin) return cb(null, true);            // same-origin
        if (ALLOWED_ORIGINS.includes(origin)) return cb(null, true);
        return cb(new Error("CORS: origin not allowed"));
    }
}));
app.use(express.json({ limit: "16kb" }));
// dotfiles:'allow' is required so /.well-known/webmcp.json (and any future
// well-known endpoints) are reachable. Without this, express.static returns 403.
app.use(express.static(__dirname, { dotfiles: "allow" }));

// SSE clients keyed by session
const activeSessions = new Map();

// Helper: send a typed event to one SSE client
function sendSSE(res, type, data) {
    res.write(`data: ${JSON.stringify({ type, ...data })}\n\n`);
}

// ───────── Telemetry SSE ─────────
app.get("/api/telemetry", (req, res) => {
    const { session } = req.query;
    if (!session) return res.status(400).json({ error: "session query parameter required" });

    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders();

    sendSSE(res, "connected", { session });
    activeSessions.set(session, res);
    console.log(`🔌 [SERVER] Telemetry connected: session=${session}`);

    // Heartbeat every 15s to keep proxies alive
    const heartbeat = setInterval(() => res.write(": ping\n\n"), 15000);

    req.on("close", () => {
        clearInterval(heartbeat);
        activeSessions.delete(session);
        console.log(`🔌 [SERVER] Telemetry disconnected: session=${session}`);
    });
});

// ───────── Execute Endpoint ─────────
app.post("/api/execute", (req, res) => {
    const { session, query, budget } = req.body;
    if (!session || !query || typeof budget !== "number") {
        return res.status(400).json({ error: "session, query (string), budget (number) required" });
    }
    if (query.length > 4000) {
        return res.status(400).json({ error: "query exceeds 4000 chars" });
    }
    if (budget < 1 || budget > 100000) {
        return res.status(400).json({ error: "budget must be between 1 and 100000" });
    }

    const sseResponse = activeSessions.get(session);
    if (!sseResponse) {
        return res.status(400).json({ error: "Establish telemetry channel (EventSource) first" });
    }

    console.log(`🚀 [SERVER] Execution start: session=${session} budget=$${budget}`);

    const scriptPath = path.join(__dirname, "runtime.js");
    const child = spawn("node", [scriptPath, query, String(budget)], {
        env: {
            ...process.env,
            GEMINI_API_KEY: process.env.GEMINI_API_KEY,
            CORPORATE_CC_TOKEN: process.env.CORPORATE_CC_TOKEN
        }
    });

    let buffer = "";
    let structuredResult = null;

    function handleLine(line) {
        if (!line.trim()) return;

        // Structured EVENT lines from runtime.js
        if (line.startsWith("EVENT: ")) {
            try {
                const event = JSON.parse(line.slice(7));
                const { type, ...data } = event;
                sendSSE(sseResponse, type, data);
                if (type === "booking_complete") {
                    structuredResult = data;
                }
            } catch (e) {
                console.error("Failed to parse EVENT line:", e.message, line.slice(0, 200));
            }
            return;
        }

        // Legacy: human-readable log stream
        sendSSE(sseResponse, "raw_log", { message: line });

        // Backward-compat: structured packet marker
        const marker = "🏁 [SUCCESS] Execution output structured packet:";
        if (line.includes(marker)) {
            try {
                const jsonStr = line.split(marker)[1];
                structuredResult = structuredResult || JSON.parse(jsonStr);
            } catch (e) {
                console.error("Failed to parse final packet:", e.message);
            }
        }
    }

    child.stdout.on("data", chunk => {
        buffer += chunk.toString();
        const lines = buffer.split("\n");
        buffer = lines.pop();
        for (const line of lines) handleLine(line);
    });

    child.stderr.on("data", data => {
        const msg = data.toString();
        console.error(`❌ [RUNTIME STDERR]: ${msg}`);
        sendSSE(sseResponse, "error", { message: msg });
    });

    child.on("close", code => {
        if (buffer.trim()) handleLine(buffer);
        console.log(`🏁 [SERVER] Session ${session} exited code=${code}`);
        sendSSE(sseResponse, "complete", { code, result: structuredResult });
    });

    res.json({ status: "started", session });
});

// ───────── Bookings History ─────────
app.get("/api/bookings", (req, res) => {
    try {
        if (!fs.existsSync(BOOKINGS_FILE)) return res.json({ bookings: [] });
        const lines = fs.readFileSync(BOOKINGS_FILE, "utf8").split("\n").filter(Boolean);
        const bookings = lines.map(l => {
            try { return JSON.parse(l); } catch { return null; }
        }).filter(Boolean).reverse().slice(0, 50);
        res.json({ bookings });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// ───────── Health ─────────
app.get("/api/health", (req, res) => {
    res.json({
        status: "ok",
        ts: new Date().toISOString(),
        sessions: activeSessions.size,
        geminiKeyConfigured: !!(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.startsWith("AIza"))
    });
});

app.listen(PORT, () => {
    console.log(`⚡ [SERVER] BazaarMCP running at http://localhost:${PORT}`);
    console.log(`   GET  /api/health     — server status`);
    console.log(`   GET  /api/telemetry  — SSE event stream (requires ?session=)`);
    console.log(`   POST /api/execute    — run agent (requires session, query, budget)`);
    console.log(`   GET  /api/bookings   — recent persisted bookings`);
});
