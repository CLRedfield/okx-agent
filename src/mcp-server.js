// mcp-server.js — exposes `govdigest` as an MCP tool.
//
// This is the shape an OKX AI / MCP-compatible agent client (Claude Code,
// Cursor, Codex, OpenCode) actually calls. Requires the MCP SDK:
//   npm install
//
// ┌──────────────────────────────────────────────────────────────────────────┐
// │ WHERE'S THE PAYWALL?  Not here — and that's not a bug.                     │
// │ This is a STDIO MCP server: the buyer runs it on their OWN machine and     │
// │ hits Snapshot directly, so there is no response you control and no way to  │
// │ charge. x402 pay-per-call happens on the service you HOST — src/server.js  │
// │ (+ src/x402.js) — the only layer with a response you gate. List THAT       │
// │ hosted HTTP URL on okx.ai as the Agent-to-MCP service.                     │
// │ Use this stdio server for local/dev use and as a Fiverr portfolio demo.    │
// │ Details: docs/okx-ai-integration.md   ·   Portal: web3.okx.com/onchainos   │
// └──────────────────────────────────────────────────────────────────────────┘

const { Server } = require('@modelcontextprotocol/sdk/server/index.js');
const { StdioServerTransport } = require('@modelcontextprotocol/sdk/server/stdio.js');
const {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} = require('@modelcontextprotocol/sdk/types.js');
const { govDigest } = require('./govdigest');

const server = new Server(
  { name: 'govdigest', version: '0.1.0' },
  { capabilities: { tools: {} } }
);

const TOOL = {
  name: 'govdigest',
  description:
    "Given a DAO/protocol identifier, return its current governance proposals as " +
    "clean structured JSON (title, status, neutral extractive summary, voting " +
    "deadline, vote breakdown). Use before interacting with or researching a " +
    "protocol's governance. Does NOT give voting advice or price predictions.",
  inputSchema: {
    type: 'object',
    properties: {
      protocol: {
        type: 'string',
        description:
          "DAO id or alias, e.g. 'uniswap', 'aave', or a raw Snapshot space id like 'ens.eth'.",
      },
      status: {
        type: 'string',
        enum: ['active', 'closed', 'pending', 'all'],
        default: 'active',
      },
      limit: { type: 'integer', minimum: 1, maximum: 20, default: 5 },
    },
    required: ['protocol'],
  },
};

server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: [TOOL] }));

server.setRequestHandler(CallToolRequestSchema, async (req) => {
  if (req.params.name !== 'govdigest') {
    throw new Error(`Unknown tool: ${req.params.name}`);
  }
  const args = req.params.arguments || {};

  // NOTE: no charge here, on purpose — see the header box. Charging lives in the
  // hosted HTTP layer (src/server.js + src/x402.js), the only place with a
  // response you control. This stdio path always runs free.

  const result = await govDigest(args);
  return { content: [{ type: 'text', text: JSON.stringify(result) }] };
});

(async () => {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error('govdigest MCP server running on stdio');
})();
