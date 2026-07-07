// Offline unit-check for the x402 pay-per-call layer. No network, no crypto.
//   node test/x402.js
// Env is set BEFORE require() because x402.js reads PAYMENT_MODE at load time.
process.env.PAYMENT_MODE = 'test';
process.env.GOVDIGEST_PRICE = '0.01';
process.env.PAYMENT_ASSET = '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913';
process.env.PAYMENT_ASSET_DECIMALS = '6';
process.env.OKX_PAY_TO = '0xTestWallet';

const assert = require('assert');
const { toAtomic, buildChallenge, requirePayment, paymentMode } = require('../src/x402');

// --- atomic-amount conversion (no float drift) ------------------------------
assert.strictEqual(toAtomic('0.01', 6), '10000', '0.01 @6 -> 10000');
assert.strictEqual(toAtomic('0.05', 6), '50000', '0.05 @6 -> 50000');
assert.strictEqual(toAtomic('1', 6), '1000000', '1 @6 -> 1000000');
assert.strictEqual(toAtomic('2.5', 6), '2500000', '2.5 @6 -> 2500000');
assert.strictEqual(toAtomic('0.000001', 6), '1', 'smallest unit @6 -> 1');
assert.strictEqual(toAtomic('0', 6), '0', '0 -> 0');

// --- 402 challenge shape (x402 v2) ------------------------------------------
const ch = buildChallenge('http://localhost/govdigest?protocol=ens');
assert.strictEqual(ch.status, 402, 'challenge is HTTP 402');
assert.ok(ch.headers['PAYMENT-REQUIRED'], 'has PAYMENT-REQUIRED header');
const decoded = JSON.parse(Buffer.from(ch.headers['PAYMENT-REQUIRED'], 'base64').toString());
assert.strictEqual(decoded.x402Version, 2, 'x402 v2');
assert.strictEqual(decoded.accepts[0].scheme, 'exact', 'scheme = exact');
assert.strictEqual(decoded.accepts[0].price, '10000', 'price in atomic units');
assert.strictEqual(decoded.accepts[0].payTo, '0xTestWallet', 'payTo = configured wallet');

// --- the gate: unpaid → 402, paid → through, bad → 402 ----------------------
(async () => {
  assert.strictEqual(paymentMode(), 'test', 'mode is test');

  const unpaid = await requirePayment({ headers: {} }, 'http://x');
  assert.strictEqual(unpaid.paid, false, 'no header → not paid');
  assert.strictEqual(unpaid.challenge.status, 402, 'no header → 402');

  const paid = await requirePayment({ headers: { 'x-payment': 'test' } }, 'http://x');
  assert.strictEqual(paid.paid, true, 'x-payment: test → paid (test mode)');

  const bad = await requirePayment({ headers: { 'x-payment': 'nope' } }, 'http://x');
  assert.strictEqual(bad.paid, false, 'bad payment → not paid');

  console.log('✓ x402: atomic math, 402 challenge shape, and pay gate all pass');
})().catch((e) => {
  console.error('X402 TEST FAIL:', e.message);
  process.exitCode = 1;
});
