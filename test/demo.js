// Offline demo/unit-check of the transform. Uses a realistic Snapshot-shaped
// fixture (no network), so it proves the per-proposal formatting logic:
// markdown-stripped summary, unix->ISO deadline, vote %/for/against detection,
// and quorum_met (true and false cases).
//   node test/demo.js

const assert = require('assert');
const { mapProposals } = require('../src/govdigest');

const FIXTURE = [
  {
    id: '0xabc123',
    title: 'EP 6.9: Fund the Public Goods Working Group Q3 budget',
    body: '## Summary\nThis proposal allocates **500,000 USDC** to the Public Goods WG for Q3.\n\n### Motivation\nContinued funding keeps grants flowing. See [the forum](https://discuss.example.org/t/123) for details.',
    state: 'active',
    start: 1751800000,
    end: 1752000000,
    choices: ['For', 'Against', 'Abstain'],
    scores: [820000.5, 175000.0, 30000.0],
    scores_total: 1025000.5,
    quorum: 1000000,
  },
  {
    id: '0xdef456',
    title: 'Enable cross-chain treasury diversification',
    body: 'We propose diversifying 10% of the treasury into stablecoins across two chains.',
    state: 'closed',
    start: 1750000000,
    end: 1750600000,
    choices: ['Yes', 'No'],
    scores: [400000, 600000],
    scores_total: 1000000,
    quorum: 1200000,
  },
  {
    id: '0xghi789',
    title: 'Inline-label summary should be stripped',
    body: 'Summary: Increase the grant cap to 250k for the next quarter and simplify payouts.',
    state: 'closed',
    start: 1750000000,
    end: 1750600000,
    choices: ['For', 'Against'],
    scores: [90, 10],
    scores_total: 100,
    quorum: 50,
  },
];

const out = {
  protocol: 'ens.eth',
  fetched_at: '2026-07-07T06:00:00.000Z', // fixed value for a stable demo
  count: FIXTURE.length,
  confidence: 'high',
  source: 'snapshot (fixture)',
  proposals: mapProposals('ens.eth', FIXTURE),
};

console.log(JSON.stringify(out, null, 2));

// --- assertions: fail loudly if the transform ever regresses ---
const [a, b] = out.proposals;
assert.strictEqual(a.for_pct, 80, 'For% should be 80');           // 820000.5 / 1025000.5
assert.strictEqual(a.against_pct, 17.1, 'Against% should be 17.1');
assert.strictEqual(a.quorum_met, true, 'quorum met (1.025M >= 1M)');
assert.strictEqual(a.voting_ends_at, '2025-07-08T18:40:00.000Z', 'end -> ISO');
assert.ok(!/[#*\[\]]/.test(a.summary), 'summary should be markdown-stripped');
assert.strictEqual(b.quorum_met, false, 'quorum NOT met (1M < 1.2M)');
assert.strictEqual(b.for_pct, 40, 'Yes% should map to for_pct 40');

// summary cleanup: leading "## Summary" heading and inline "Summary:" label
// must be stripped, not leaked into the text.
assert.ok(a.summary.startsWith('This proposal allocates'), '"## Summary" heading should not leak');
assert.ok(!/^\s*summary/i.test(a.summary), 'summary must not start with a "Summary" label');
const c = out.proposals[2];
assert.ok(c.summary.startsWith('Increase the grant cap'), 'inline "Summary:" label should be stripped');

console.log('\n✓ all transform assertions passed');
