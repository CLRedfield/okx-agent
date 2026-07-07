// govdigest.js — core logic for the GovDigest service.
//
// Given a DAO/protocol identifier, fetch its current governance proposals from
// the free public Snapshot GraphQL API and return them in the GovDigest
// structured schema. Zero dependencies (uses Node 18+ global fetch).

const SNAPSHOT_ENDPOINT = 'https://hub.snapshot.org/graphql';

// --- Optional proxy support -------------------------------------------------
// If the public API is unreachable from your network (e.g. behind the GFW and
// you get UND_ERR_CONNECT_TIMEOUT), set HTTPS_PROXY to your local VPN/proxy and
// requests will route through it. Node's global fetch does NOT read HTTPS_PROXY
// on its own, so we wire it up here.
//   PowerShell:  $env:HTTPS_PROXY="http://127.0.0.1:7890"; node src/cli.js uniswap active 3
// Common local proxy ports: Clash 7890, V2RayN 10809, Shadowsocks 1080.
const PROXY_URL =
  process.env.HTTPS_PROXY || process.env.https_proxy ||
  process.env.HTTP_PROXY || process.env.http_proxy;
if (PROXY_URL) {
  try {
    const { ProxyAgent, setGlobalDispatcher } = require('undici');
    setGlobalDispatcher(new ProxyAgent(PROXY_URL));
    console.error(`[govdigest] routing requests through proxy: ${PROXY_URL}`);
  } catch (e) {
    console.error('[govdigest] HTTPS_PROXY is set but "undici" is not installed. Run:  npm install undici');
  }
}
// ---------------------------------------------------------------------------

// Convenience aliases for popular DAOs. You can also pass a raw Snapshot space
// id (e.g. "ens.eth") directly and it will be used as-is.
const ALIASES = {
  uniswap: 'uniswapgovernance.eth',
  aave: 'aave.eth',
  ens: 'ens.eth',
  arbitrum: 'arbitrumfoundation.eth',
  lido: 'lido-snapshot.eth',
  balancer: 'balancer.eth',
  gitcoin: 'gitcoindao.eth',
  optimism: 'opcollective.eth',
};

const VALID_STATUS = new Set(['active', 'closed', 'pending', 'all']);

function resolveSpace(protocol) {
  const key = String(protocol || '').trim().toLowerCase();
  return ALIASES[key] || key;
}

// Section labels that add no information when they lead a summary.
const LEADING_LABEL =
  /^\s*(summary|background(?:\s+and\s+motivation)?|abstract|motivation|overview|rationale|tl;?dr|introduction)\s*[:.\-–—]?\s+/i;

