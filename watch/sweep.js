#!/usr/bin/env node
/* OpenRent Watch sweep: fetch every source, label every listing, write watch/listings.json.
 * - firstSeen survives across sweeps (that is how "new" is known).
 * - A source that fails keeps its last good listings, marked stale with the reason — never a
 *   silent empty. A source that never worked says so.
 * - A stale source's listings are dropped once its last good sweep is older than 72 h, saying so.
 * - OpenRent's own check runs on every sweep: photo fingerprints (watch/photos.js) + price
 *   outliers across all sources (core.applyChecks). feed.checks reports how much of it ran.
 * - Alerts: a NEW listing within the founder's line goes to watch/alerts.json (the outbox), once.
 * - The feed is validated with the same rules the tests use; an invalid feed is not written.
 * Usage: node watch/sweep.js [--out path] [--alerts path]
 */
'use strict';
const fs = require('fs');
const path = require('path');
const C = require('./core.js');
const S = require('./sources.js');
const P = require('./photos.js');

function stripForReclassify(l) {
  const o = Object.assign({}, l);
  delete o.flags; delete o.label; delete o.crossLinks; delete o.check;
  return o;
}

// Pure merge step (tested): previous feed + this sweep's results → next feed.
function buildFeed(prev, results, now, checks) {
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
      let kept = (prev && prev.listings || []).filter(l => l.source === key).map(stripForReclassify);
      const okAt = prevSrc && prevSrc.okAt;
      let expired = 0;
      if (kept.length && (!okAt || now - Date.parse(okAt) > C.STALE_MAX_MS)) { expired = kept.length; kept = []; }
      const state = kept.length ? 'stale' : (r.blocked ? 'blocked' : 'error');
      const note = r.blocked
        ? 'The source answers automated requests with a bot challenge (' + r.error + '). Check it directly.'
        : r.noParser ? 'Reachable, but OpenRent has no parser for it yet. Check it directly.'
        : 'Sweep failed: ' + r.error;
      const expiredNote = expired ? ' Its last good sweep (' + okAt + ') is older than 72 h, so its ' + expired + ' listing(s) were dropped.' : '';
      sources[key] = { state, note: kept.length ? note + ' Showing ' + kept.length + ' listing(s) from the last good sweep (' + okAt + ').' : note + expiredNote, checkedAt: nowIso, okAt: okAt || null, matched: kept.length };
      listings = listings.concat(kept);
    }
  });
  listings = C.applyChecks(C.markCrossPosts(listings.map(C.classify)), now);
  const hashedListings = listings.filter(l => l.check.hashed > 0).length;
  return {
    watch: { area: C.AREA, city: 'Calgary', criteria: 'Basement suites in Livingston (NW/NE Calgary), any price; filter on the page.', market: C.MARKET_BAND },
    sweptAt: nowIso,
    sources,
    checks: Object.assign({ listings: listings.length, hashedListings, passed: listings.filter(l => l.label === 'checked').length }, checks || {}),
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
  const fresh = [].concat(...Object.values(results).map(r => r.listings || []));
  const photoSummary = await P.hashAll(fresh, prev);
  // Stale (kept) listings carry their last hashes through buildFeed; only fresh ones are hashed.
  console.log('photos     ', JSON.stringify(photoSummary));
  const now = Date.now();
  const feed = buildFeed(prev, results, now, photoSummary);
  const problems = C.feedProblems(feed);
  if (problems.length) { console.error('feed invalid, not written:\n  ' + problems.join('\n  ')); process.exit(1); }
  const okCount = Object.values(feed.sources).filter(s => s.state === 'ok').length;
  if (okCount === 0) { console.error('no source succeeded; keeping the previous feed untouched'); process.exit(2); }
  fs.writeFileSync(out, JSON.stringify(feed, null, 1) + '\n');
  const alertsArg = process.argv.indexOf('--alerts');
  const alertsPath = alertsArg > -1 ? process.argv[alertsArg + 1] : path.join(path.dirname(out), 'alerts.json');
  const added = writeAlerts(alertsPath, prev, feed, now);
  console.log('alerts     ', added.length ? added.map(a => a.text).join('\n            ') : 'none (silence)');
  console.log('wrote', out, feed.listings.length, 'listings;', feed.listings.map(l => l.label).reduce((a, k) => (a[k] = (a[k] || 0) + 1, a), {}));
}

// Outbox of alerts (founding brief: alert only when something good appears). Each listing alerts
// at most once. Delivery is not wired yet: `delivered` stays null until a shared Dawn alert path
// exists (see README) — the outbox is the honest record of what WOULD have alerted.
function writeAlerts(file, prev, feed, now) {
  let box = { note: 'OpenRent alert outbox. delivered=null means no delivery path is wired yet.', alerts: [] };
  try { box = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { /* first run */ }
  const added = C.newAlerts(prev, feed, box.alerts.map(a => a.id)).map(l => ({
    id: l.id, at: new Date(now).toISOString(), price: l.price, label: l.label, url: l.url, text: C.alertText(l), delivered: null
  }));
  if (added.length || !fs.existsSync(file)) {
    box.alerts = box.alerts.concat(added);
    fs.writeFileSync(file, JSON.stringify(box, null, 1) + '\n');
  }
  return added;
}

if (require.main === module) main().catch(e => { console.error(e); process.exit(1); });
module.exports = { buildFeed, writeAlerts };
