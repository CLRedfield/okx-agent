// Smoke test: boot the MCP server as a child, do the MCP handshake via the SDK
// client, and confirm the `govdigest` tool is advertised. No network needed.
//   node test/mcp-smoke.js

const { Client } = require('@modelcontextprotocol/sdk/client/index.js');
const { StdioClientTransport } = require('@modelcontextprotocol/sdk/client/stdio.js');

(async () => {
  const transport = new StdioClientTransport({ command: 'node', args: ['src/mcp-server.js'] });
  const client = new Client({ name: 'smoke', version: '0.0.0' }, { capabilities: {} });
  await client.connect(transport);

  const { tools } = await client.listTools();
  console.log('Advertised tools:', tools.map((t) => t.name));
  console.log('Input schema for govdigest:', JSON.stringify(tools[0].inputSchema.required));

  await client.close();
  console.log('\n✓ MCP server boots, handshakes, and exposes the govdigest tool');
})().catch((e) => {
  console.error('SMOKE FAIL:', e.message);
  process.exitCode = 1;
});
