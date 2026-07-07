# GovDigest

**Turn any DAO's messy governance feed into clean, agent-ready JSON — in one call.**

GovDigest is a small, production-shaped data service. Give it a DAO (`uniswap`, `aave`,
or a raw Snapshot space id like `ens.eth`) and it returns that DAO's governance
proposals as structured JSON: title, status, a neutral summary, voting deadline,
vote breakdown, and quorum status. It ships as a **CLI**, a tiny **HTTP server**,
and an **MCP tool** an AI agent can call directly.

Built to demonstrate a reusable pattern: *wrap a noisy public data source in a
clean, typed, machine-consumable contract.*

## Demo

```bash
$ node src/cli.js uniswap all 3
```
```json
{
  "protocol": "uniswapgovernance.eth",
  "count": 3,
  "source": "snapshot",
  "proposals": [
    {
      "title": "[Temp Check] Protocol Fee Expansion: Three More Chains",
      "status": "closed",
      "summary": "This proposal continues the protocol fee rollout, following proposals 92, 93, and 94...",
      "voting_ends_at": "2026-05-21T17:30:00.000Z",
      "choices_breakdown": [{ "choice": "For", "pct": 100 }, { "choice": "Against", "pct": 0 }],
      "quorum_met": true,
      "url": "https://snapshot.org/#/uniswapgovernance.eth/proposal/0x349..."
    }
  ]
}
```
Full sample: [examples/sample-output.json](examples/sample-output.json).
Built-in aliases: `uniswap, aave, ens, arbitrum, lido, balancer, gitcoin, optimism` (or pass a raw Snapshot space id).

## Output contract

```jsonc
{
  "protocol": "ens.eth",
  "fetched_at": "2026-07-07T06:00:00.000Z",  // freshness
  "count": 2,
  "confidence": "high",
  "source": "snapshot",
  "proposals": [
    {
      "id": "0x…",
      "title": "…",
      "status": "active",
      "summary": "neutral, markdown-stripped extractive summary",
      "voting_ends_at": "2026-07-09T00:00:00.000Z",
      "scores_total": 1025000.5,
      "choices_breakdown": [ { "choice": "For", "pct": 80 }, { "choice": "Against", "pct": 17.1 } ],
      "for_pct": 80,
      "against_pct": 17.1,
      "quorum_met": true,
      "url": "https://snapshot.org/#/ens.eth/proposal/0x…"
    }
  ]
}
```
Expected failures return a **fixed error shape** (never a thrown stack trace):
`{ "error": "missing_protocol" | "upstream_error" | "query_error", "message": "…", "cause": "ETIMEDOUT?", "protocol": "…" }`.

## Why it's built this way

- **Typed, stable output** a downstream program/agent can rely on, with `fetched_at` / `source` / `confidence` so callers can judge freshness and trust.
- **Fixed error contract** surfacing the underlying network cause (`ETIMEDOUT`, `ERR_TLS_CERT_ALTNAME_INVALID`, …) for painless debugging.
- **Neutral extractive summaries** — headings/markdown/links stripped; deterministic, no hallucination.
- **Proxy-aware** — set `HTTPS_PROXY` and every request routes through it (works behind restrictive networks).
- **Zero-dependency core** — fetch + transform use only the Node standard library; only the MCP layer needs a package.
- **Tested** — the transform is a pure function with an offline test (`node test/demo.js`), verifiable without touching the network.

## Three ways to run it

| Interface | Command | Use |
|---|---|---|
| CLI | `node src/cli.js <dao> [status] [limit]` | quick lookups, scripting |
| HTTP | `node src/server.js` → `GET /govdigest?protocol=ens` | call from any language/app |
| MCP tool | `node src/mcp-server.js` | let an AI agent call it directly |

```bash
npm install
node src/cli.js aave active 5

# Behind a firewall / VPN:
#   HTTPS_PROXY=http://127.0.0.1:7890 node src/cli.js uniswap all 3
```

## Use it as an AI agent tool (MCP)

`src/mcp-server.js` exposes one tool — `govdigest(protocol, status?, limit?)` — over the
Model Context Protocol, so an MCP client (Claude Code, Cursor, …) can call it as a
native tool:

```bash
claude mcp add govdigest -- node /absolute/path/to/src/mcp-server.js
```

## Project layout

| File | Role |
|---|---|
| `src/govdigest.js` | core: Snapshot GraphQL fetch + pure transform + error/proxy handling |
| `src/cli.js` | command-line interface |
| `src/server.js` | zero-dependency HTTP wrapper |
| `src/mcp-server.js` | MCP tool wrapper for AI agents |
| `test/demo.js` | offline unit-check of the transform |

## Tech

Node.js (global `fetch` / undici), Snapshot GraphQL API, Model Context Protocol SDK.
No API key required to run the core service.

## Monetize — two paths, run them in parallel

1. **okx.ai (Agent-to-MCP, pay-per-call).** Host `src/server.js`, gate it with the
   x402 pay-per-call layer in `src/x402.js` (scaffolded + tested — `PAYMENT_MODE=test`
   demos the full 402 → pay → replay loop locally), then list the hosted URL on
   [okx.ai](https://www.okx.com/en-us/learn/okx-ai). The stdio MCP server can't charge
   (the buyer runs it themselves) — charging only works on the HTTP service you host.
   Full checklist + the one credential you still need:
   **[docs/okx-ai-integration.md](docs/okx-ai-integration.md)**.
2. **Freelance.** Sell the *skill* GovDigest proves — custom MCP tools + data-to-JSON —
   with GovDigest as the portfolio piece. Copy-paste gig + pricing:
   [freelance/fiverr-gig.md](freelance/fiverr-gig.md) · 国内接单:
   [freelance/proginn-positioning.md](freelance/proginn-positioning.md) · 收款/结汇:
   [freelance/payment-settlement.md](freelance/payment-settlement.md).

---

*Built by **CLRedfield** — available for freelance work: custom MCP tools,
data-scraping-to-JSON services, and API integrations.
Contact: **https://github.com/CLRedfield**.
Service details & packages: [freelance/fiverr-gig.md](freelance/fiverr-gig.md).*
