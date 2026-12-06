/* OpenRent Watch core — shared by the sweep (Node) and the page (browser).
 * Rules (test.js fails if any breaks):
 *  - Every listing wears exactly one trust label: verified / unverified / suspect.
 *  - "verified" only when the SOURCE itself attests the poster (RentFaster persona check,
 *    Kijiji verified poster, or an MLS number = licensed brokerage). OpenRent has not seen the unit.
 *  - Any red flag makes the listing "suspect", even if the source verified the poster.
 *  - Flags are shown next to the label; cross-posting is a flag, not a verdict.
 *  - The watch only shows Livingston basement listings; anything else is dropped at the seam.
 *  - URL = state: filters live in the query string.
 * Plain script, no build, no dependencies. Exposes window.OpenRentWatch and module.exports.
 */
(function (root) {
  'use strict';

  var LABELS = {
    verified:   { en: 'Verified poster', zh: '來源已核實', cls: 'lbl-verified' },
    unverified: { en: 'Unverified',      zh: '未核實',     cls: 'lbl-unverified' },
    suspect:    { en: 'Suspect',         zh: '可疑',       cls: 'lbl-suspect' }
  };

  var FLAGS = {
    'cross-posted':    { en: 'Also on another source', zh: '另一來源亦有刊登' },
    'area-by-keyword': { en: 'Area from text only',   zh: '地區僅憑文字判斷' },
    'room-only':       { en: 'Room, not a whole suite', zh: '單房，非整個套房' },
    'no-address':      { en: 'No street number',      zh: '無門牌號碼' },
    'price-too-low':   { en: 'Price far below market', zh: '價錢遠低於市價' },
    'scam-phrase':     { en: 'Scam-pattern wording',  zh: '含騙案常見字眼' },
    'no-photos':       { en: 'No photos',             zh: '無相片' }
  };
  var RED_FLAGS = ['price-too-low', 'scam-phrase'];

  // The five sources the founding roadmap names. Order = display order.
  var SOURCES = {
    rentfaster: { name: 'RentFaster', search: 'https://www.rentfaster.ca/ab/calgary/rentals/?keywords=Livingston&type=Basement' },
    kijiji:     { name: 'Kijiji',     search: 'https://www.kijiji.ca/b-for-rent/calgary/livingston-basement/k0c30349001l1700199' },
    rew:        { name: 'REW',        search: 'https://www.rew.ca/rentals/areas/livingston-calgary-ab' },
    zumper:     { name: 'Zumper',     search: 'https://www.zumper.com/apartments-for-rent/calgary-ab/livingston' },
    rentalsca:  { name: 'Rentals.ca', search: 'https://rentals.ca/calgary/livingston' }
  };
  var SOURCE_STATES = ['ok', 'blocked', 'error', 'stale'];

  // Founding market fact (Livingston, 2026-11-21): legal basement suites $950–$1,350/month.
  var MARKET_BAND = { low: 950, high: 1350 };
  // A whole suite under this is a classic bait price in this market.
  var TOO_LOW = 650;

  var SCAM_RE = /western union|money ?gram|wire (the )?(money|deposit)|out of (the )?country|currently (abroad|overseas)|keys? (will be )?(mailed|shipped|couriered)|deposit before (viewing|seeing)|whats ?app only|send (the )?deposit to hold|god ?fearing/i;
  var BASEMENT_RE = /\b(basement|bsmt|lower[- ]level|lower suite|walk-?out|legal suite|secondary suite)\b/i;
  var ROOM_RE = /\b(room (for rent|available)|private room|shared (basement|accommodation|suite)|roommate|single room)\b/i;
  var AREA = 'Livingston';

  function isBasement(text, unitType) {
    if (unitType && /basement/i.test(unitType)) return true;
    return BASEMENT_RE.test(text || '');
  }

  // Flags for one normalised listing (cross-posted is added by markCrossPosts).
  function flagsFor(l) {
    var f = [];
    var text = (l.title || '') + ' ' + (l.text || '');
    if (l.areaBasis === 'keyword') f.push('area-by-keyword');
    if (ROOM_RE.test(text)) f.push('room-only');
    if (!l.address || !/\d/.test(l.address)) f.push('no-address');
    if (typeof l.price === 'number' && l.price > 0 && l.price < TOO_LOW && f.indexOf('room-only') === -1) f.push('price-too-low');
    if (SCAM_RE.test(text)) f.push('scam-phrase');
    if (l.photos === 0) f.push('no-photos');
    return f;
  }

  function labelFor(l) {
    var f = l.flags || [];
    for (var i = 0; i < RED_FLAGS.length; i++) if (f.indexOf(RED_FLAGS[i]) !== -1) return 'suspect';
    return l.posterVerified ? 'verified' : 'unverified';
  }

  // Street key for cross-post matching: "112 lucas way".
  function streetKey(addr) {
    if (!addr) return '';
    var m = /(\d+)\s+([a-z]+)\s+(way|gdns?|gardens|blvd|boulevard|ave|avenue|st|street|dr|drive|rd|road|cres|crescent|close|cl|pl|place|parade|mews|walk|gate|heath|common|row|green|link|view|terrace|crt|court|manor|point|park|landing|hill|rise)\b/i.exec(addr);
    if (!m) return '';
    var t = m[3].toLowerCase().replace(/^gdns?$|^gardens$/, 'gdn').replace(/^boulevard$/, 'blvd').replace(/^avenue$/, 'ave')
      .replace(/^street$/, 'st').replace(/^drive$/, 'dr').replace(/^road$/, 'rd').replace(/^crescent$/, 'cres')
      .replace(/^cl$/, 'close').replace(/^place$/, 'pl').replace(/^court$/, 'crt');
    return m[1] + ' ' + m[2].toLowerCase() + ' ' + t;
  }

  // Long identical titles on two sources are the same ad cross-posted.
  function titleKey(t) {
    var k = String(t || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    return k.length >= 24 ? k : '';
  }

  // Same street address on two different sources = cross-posted. Mutates flags + crossLinks.
  function markCrossPosts(list) {
    var by = {};
    list.forEach(function (l) {
      var k = streetKey(l.address);
      if (k) (by['a:' + k] = by['a:' + k] || []).push(l);
      var t = titleKey(l.title);
      if (t) (by['t:' + t] = by['t:' + t] || []).push(l);
    });
    Object.keys(by).forEach(function (k) {
      var g = by[k];
      g.forEach(function (l) {
        var others = g.filter(function (o) { return o.source !== l.source; });
        if (!others.length) return;
        if (l.flags.indexOf('cross-posted') === -1) l.flags.push('cross-posted');
        l.crossLinks = l.crossLinks || [];
        others.forEach(function (o) {
          if (!l.crossLinks.some(function (c) { return c.url === o.url; })) l.crossLinks.push({ source: o.source, url: o.url, price: o.price });
        });
      });
    });
    return list;
  }

  // Normalised listing → final listing (flags + label). Pure.
  function classify(l) {
    var out = {};
    for (var k in l) if (Object.prototype.hasOwnProperty.call(l, k)) out[k] = l[k];
    out.flags = flagsFor(out);
    out.label = labelFor(out);
    return out;
  }

  function validDate(s) {
    return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}/.test(s) && !isNaN(Date.parse(s));
  }

  function listingProblems(l) {
    var p = [];
    if (!l || typeof l !== 'object') return ['not an object'];
    if (!SOURCES.hasOwnProperty(l.source)) p.push('unknown source');
    if (typeof l.id !== 'string' || !l.id) p.push('id missing');
    if (typeof l.url !== 'string' || !/^https:\/\//.test(l.url)) p.push('url must be https');
    if (typeof l.title !== 'string' || !l.title) p.push('title missing');
    if (!(l.price === null || (typeof l.price === 'number' && l.price >= 0))) p.push('price must be number or null');
    if (!LABELS.hasOwnProperty(l.label)) p.push('label must be verified, unverified or suspect');
    if (!Array.isArray(l.flags) || l.flags.some(function (f) { return !FLAGS.hasOwnProperty(f); })) p.push('flags invalid');
    if (l.label === 'verified' && !l.posterVerified) p.push('verified without source attestation');
    if (l.label !== 'suspect' && (l.flags || []).some(function (f) { return RED_FLAGS.indexOf(f) !== -1; })) p.push('red flag but not suspect');
    if (l.area !== AREA) p.push('area must be ' + AREA);
    if (!l.basement) p.push('not a basement listing');
    if (!validDate(l.firstSeen)) p.push('firstSeen missing');
    if (/\b\d{3}[-. ]?\d{3}[-. ]?\d{4}\b/.test((l.title || '') + ' ' + (l.text || ''))) p.push('phone number must not be republished');
    return p;
  }

  function feedProblems(feed) {
    var p = [];
    if (!feed || typeof feed !== 'object') return ['feed not an object'];
    if (!validDate(feed.sweptAt)) p.push('sweptAt missing');
    if (!Array.isArray(feed.listings)) p.push('listings must be an array');
    if (!feed.sources || typeof feed.sources !== 'object') { p.push('sources missing'); return p; }
    Object.keys(SOURCES).forEach(function (s) {
      var st = feed.sources[s];
      if (!st) { p.push('source ' + s + ' has no status'); return; }
      if (SOURCE_STATES.indexOf(st.state) === -1) p.push('source ' + s + ' state invalid');
      if (st.state !== 'ok' && !st.note) p.push('source ' + s + ' is ' + st.state + ' without a note');
    });
    (feed.listings || []).forEach(function (l, i) {
      var lp = listingProblems(l);
      if (lp.length) p.push('listing ' + i + ' (' + (l && l.id) + '): ' + lp.join('; '));
    });
    return p;
  }

  // URL state: ?max=1350&beds=2&label=verified&pets=1&new=1
  function parseState(search) {
    var q = {};
    String(search || '').replace(/^\?/, '').split('&').forEach(function (kv) {
      if (!kv) return;
      var i = kv.indexOf('=');
      var k = decodeURIComponent(i < 0 ? kv : kv.slice(0, i));
      var v = decodeURIComponent(i < 0 ? '' : kv.slice(i + 1).replace(/\+/g, ' '));
      q[k] = v;
    });
    var s = {};
    var max = parseInt(q.max, 10); if (max > 0) s.max = max;
    var beds = parseInt(q.beds, 10); if (beds > 0) s.beds = beds;
    if (LABELS.hasOwnProperty(q.label)) s.label = q.label;
    if (q.pets === '1') s.pets = true;
    if (q['new'] === '1') s.fresh = true;
    if (q.lang === 'zh' || q.lang === 'en') s.lang = q.lang;
    return s;
  }

  function stateToSearch(s) {
    var parts = [];
    if (s.max) parts.push('max=' + s.max);
    if (s.beds) parts.push('beds=' + s.beds);
    if (s.label) parts.push('label=' + s.label);
    if (s.pets) parts.push('pets=1');
    if (s.fresh) parts.push('new=1');
    if (s.lang) parts.push('lang=' + s.lang);
    return parts.length ? '?' + parts.join('&') : '';
  }

  // Landlord phone numbers / emails are never republished; the source link carries contact.
  function redact(s) {
    return String(s || '')
      .replace(/\+?1?[ (.-]*\d{3}[ ).-]*\d{3}[ .-]?\d{4}\b/g, '[phone on source]')
      .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[email on source]');
  }

  var FRESH_MS =48 * 3600 * 1000;
  function isFresh(l, now) { return validDate(l.firstSeen) && (now - Date.parse(l.firstSeen)) < FRESH_MS; }

  function applyState(listings, s, now) {
    return listings.filter(function (l) {
      if (s.max && (l.price === null || l.price > s.max)) return false;
      if (s.beds && !(l.beds >= s.beds)) return false;
      if (s.label && l.label !== s.label) return false;
      if (s.pets && l.pets !== true) return false;
      if (s.fresh && !isFresh(l, now)) return false;
      return true;
    }).sort(function (a, b) {
      return (Date.parse(b.firstSeen) - Date.parse(a.firstSeen)) || ((a.price || 1e9) - (b.price || 1e9));
    });
  }

  var api = {
    LABELS: LABELS, FLAGS: FLAGS, RED_FLAGS: RED_FLAGS, SOURCES: SOURCES, SOURCE_STATES: SOURCE_STATES,
    MARKET_BAND: MARKET_BAND, TOO_LOW: TOO_LOW, AREA: AREA,
    isBasement: isBasement, flagsFor: flagsFor, labelFor: labelFor, classify: classify,
    streetKey: streetKey, markCrossPosts: markCrossPosts, redact: redact,
    listingProblems: listingProblems, feedProblems: feedProblems, validDate: validDate,
    parseState: parseState, stateToSearch: stateToSearch, applyState: applyState, isFresh: isFresh
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.OpenRentWatch = api;
})(typeof window !== 'undefined' ? window : this);
