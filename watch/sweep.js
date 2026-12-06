#!/usr/bin/env node
/* OpenRent Watch sweep: fetch every source, label every listing, write watch/listings.json.
 * - firstSeen survives across sweeps (that is how "new" is known).
 * - A source that fails keeps its last good listings, marked stale with the reason — never a
 *   silent empty. A source that never worked says so.
 * - The feed is validated with the same rules the tests use; an invalid feed is not written.
 * Usage: node watch/sweep.js [--out path]
 */
'use strict';
const fs = require('fs');
const path = require('path');
const C = require('./core.js');
const S = require('./sources.js');

function stripForReclassify(l) {
  const o = Object.assign({}, l);
  delete o.flags; delete o.label; delete o.crossLinks;
  return o;
}

// Pure merge step (tested): previous feed + this sweep's results → next feed.
function buildFeed(prev, results, now) {
  const nowIso = new Date(now).toISOString();
  const prevById = {};
  (prev && prev.listings || []).forEach(l => { prevById[l.id] = l; });
  const sources = {};
  let listings = [];
  Object.keys(C.SOURCES).forEach(key => {
    const r = results[key] || { error: 'not run' };
    const prevSrc = prev && prev.sources && prev.sources[key];
    if (r.listings) {
      sources[key] = { state: 'ok', scanned: r.scanned, matched: r.listings.length, checkedAt: nowIso, okAt: nowIso };
      listings = listings.concat(r.listings.map(l => Object.assign({}, l, { firstSeen: (prevById[l.id] && prevById[l.id].firstSeen) || nowIso })));
    } else {
      const kept = (prev && prev.listings || []).filter(l => l.source === key).map(stripForReclassify);
      const okAt = prevSrc && prevSrc.okAt;
      const state = kept.length ? 'stale' : (r.blocked ? 'blocked' : 'error');
      const note = r.blocked
        ? 'The source answers automated requests with a bot challenge (' + r.error + '). Check it directly.'
        : r.noParser ? 'Reachable, but OpenRent has no parser for it yet. Check it directly.'
        : 'Sweep failed: ' + r.error;
      sources[key] = { state, note: kept.length ? note + ' Showing ' + kept.length + ' listing(s) from the last good sweep (' + okAt + ').' : note, checkedAt: nowIso, okAt: okAt || null, matched: kept.length };
      listings = listings.concat(kept);
    }
  });
  listings = C.markCrossPosts(listings.map(C.classify));
  return {
    watch: { area: C.AREA, city: 'Calgary', criteria: 'Basement suites in Livingston (NW/NE Calgary), any price; filter on the page.', market: C.MARKET_BAND },
    sweptAt: nowIso,
    sources,
    listings
  };
}

async function main() {
  const outArg = process.argv.indexOf('--out');
  const out = outArg > -1 ? process.argv[outArg + 1] : path.join(__dirname, 'listings.json');
  let prev = null;
  try { prev = JSON.parse(fs.readFileSync(out, 'utf8')); } catch (e) { /* first sweep */ }
  const results = {};
  for (const key of Object.keys(C.SOURCES)) {
    try { results[key] = await S.SWEEPERS[key](); }
    catch (e) { results[key] = { error: e.message, blocked: !!e.blocked, noParser: !!e.noParser }; }
    const r = results[key];
    console.log(key.padEnd(11), r.listings ? 'ok  scanned=' + r.scanned + ' matched=' + r.listings.length : (r.blocked ? 'BLOCKED ' : 'FAIL ') + r.error);
  }
  const feed = buildFeed(prev, results, Date.now());
  const problems = C.feedProblems(feed);
  if (problems.length) { console.error('feed invalid, not written:\n  ' + problems.join('\n  ')); process.exit(1); }
  const okCount = Object.values(feed.sources).filter(s => s.state === 'ok').length;
  if (okCount === 0) { console.error('no source succeeded; keeping the previous feed untouched'); process.exit(2); }
  fs.writeFileSync(out, JSON.stringify(feed, null, 1) + '\n');
  console.log('wrote', out, feed.listings.length, 'listings;', feed.listings.map(l => l.label).reduce((a, k) => (a[k] = (a[k] || 0) + 1, a), {}));
}

if (require.main === module) main().catch(e => { console.error(e); process.exit(1); });
module.exports = { buildFeed };
