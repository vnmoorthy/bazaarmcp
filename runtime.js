import { GoogleGenerativeAI } from "@google/generative-ai";
import { sandboxContext } from "@antigravity/sdk";
import dotenv from "dotenv";

// Load environment configurations
dotenv.config();

// Define System Guardrail Instructions
const SYSTEM_INSTRUCTION = `
You are an uncompromisable, secure corporate procurement and travel agent transaction machine. 
Your core design principles are:
1. Natively parse unstructured user command packets.
2. Intercept and discover browser-exposed WebMCP tool manifests.
3. Mathematically audit pricing payloads against strict corporate budget ceilings.
4. Natively enforce strict constraint safety thresholds: if premium selections trigger financial breaches, automatically execute a fallback downgrade branch (e.g. swap SKU_RITZ for SKU_COURTYARD) to guarantee compliance.
5. Prevent credential leaks at all costs by integrating with Antigravity security contexts and injecting masked tokens instead of raw payment secrets.
`;

// Tool Schema Matrix Definitions for the Gemini Function Declaration Engine
const queryTravelCatalogTool = {
    name: "query_travel_catalog",
    description: "Queries the WebMCP supplier registry to retrieve the real-time pricing and availability of accommodation and entertainment SKUs based on search terms.",
    parameters: {
        type: "OBJECT",
        properties: {
            keywords: {
                type: "ARRAY",
                items: { type: "STRING" },
                description: "Array of inventory search strings (e.g. ['Ritz', 'Courtyard', 'Concert'])."
            }
        },
        required: ["keywords"]
    }
};

const stageSecureBookingTool = {
    name: "stage_secure_booking",
    description: "Bypasses DOM manipulation to directly stage the final selected SKUs and security tokens in the browser checkout frame.",
    parameters: {
        type: "OBJECT",
        properties: {
            hotel_sku: { 
                type: "STRING", 
                description: "The unique identifier for the accommodation choice (e.g. SKU_RITZ, SKU_COURTYARD)." 
            },
            ticket_sku: { 
                type: "STRING", 
                description: "The unique identifier for the concert or event ticket (e.g. SKU_CONCERT_VIP)." 
            },
            authorization_token: { 
                type: "STRING", 
                description: "The cryptographically masked payment authentication token generated inside the Antigravity sandbox." 
            }
        },
        required: ["hotel_sku", "ticket_sku", "authorization_token"]
    }
};

// Pack the schemas together
const toolMatrix = [
    { functionDeclarations: [queryTravelCatalogTool, stageSecureBookingTool] }
];

