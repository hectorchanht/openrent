/* OpenRent Watch — source adapters. Each parser turns one raw response into normalised
 * listings; each fetcher reports its state honestly (ok / blocked / error) so the page never
 * pretends a silent source is an empty one.
 * Normalised listing: { source, id, url, title, text, price, beds, baths, pets, address,
 *   community, area, areaBasis, basement, posterVerified, verifiedBy, photos, posted, available,
 *   posterId, photoUrls }  — posterId/photoUrls feed OpenRent's own photo check (never shown).
 */
'use strict';
const C = require('./core.js');

const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36';

function decode(s) {
  return String(s || '').replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();
}
function num(v) { const n = parseFloat(String(v == null ? '' : v).replace(/[^0-9.]/g, '')); return isFinite(n) ? n : null; }
function day(s) { return s && !isNaN(Date.parse(s)) ? new Date(s).toISOString().slice(0, 10) : null; }

// ---- RentFaster: public JSON search API --------------------------------------------
function parseRentFaster(json) {
  const out = [];
  (json && json.listings || []).forEach(r => {
    const community = r.community || r.location || '';
    if (String(community).toLowerCase() !== C.AREA.toLowerCase()) return;
    const title = decode(r.title || r.intro || r.address);
    if (!C.isBasement(title, r.type)) return;
    out.push({
      source: 'rentfaster', id: 'rentfaster-' + r.id,
      url: 'https://www.rentfaster.ca' + r.link,
      title: C.redact(title), text: C.redact((r.features || []).join(', ')),
      price: num(r.price), beds: num(r.bedrooms), baths: num(r.baths),
      pets: (r.cats || r.dogs) ? true : (r.cats === false && r.dogs === false ? false : null),
      address: r.address_hidden ? '' : decode(r.address), community: community,
      area: C.AREA, areaBasis: 'tagged', basement: true,
      posterVerified: r.personaVerified === true, verifiedBy: r.personaVerified === true ? 'RentFaster identity check' : null,
      photos: r.thumb ? null : 0, posted: day(r.date), available: r.avdate || r.availability || null,
      posterId: r.userId != null ? 'rentfaster:' + r.userId : null, photoUrls: r.thumb ? [r.thumb] : []
    });
  });
  return out;
}

// ---- Kijiji: Next.js page, listings in __NEXT_DATA__ Apollo state ------------------------
function parseKijiji(html) {
  const m = /<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/.exec(html || '');
  if (!m) throw new Error('kijiji: __NEXT_DATA__ not found (page shape changed or bot wall)');
  const ap = (((JSON.parse(m[1]) || {}).props || {}).pageProps || {}).__APOLLO_STATE__ || {};
  const out = [];
  Object.keys(ap).forEach(k => {
    if (!/^(RealEstateListing|StandardListing):/.test(k)) return;
    const r = ap[k];
    const attrs = {};
    ((r.attributes || {}).all || []).forEach(a => { attrs[a.canonicalName] = (a.canonicalValues || [])[0]; });
    const loc = r.location || {};
    const nbRef = loc.neighbourhoodInfo && loc.neighbourhoodInfo.__ref;
    const nb = nbRef && ap[nbRef] ? ap[nbRef].name : '';
    const title = decode(r.title), desc = decode(r.description), address = decode(loc.address);
    let areaBasis;
    if (nb) { if (nb.toLowerCase() !== C.AREA.toLowerCase()) return; areaBasis = 'tagged'; }
    else if (new RegExp(C.AREA, 'i').test(title + ' ' + address)) areaBasis = 'keyword';
    else return;
    if (!C.isBasement(title + ' ' + desc, attrs.unittype)) return;
    const cents = r.price && typeof r.price.amount === 'number' ? r.price.amount : null;
    const verified = !!(r.posterInfo && r.posterInfo.verified);
    out.push({
      source: 'kijiji', id: 'kijiji-' + r.id, url: r.url,
      title: C.redact(title), text: C.redact(desc),
      price: cents === null ? null : Math.round(cents / 100),
      beds: num(attrs.numberbedrooms), baths: attrs.numberbathrooms ? num(attrs.numberbathrooms) / 10 : null,
      pets: attrs.petsallowed === '1' ? true : (attrs.petsallowed === '0' ? false : null),
      address: /^\s*\d/.test(address) ? address : (address && /\d+ [A-Za-z]/.test(address) ? address : ''),
      community: nb || '', area: C.AREA, areaBasis: areaBasis, basement: true,
      posterVerified: verified, verifiedBy: verified ? 'Kijiji verified poster' : null,
      photos: typeof r.imageCount === 'number' ? r.imageCount : null,
      posted: day(r.activationDate), available: day(attrs.dateavailable),
      posterId: r.posterInfo && r.posterInfo.posterId ? 'kijiji:' + r.posterInfo.posterId : null,
      photoUrls: (r.imageUrls || []).slice(0, 3)
    });
  });
  return out;
}

