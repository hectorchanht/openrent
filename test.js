#!/usr/bin/env node
// OpenRent seam tests: `node test.js`. CI runs it on every push; the sweep workflow runs it
// before committing a new feed. Each check fails loudly if its seam breaks.
'use strict';
const fs = require('fs');
const path = require('path');
const C = require('./watch/core.js');
const S = require('./watch/sources.js');
const { buildFeed } = require('./watch/sweep.js');

let failed = 0, passed = 0;
function ok(cond, name) { if (cond) passed++; else { failed++; console.error('FAIL ' + name); } }
const fx = f => fs.readFileSync(path.join(__dirname, 'test/fixtures', f), 'utf8');

// --- source parsers on real (trimmed) responses ---------------------------------------
const rf = S.parseRentFaster(JSON.parse(fx('rentfaster.json')));
ok(rf.length === 2, 'rentfaster: keeps the 2 Livingston basements, drops the Bowness one (' + rf.length + ')');
ok(rf.every(l => l.url.startsWith('https://www.rentfaster.ca/properties/')), 'rentfaster: links go to the source listing');
ok(rf.every(l => !/0000000000/.test(JSON.stringify(l))), 'rentfaster: landlord phone is never carried over');

const kj = S.parseKijiji(fx('kijiji.html'));
ok(kj.length === 2, 'kijiji: keeps the 2 Livingston-tagged basements, drops other neighbourhoods (' + kj.length + ')');
ok(kj.every(l => l.areaBasis === 'tagged' && typeof l.price === 'number' && l.price > 300 && l.price < 5000), 'kijiji: price converted from cents');
let threw = false; try { S.parseKijiji('<html>bot wall</html>'); } catch (e) { threw = true; }
ok(threw, 'kijiji: a page without __NEXT_DATA__ throws (never a silent empty)');

const rw = S.parseRew(fx('rew.html'));
ok(rw.scanned === 3 && rw.listings.length === 1, 'rew: only the explicit basement card in Livingston survives (' + rw.listings.length + '/' + rw.scanned + ')');

// --- trust labels ---------------------------------------------------------------------
const base = { source: 'kijiji', id: 'kijiji-1', url: 'https://www.kijiji.ca/v/1', title: 'Legal basement suite', text: '', price: 1100,
  beds: 1, address: '12 Lucas Way NW', area: 'Livingston', areaBasis: 'tagged', basement: true, photos: 5, firstSeen: '2026-12-06T00:00:00Z' };
const v = C.classify(Object.assign({}, base, { posterVerified: true }));
ok(v.label === 'verified', 'source-attested poster → verified');
ok(C.classify(base).label === 'unverified', 'no attestation → unverified');
const scam = C.classify(Object.assign({}, base, { posterVerified: true, text: 'I am currently overseas, keys will be mailed after you send deposit to hold' }));
ok(scam.label === 'suspect' && scam.flags.includes('scam-phrase'), 'scam wording beats a verified poster → suspect');
ok(C.classify(Object.assign({}, base, { price: 400 })).label === 'suspect', 'whole suite at $400 → suspect (price-too-low)');
ok(C.classify(Object.assign({}, base, { price: 500, title: 'Private room for rent in basement' })).flags.includes('room-only'), 'room ad flagged room-only, not price-too-low');
ok(C.listingProblems(Object.assign({}, base, { label: 'verified', flags: [] })).includes('verified without source attestation'), 'verified without attestation is rejected at the seam');
ok(C.listingProblems(Object.assign({}, base, { label: 'unverified', flags: ['scam-phrase'] })).includes('red flag but not suspect'), 'red-flagged listing cannot wear a calm label');
ok(C.listingProblems(Object.assign(C.classify(base), { area: 'Redstone' })).length > 0, 'listing outside Livingston is rejected');
ok(C.redact('call 403-555-1234 or a@b.ca').indexOf('555') === -1, 'redact removes phone numbers and emails');

// --- cross-posting --------------------------------------------------------------------
const xs = C.markCrossPosts([C.classify(base), C.classify(Object.assign({}, base, { source: 'rentfaster', id: 'rentfaster-9', url: 'https://www.rentfaster.ca/p/9', address: '12 Lucas Way Northwest' }))]);
ok(xs.every(l => l.flags.includes('cross-posted') && l.crossLinks.length === 1), 'same street address on two sources → cross-posted both ways');

