// x402.js — minimal, zero-dependency helper that turns GovDigest into a
// pay-per-call service on OKX AI (okx.ai) using the x402 payment scheme.
//
// ── WHERE CHARGING ACTUALLY HAPPENS ────────────────────────────────────────
// x402 is an HTTP-native protocol. The money chokepoint is the HTTP response:
//   1. caller hits your endpoint with no payment      → you return HTTP 402 +
//      a PAYMENT-REQUIRED challenge (price, token, pay-to address, network)
//   2. caller's agent pays and replays the request     → with a payment header
//   3. you verify the payment, THEN return the data
// Because the chokepoint is your HTTP response, you can only charge on a
// service YOU host — i.e. src/server.js. You can NOT charge on the stdio MCP
// server (src/mcp-server.js): the buyer runs that on their own machine and hits
// Snapshot directly, so there is no response you control and no way to gate it.
// => List your HOSTED server.js URL on okx.ai as the Agent-to-MCP service.
//
// ── STATUS (be honest about what's real) ───────────────────────────────────
//   ✓ Builds the 402 PAYMENT-REQUIRED challenge in the x402 v2 shape
//     (accepts[] with scheme / network / price / token / payTo).
//   ✓ PAYMENT_MODE=test exercises the whole 402 → pay → replay loop locally
//     with NO real crypto, so you can demo the flow end-to-end today.
//   ⚠ PAYMENT_MODE=live verification calls YOUR OKX facilitator verify endpoint
//     (OKX_FACILITATOR_VERIFY_URL, from the dev portal). Until that env var is
//     set, live mode REFUSES the request instead of serving data for free — it
//     never silently gives the result away unpaid.
//
// Credentials + facilitator URL: https://web3.okx.com/onchainos  (dev portal)
// ───────────────────────────────────────────────────────────────────────────

// PAYMENT_MODE: 'off' (default — free, unchanged behavior) | 'test' | 'live'.
const MODE = (process.env.PAYMENT_MODE || 'off').trim().toLowerCase();

// Human-readable price (e.g. "0.01") in whole stablecoin units.
const PRICE = process.env.GOVDIGEST_PRICE || '0.01';
// USDT/USDG use 6 decimals on most chains; override if your asset differs.
const ASSET_DECIMALS = parseInt(process.env.PAYMENT_ASSET_DECIMALS || '6', 10);
// ERC-20 contract address of the token you want to be paid in (USDT / USDG).
const ASSET = process.env.PAYMENT_ASSET || '';
// EIP-712 domain name of that asset (used by the `exact` + EIP-3009 scheme).
const ASSET_NAME = process.env.PAYMENT_ASSET_NAME || 'USD Coin';
// CAIP-2 network id, e.g. "eip155:8453" (Base) or "eip155:1" (Ethereum).
const NETWORK = process.env.PAYMENT_NETWORK || 'eip155:8453';
// Your receiving address — the Agentic Wallet address earnings settle to.
const PAY_TO = process.env.OKX_PAY_TO || '';
// Inbound header the caller replays the signed payment in (x402 v1 default).
const PAYMENT_HEADER = (process.env.PAYMENT_HEADER || 'x-payment').toLowerCase();
// Live verification endpoint (get it from the OKX dev portal / facilitator).
const FACILITATOR_VERIFY_URL = process.env.OKX_FACILITATOR_VERIFY_URL || '';

// Convert "0.05" @ 6 decimals -> "50000" as a string, with no float drift.
function toAtomic(human, decimals) {
  const [int = '0', fracRaw = ''] = String(human).trim().split('.');
  const frac = (fracRaw + '0'.repeat(decimals)).slice(0, decimals);
  return (int + frac).replace(/^0+(?=\d)/, '') || '0';
}

function b64(obj) {
  return Buffer.from(JSON.stringify(obj)).toString('base64');
}

// Build the x402 v2 "payment required" challenge for one request.
function buildChallenge(resource) {
  const payload = {
    x402Version: 2,
    resource,
    description: 'GovDigest — DAO governance proposals as structured JSON.',
    accepts: [
      {
        scheme: 'exact',
        network: NETWORK,
        price: toAtomic(PRICE, ASSET_DECIMALS), // atomic units
        token: ASSET,
        payTo: PAY_TO,
        extra: { name: ASSET_NAME, version: '2', assetTransferMethod: 'eip3009' },
      },
    ],
  };
  return {
    status: 402,
    headers: {
      'PAYMENT-REQUIRED': b64(payload),
      'Content-Type': 'application/json; charset=utf-8',
    },
    // Human-readable body so a curl/browser test shows what's happening.
    body: {
      error: 'payment_required',
      message: `This endpoint costs ${PRICE} (${ASSET_NAME}). Pay via x402 and replay with the '${PAYMENT_HEADER}' header.`,
      accepts: payload.accepts,
    },
  };
}

// Verify a replayed payment. Returns { ok, reason? }.
async function verifyPayment(paymentValue, resource) {
  if (MODE === 'test') {
    // Local demo: any header value starting with "test" counts as paid, so you
    // can drive the full 402 → pay → replay loop without real crypto.
    const ok = /^test\b/i.test(String(paymentValue || ''));
    return ok ? { ok: true } : { ok: false, reason: 'test_mode_expects_x-payment:_test' };
  }

  if (MODE === 'live') {
    if (!FACILITATOR_VERIFY_URL) {
      // Fail CLOSED — never serve data unpaid just because config is missing.
      return { ok: false, reason: 'live_verify_not_configured', hint: 'Set OKX_FACILITATOR_VERIFY_URL from the OKX dev portal.' };
    }
    try {
      // TODO(OKX): confirm the exact facilitator verify contract (path, auth,
      // response field) in the dev portal. This posts the replayed payment +
      // our accepts terms and treats isValid/valid/ok:true as success. If the
      // facilitator requires OKX HMAC auth (OK-ACCESS-SIGN…), add it here.
      const res = await fetch(FACILITATOR_VERIFY_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(process.env.OKX_API_KEY ? { 'OK-ACCESS-KEY': process.env.OKX_API_KEY } : {}),
        },
        body: JSON.stringify({
          payment: paymentValue,
          requirements: buildChallenge(resource).body.accepts,
        }),
      });
      const j = await res.json().catch(() => ({}));
      const ok = Boolean(j.isValid ?? j.valid ?? j.ok);
      return ok ? { ok: true, raw: j } : { ok: false, reason: 'facilitator_rejected', raw: j };
    } catch (e) {
      return { ok: false, reason: 'facilitator_unreachable', cause: e.message };
    }
  }

  // MODE === 'off' shouldn't reach here (callers skip the gate), but fail safe.
  return { ok: true };
}

// Gate a request. Returns { paid: true } to proceed, or { paid: false,
// challenge } to send a 402. When PAYMENT_MODE=off, charging is disabled.
async function requirePayment(req, resource) {
  if (MODE === 'off') return { paid: true };

  const paymentValue = req.headers[PAYMENT_HEADER];
  if (!paymentValue) return { paid: false, challenge: buildChallenge(resource) };

  const v = await verifyPayment(paymentValue, resource);
  if (v.ok) return { paid: true };

  // Payment present but invalid → 402 again, with the reason attached.
  const challenge = buildChallenge(resource);
  challenge.body.reason = v.reason;
  if (v.hint) challenge.body.hint = v.hint;
  return { paid: false, challenge };
}

function paymentMode() {
  return MODE;
}

module.exports = { requirePayment, buildChallenge, verifyPayment, toAtomic, paymentMode };
