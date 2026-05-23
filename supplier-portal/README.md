# BazaarMCP Supplier Portal

Public-facing supplier portal that publishes a WebMCP tool manifest at `/.well-known/webmcp.json`.

This is the **third-party endpoint** that the BazaarMCP procurement agent discovers at runtime. The agent reads this manifest, parses the tool contracts, and binds them to Gemini's function-calling surface — no DOM scraping required.

## Live URL

After GitHub Pages is enabled:

- **Portal:** https://vnmoorthy.github.io/bazaarmcp-supplier-portal/
- **Manifest:** https://vnmoorthy.github.io/bazaarmcp-supplier-portal/.well-known/webmcp.json

Verify the manifest:

```bash
curl -s https://vnmoorthy.github.io/bazaarmcp-supplier-portal/.well-known/webmcp.json | jq .
```

## Layout

```
supplier-portal/
├── .nojekyll                       # disables Jekyll so dotfile paths are served
├── .well-known/
│   └── webmcp.json                 # the tool manifest (source of truth)
├── index.html                      # human-readable portal page
└── README.md
```

## How the agent uses it

```javascript
// runtime.js (BazaarMCP)
const MANIFEST_URL = process.env.WEBMCP_MANIFEST_URL
    || "http://localhost:8000/.well-known/webmcp.json";

const res = await fetch(MANIFEST_URL);
const manifest = await res.json();
const tools = manifest.tools.map(t => ({ ...t }));   // bound to Gemini
```

Set `WEBMCP_MANIFEST_URL` to this repo's Pages URL to point the agent at the live public endpoint.