// --- sweep merge: firstSeen survives; failing source goes stale, never silent ---------
const t0 = Date.parse('2026-12-01T00:00:00Z'), t1 = Date.parse('2026-12-02T00:00:00Z');
const okAll = { rentfaster: { listings: rf, scanned: 3 }, kijiji: { listings: kj, scanned: 3 }, rew: { listings: rw.listings, scanned: 3 },
  zumper: { error: 'HTTP 200 bot challenge', blocked: true }, rentalsca: { error: 'HTTP 403 bot challenge', blocked: true } };
const f0 = buildFeed(null, okAll, t0);
ok(C.feedProblems(f0).length === 0, 'built feed is valid: ' + C.feedProblems(f0).join('; '));
ok(f0.sources.zumper.state === 'blocked' && /bot challenge/.test(f0.sources.zumper.note), 'blocked source is reported with its reason');
const f1 = buildFeed(f0, Object.assign({}, okAll, { kijiji: { error: 'HTTP 500' } }), t1);
ok(f1.sources.kijiji.state === 'stale' && f1.listings.filter(l => l.source === 'kijiji').length === kj.length, 'failed source keeps last-good listings, marked stale');
ok(f1.listings.filter(l => l.source === 'rentfaster').every(l => l.firstSeen === new Date(t0).toISOString()), 'firstSeen survives across sweeps');
ok(C.feedProblems(Object.assign({}, f0, { sources: Object.assign({}, f0.sources, { rew: undefined }) })).some(p => /rew has no status/.test(p)), 'a missing source status fails validation');

// --- URL = state ----------------------------------------------------------------------
const st = C.parseState('?max=1350&beds=2&label=verified&pets=1&new=1&lang=zh&junk=1');
ok(st.max === 1350 && st.beds === 2 && st.label === 'verified' && st.pets && st.fresh && st.lang === 'zh', 'query string parses to state');
ok(C.stateToSearch(st) === '?max=1350&beds=2&label=verified&pets=1&new=1&lang=zh', 'state round-trips to the query string');
ok(C.parseState('?label=official').label === undefined, 'unknown label in URL is ignored');

// --- shipped feed ---------------------------------------------------------------------
const feed = JSON.parse(fs.readFileSync(path.join(__dirname, 'watch/listings.json'), 'utf8'));
const fp = C.feedProblems(feed);
ok(fp.length === 0, 'watch/listings.json valid: ' + fp.slice(0, 5).join(' | '));
ok(Object.keys(C.SOURCES).length === 5 && ['RentFaster', 'Zumper', 'Kijiji', 'Rentals.ca', 'REW'].every(n => Object.values(C.SOURCES).some(s => s.name === n)), 'all five roadmap sources are watched');
ok(Object.values(feed.sources).some(s => s.state === 'ok'), 'at least one source swept ok');
ok(feed.listings.length > 0, 'shipped feed has listings');

// --- page -----------------------------------------------------------------------------
const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
ok(/<section class="card" id="watch"/.test(html), 'page has the watch section');
ok(html.indexOf('src="watch/core.js"') !== -1 && html.indexOf('src="watch/ui.js"') !== -1 && html.indexOf('watch/core.js') < html.indexOf('watch/ui.js'), 'page loads core before ui');
ok(/id="status">Live — dogfood #1/.test(html), 'STATUS matches reality (watch live)');
ok(!/first release in preparation/.test(html), 'stale founding STATUS removed');
ok(/og:image" content="https:\/\/openrent\.dawnstudio\.app\/og\.png"/.test(html), 'link media card present');
ok(/END GOAL/.test(html) && /ROADMAP/.test(html), 'founding sections kept');
const ui = fs.readFileSync(path.join(__dirname, 'watch/ui.js'), 'utf8');
ok(!/Loading…|載入中/.test(ui) && /skeleton/.test(ui), 'loading uses a skeleton, not a text placeholder');
ok(/listingProblems\(l\)\.length === 0/.test(ui), 'page drops invalid listings at the seam');

console.log(passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
