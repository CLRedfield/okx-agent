#!/usr/bin/env node
// CLI test harness — the "see it work" path.
//   node src/cli.js <protocol> [status] [limit]
//   node src/cli.js ens active 3

const { govDigest } = require('./govdigest');

const [, , protocol, status = 'active', limit = '5'] = process.argv;

if (!protocol) {
  console.error('Usage: node src/cli.js <protocol> [status=active|closed|pending|all] [limit=5]');
  console.error('Example: node src/cli.js ens active 3');
  process.exit(1);
}

govDigest({ protocol, status, limit })
  .then((out) => {
    console.log(JSON.stringify(out, null, 2));
    // Set exitCode (don't call process.exit) so Node drains handles cleanly.
    process.exitCode = out.error ? 1 : 0;
  })
  .catch((e) => {
    console.error(JSON.stringify({ error: 'unexpected', message: e.message }, null, 2));
    process.exitCode = 1;
  });