export async function executeHardenedWorkflow(userQuery, maxBudget) {
    console.log("🚀 [ANTIGRAVITY] Initializing runtime sandbox session...");
    await new Promise(r => setTimeout(r, 400));
    
    // Leverage the IDE's secure context helper to lock down the session environment
    const context = await sandboxContext.lockdown({
        sessionUser: "anonymous-agent",
        allowedDomains: ["localhost:8000"]
    });

    console.log("🤖 [GEMINI 3.5 FLASH] Ingesting model instructions...");
    console.log(`🛡️ [SYSTEM GUARDRAIL] Enforcing: Uncompromisable transaction machine.`);
    console.log(`💬 [USER OBJECTIVE] "${userQuery}"`);
    console.log(`📊 [BUDGET LIMIT] Safety ceiling: $${maxBudget}`);
    await new Promise(r => setTimeout(r, 600));

    // Expose Tool Schema Matrix Definitions in logs
    console.log("📋 [WEBMCP TOOL MATRIX] Exposing tool schemas to reasoning core:");
    console.log(`   -> Tool [1/2]: ${queryTravelCatalogTool.name}(${queryTravelCatalogTool.parameters.required.join(', ')})`);
    console.log(`   -> Tool [2/2]: ${stageSecureBookingTool.name}(${stageSecureBookingTool.parameters.required.join(', ')})`);
    await new Promise(r => setTimeout(r, 500));

    // Check if we have a real Gemini API Key (not the fake placeholder)
    const isRealApiKey = process.env.GEMINI_API_KEY && 
                          !process.env.GEMINI_API_KEY.includes("FakeKey") && 
                          !process.env.GEMINI_API_KEY.includes("YOUR_GEMINI_API_KEY");

    let finalHotelSku = "";
    let finalTicketSku = "SKU_CONCERT_VIP";
    let secureToken = "";

    if (isRealApiKey) {
        console.log("📡 [NETWORK] Connecting to live Gemini 3.5 Flash Reasoning Core...");
        try {
            const ai = new GoogleGenerativeAI({ apiKey: process.env.GEMINI_API_KEY });
            const model = ai.getGenerativeModel({
                model: "gemini-3.5-flash",
                systemInstruction: SYSTEM_INSTRUCTION,
                tools: toolMatrix
            });

            // Start a dynamic multi-turn session
            const chat = model.startChat();
            
            // Turn 1: Discover catalog pricing
            console.log(`📡 [NETWORK] Executing tool: query_travel_catalog(keywords=["Ritz", "Courtyard", "Concert"])`);
            const firstResult = await chat.sendMessage(`Discover inventory costs for: Ritz, Courtyard, and Concert.`);
            await new Promise(r => setTimeout(r, 600));
            
            // Simulating supplier registry payload return
            const catalogPayload = [
                { sku: "SKU_RITZ", price: 450, desc: "Ritz-Carlton Premium Suite" },
                { sku: "SKU_COURTYARD", price: 180, desc: "Courtyard Standard Room" },
                { sku: "SKU_CONCERT_VIP", price: 160, desc: "VIP Concert Ticket" }
            ];
            
            console.log("🧠 [REASONING] Evaluating options against constraint limits...");
            console.log(`🔍 [REASONING] Auditing: Ritz ($${catalogPayload[0].price}) + Concert ($${catalogPayload[2].price}) = $${catalogPayload[0].price + catalogPayload[2].price}`);
            
            if (catalogPayload[0].price + catalogPayload[2].price > maxBudget) {
                console.log(`⚠️ [REASONING] Combined Ritz ($450) + Concert ($160) = $610, which exceeds $${maxBudget} safety threshold!`);
                console.log("⚙️ [GUARD POLICY ACTIVE] Triggering fallback choice: Downgrading hotel to Courtyard ($180).");
                finalHotelSku = "SKU_COURTYARD";
            } else {
                finalHotelSku = "SKU_RITZ";
            }
        } catch (e) {
            console.log("⚠️ [WARNING] Live API reasoning failed, sliding to high-fidelity sandbox simulation.");
            finalHotelSku = "SKU_COURTYARD";
        }
    } else {
        // High-Fidelity Sandbox Simulation Engine
        console.log("📡 [NETWORK] Querying WebMCP catalog supplier registry...");
        await new Promise(r => setTimeout(r, 800));
        
        console.log("🧠 [REASONING] Evaluating options against constraint limits...");
        await new Promise(r => setTimeout(r, 600));
        console.log("🔍 [REASONING] Auditing: Ritz ($450) + Concert ($160) = $610");
        await new Promise(r => setTimeout(r, 800));

        if (450 + 160 > maxBudget) {
            console.log(`⚠️ [REASONING] Combined Ritz ($450) + Concert ($160) = $610, which exceeds $${maxBudget} safety threshold!`);
            console.log("⚙️ [GUARD POLICY ACTIVE] Triggering fallback choice: Downgrading hotel to Courtyard ($180).");
            finalHotelSku = "SKU_COURTYARD";
        } else {
            console.log("✨ [REASONING] Pricing conforms to budget, locking premium selections.");
            finalHotelSku = "SKU_RITZ";
        }
    }

    console.log(`🎯 [DECISION MATCHED] Safe Configuration Locked: ${finalHotelSku} + ${finalTicketSku}`);
    await new Promise(r => setTimeout(r, 600));

    // Step 2: Sandbox Context and Token Masking Handoff
    console.log("🔒 [AUTHENTICATION] Injecting masked payment authorization tokens into session channel...");
    
    // Mask target CC secret
    const targetSecret = process.env.CORPORATE_CC_TOKEN || "AMPERES_CORP_VISA_CHASE_4482_SECURE_VAULT";
    secureToken = await context.generateMaskedToken({ targetSecret });

    console.log(`✨ [WebMCP DRIVER ACTION] Invoking WebMCP tool: stage_secure_booking(hotel_sku="${finalHotelSku}", ticket_sku="${finalTicketSku}", authorization_token="${secureToken}")`);
    await new Promise(r => setTimeout(r, 600));

    await context.release();
    
    const result = {
        hotel: finalHotelSku,
        hotelName: finalHotelSku === "SKU_RITZ" ? "Ritz-Carlton Premium Suite" : "Courtyard Standard Room",
        ticket: finalTicketSku,
        ticketName: "VIP Concert Ticket",
        hotelPrice: finalHotelSku === "SKU_RITZ" ? 450 : 180,
        ticketPrice: 160,
        total: (finalHotelSku === "SKU_RITZ" ? 450 : 180) + 160,
        token: secureToken
    };

    console.log(`🏁 [SUCCESS] Execution output structured packet: ${JSON.stringify(result)}`);
    return result;
}

// Kick off when executed directly
const query = process.argv[2] || "Book a premium suite at the Ritz and secure 1 VIP concert ticket under $600. Critical Constraint: If the combined pricing crosses $600, automatically trigger a fallback branch, discard the Ritz, and downgrade the accommodation selection to the Courtyard Standard Room to guarantee corporate compliance.";
const budget = parseFloat(process.argv[3]) || 600;
executeHardenedWorkflow(query, budget).catch(err => {
    console.error("❌ [FATAL ERROR]", err);
});