// ---- REW: server-rendered cards -----------------------------------------------------
function parseRew(html) {
  const cards = (html || '').match(/<article class='displaycard'[\s\S]*?<\/article>/g) || [];
  const out = [];
  cards.forEach(a => {
    const href = /href="(https:\/\/www\.rew\.ca\/rentals\/(\d+)\/[^"]*)"/.exec(a);
    if (!href) return;
    const priceTxt = (/displaycard-title'>([^<]*)/.exec(a) || [])[1] || '';
    const wraps = []; a.replace(/displaycard-wrap'>([^<]*)/g, (_, w) => { wraps.push(decode(w)); return _; });
    const lis = (/<ul class='inlinelist'>([\s\S]*?)<\/ul>/.exec(a) || [])[1] || '';
    const community = decode((/<li>([^<]*)<\/li>/.exec(lis) || [])[1] || '');
    if (community.toLowerCase() !== C.AREA.toLowerCase()) return;
    const address = wraps[0] || '', kind = wraps[1] || '';
    if (!C.isBasement(address, null)) return; // REW cards carry no unit type for suites; only explicit text counts
    const mls = (/MLS ([A-Z0-9]+)/.exec(a) || [])[1] || null;
    const bd = /<li>(\d+) bd<\/li>/.exec(a), ba = /<li>([\d.]+) ba<\/li>/.exec(a);
    out.push({
      source: 'rew', id: 'rew-' + href[2], url: href[1],
      title: C.redact(address + (kind ? ' — ' + kind : '')), text: '',
      price: num(priceTxt), beds: bd ? +bd[1] : null, baths: ba ? +ba[1] : null, pets: null,
      address: address, community: community, area: C.AREA, areaBasis: 'tagged', basement: true,
      posterVerified: !!mls, verifiedBy: mls ? 'MLS ' + mls + ' (licensed brokerage)' : null,
      photos: /<img itemprop="image"/.test(a) ? null : 0, posted: null, available: null,
      posterId: null, photoUrls: ((/<img itemprop="image"[^>]*src="([^"]+)"/.exec(a) || [])[1] ? [decode(/<img itemprop="image"[^>]*src="([^"]+)"/.exec(a)[1])] : [])
    });
  });
  return { listings: out, scanned: cards.length };
}

// ---- fetchers ----------------------------------------------------------------------
async function get(url, kind) {
  const res = await fetch(url, { headers: { 'User-Agent': UA, 'Accept': kind === 'json' ? 'application/json' : 'text/html' } });
  const body = await res.text();
  if (res.status === 403 || res.status === 429 || /<title>Just a moment\.\.\.<\/title>/.test(body) || /_fs-ch-/.test(body.slice(0, 2000))) {
    const e = new Error('HTTP ' + res.status + ' bot challenge'); e.blocked = true; throw e;
  }
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return body;
}

async function sweepRentFaster() {
  const out = []; let scanned = 0;
  for (let page = 0; page < 6; page++) {
    const url = 'https://www.rentfaster.ca/api/search.json?city_id=1&type%5B%5D=Basement&keywords=Livingston' + (page ? '&cur_page=' + page : '');
    const j = JSON.parse(await get(url, 'json'));
    const L = j.listings || [];
    scanned += L.length;
    out.push(...parseRentFaster(j));
    if (L.length < 48) break;
  }
  return { listings: dedupeById(out), scanned };
}
async function sweepKijiji() {
  const html = await get(C.SOURCES.kijiji.search, 'html');
  const listings = parseKijiji(html);
  return { listings, scanned: (html.match(/"(RealEstateListing|StandardListing):\d+":/g) || []).length };
}
async function sweepRew() {
  const out = []; let scanned = 0;
  for (let page = 1; page <= 5; page++) {
    const html = await get(C.SOURCES.rew.search + (page > 1 ? '/page/' + page : ''), 'html');
    const r = parseRew(html);
    scanned += r.scanned; out.push(...r.listings);
    if (r.scanned === 0 || html.indexOf('/page/' + (page + 1) + '"') === -1) break;
  }
  return { listings: dedupeById(out), scanned };
}
// Zumper and Rentals.ca answer automated requests with a bot challenge; we probe once and
// report the truth instead of pretending they are empty.
function probeOnly(key) {
  return async function () {
    await get(C.SOURCES[key].search, 'html');
    const e = new Error('page served, but no parser yet'); e.noParser = true; throw e;
  };
}
function dedupeById(list) { const seen = {}; return list.filter(l => !seen[l.id] && (seen[l.id] = 1)); }

const SWEEPERS = { rentfaster: sweepRentFaster, kijiji: sweepKijiji, rew: sweepRew, zumper: probeOnly('zumper'), rentalsca: probeOnly('rentalsca') };

module.exports = { parseRentFaster, parseKijiji, parseRew, SWEEPERS, decode };
