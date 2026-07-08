// server.js — a tiny zero-dependency HTTP wrapper so you can call the service
// from a browser or curl. Handy for local testing before wiring up MCP/OKX.
//   node src/server.js
//   curl "http://localhost:8787/govdigest?protocol=ens&status=active&limit=3"

const http = require('http');
const { govDigest } = require('./govdigest');
const { requirePayment, paymentMode } = require('./x402');

const PORT = process.env.PORT || 8787;

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);

  // Behind Railway (or any proxy), reconstruct the PUBLIC url so the x402
  // challenge's `resource` matches what the caller actually hit — a payer signs
  // a payment bound to this resource, so it must be the public https URL, not an
  // internal localhost:PORT.
  const proto = String(req.headers['x-forwarded-proto'] || 'http').split(',')[0].trim();
  const host = req.headers['x-forwarded-host'] || req.headers.host || `localhost:${PORT}`;
  const publicUrl = `${proto}://${host}${req.url}`;

  if (url.pathname === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ ok: true }));
  }

  if (url.pathname === '/govdigest') {
    // Pay-per-call gate (x402). No-op when PAYMENT_MODE=off. This is the ONLY
    // place GovDigest can actually charge — the hosted HTTP response. See x402.js.
    const gate = await requirePayment(req, publicUrl);
    if (!gate.paid) {
      const { status, headers, body } = gate.challenge;
      res.writeHead(status, headers);
      return res.end(JSON.stringify(body, null, 2));
    }

    const out = await govDigest({
      protocol: url.searchParams.get('protocol'),
      status: url.searchParams.get('status') || 'active',
      limit: url.searchParams.get('limit') || '5',
    });
    res.writeHead(out.error ? 400 : 200, { 'Content-Type': 'application/json; charset=utf-8' });
    return res.end(JSON.stringify(out, null, 2));
  }

  res.writeHead(404, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ error: 'not_found', message: 'Try /govdigest?protocol=ens' }));
});

server.listen(PORT, () => {
  console.log(`GovDigest HTTP server running on http://localhost:${PORT}`);
  console.log(`Payment mode: ${paymentMode()}  (set PAYMENT_MODE=test to require x402 payment)`);
  console.log(`Try:  http://localhost:${PORT}/govdigest?protocol=ens&status=active&limit=3`);
});