// Turn a markdown proposal body into a clean, neutral extractive summary: drop
// headings/code/images, unwrap links, strip list & emphasis markers, then take
// the first `maxWords` words. (v2 idea: swap for an LLM abstractive summary.)
function extractiveSummary(body, maxWords = 60) {
  if (!body) return '';
  let text = String(body)
    .replace(/```[\s\S]*?```/g, ' ')           // fenced code blocks
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')      // images
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1');   // links -> link text

  // Line-level cleanup: drop heading lines (e.g. "## Summary") and horizontal
  // rules so they never leak into the text; strip leading list/quote markers.
  text = text
    .split('\n')
    .filter((l) => !/^\s{0,3}#{1,6}\s+/.test(l) && !/^\s*([-*_])\1{2,}\s*$/.test(l))
    .map((l) => l.replace(/^\s*(?:[>\-*+]|\d+\.)\s+/, ''))
    .join(' ');

  text = text.replace(/[#>*_`~|]+/g, ' ').replace(/\s+/g, ' ').trim();
  text = text.replace(LEADING_LABEL, ''); // also strip an inline leading label

  if (!text) return '';
  const words = text.split(' ');
  const summary = words.slice(0, maxWords).join(' ');
  return words.length > maxWords ? summary + '…' : summary;
}

function pct(n, total) {
  if (!total || total <= 0) return 0;
  return Math.round((n / total) * 1000) / 10; // one decimal place
}

function toISO(unixSeconds) {
  if (!unixSeconds) return null;
  return new Date(unixSeconds * 1000).toISOString();
}

// Pure transform: one raw Snapshot proposal -> one GovDigest proposal.
// Kept side-effect-free so it can be unit-tested without any network call.
function formatProposal(space, p) {
  const breakdown = (p.choices || []).map((choice, i) => ({
    choice,
    pct: pct((p.scores || [])[i] || 0, p.scores_total),
  }));
  const find = (re) => breakdown.find((b) => re.test(b.choice));
  const forB = find(/^\s*(for|yes|approve|in favou?r|支持)/i);
  const againstB = find(/^\s*(against|no|reject|反对)/i);

  return {
    id: p.id,
    title: p.title,
    status: p.state,
    summary: extractiveSummary(p.body),
    voting_ends_at: toISO(p.end),
    scores_total: Math.round((p.scores_total || 0) * 100) / 100,
    choices_breakdown: breakdown,
    for_pct: forB ? forB.pct : null,
    against_pct: againstB ? againstB.pct : null,
    quorum_met: p.quorum ? p.scores_total >= p.quorum : null,
    url: `https://snapshot.org/#/${space}/proposal/${p.id}`,
  };
}

function mapProposals(space, raw) {
  return (raw || []).map((p) => formatProposal(space, p));
}

async function fetchProposals({ space, status, first }) {
  // status is whitelisted by the caller, so inlining it here is safe.
  const stateFilter = status !== 'all' ? `, state: "${status}"` : '';
  const query = `
    query Proposals($first: Int!, $space: String!) {
      proposals(
        first: $first,
        where: { space: $space${stateFilter} },
        orderBy: "created",
        orderDirection: desc
      ) {
        id
        title
        body
        state
        start
        end
        choices
        scores
        scores_total
        quorum
      }
    }`;

  const res = await fetch(SNAPSHOT_ENDPOINT, {
    method: 'POST',
    // 'Connection: close' lets the process exit promptly instead of waiting on
    // a pooled keep-alive socket (avoids a libuv exit assertion on Windows).
    headers: { 'Content-Type': 'application/json', Connection: 'close' },
    body: JSON.stringify({ query, variables: { first, space } }),
  });

  if (!res.ok) {
    const err = new Error(`Snapshot API returned HTTP ${res.status}`);
    err.code = 'upstream_error';
    throw err;
  }
  const json = await res.json();
  if (json.errors) {
    const err = new Error(json.errors.map((e) => e.message).join('; '));
    err.code = 'query_error';
    throw err;
  }
  return json.data.proposals || [];
}

/**
 * Main entry point. Returns the GovDigest structured result (or an error object
 * with a fixed shape — never throws for expected failures).
 */
async function govDigest({ protocol, status = 'active', limit = 5 } = {}) {
  const nowISO = new Date().toISOString();

  if (!protocol || !String(protocol).trim()) {
    return {
      error: 'missing_protocol',
      message: "Field 'protocol' is required (e.g. 'uniswap' or 'ens.eth').",
      protocol: protocol ?? null,
    };
  }

  const normStatus = VALID_STATUS.has(status) ? status : 'active';
  const first = Math.min(Math.max(parseInt(limit, 10) || 5, 1), 20);
  const space = resolveSpace(protocol);

  let raw;
  try {
    raw = await fetchProposals({ space, status: normStatus, first });
  } catch (e) {
    // Surface the underlying network cause (e.g. ENOTFOUND, ETIMEDOUT,
    // ERR_TLS_CERT_ALTNAME_INVALID) to make network issues debuggable.
    const cause = e.cause && (e.cause.code || e.cause.message);
    return { error: e.code || 'upstream_error', message: e.message, cause: cause || undefined, protocol: space };
  }

  if (raw.length === 0) {
    return {
      protocol: space,
      fetched_at: nowISO,
      count: 0,
      confidence: 'high',
      source: 'snapshot',
      proposals: [],
      note: `No ${normStatus} proposals found. Try status:"all" or verify the space id.`,
    };
  }

  const proposals = mapProposals(space, raw);

  return {
    protocol: space,
    fetched_at: nowISO,
    count: proposals.length,
    confidence: 'high',
    source: 'snapshot',
    proposals,
  };
}

module.exports = { govDigest, mapProposals, formatProposal, resolveSpace, extractiveSummary, ALIASES };
