/* OpenRent Watch — photo fingerprints for OpenRent's own check (Node only, sweep side).
 * Each listing's first photos are fetched and reduced to a 64-bit difference hash (dHash, 16 hex
 * chars): a re-uploaded, recompressed or resized copy of the same photo lands within a few bits,
 * so core.applyChecks can spot one photo under two posters or two prices.
 * - Hashes are cached by photo URL from the previous feed: a photo is fetched once, not every sweep.
 * - A photo that cannot be fetched or decoded is counted and reported (feed.checks), never hidden;
 *   its listing stays "unchecked" and cannot earn the "OpenRent checked" label.
 * Decoder: sharp (libvips) — the industry-standard Node image library, prebuilt for macOS + Linux.
 */
'use strict';

let sharp = null, loadError = null;
// Why it failed (not installed vs a broken native binary) is kept for the test + sweep log.
try { sharp = require('sharp'); } catch (e) { loadError = String(e && e.message || e).split('\n')[0]; }
// The one fix for a missing/broken decoder: install watch/'s locked deps.
const INSTALL = 'cd watch && npm ci';

const MAX_PER_LISTING = 3, CONCURRENCY = 6, TIMEOUT_MS = 10000;

// 9x8 greyscale → 64 bits: is each pixel brighter than its right neighbour?
async function dhash(buf) {
  const px = await sharp(buf).greyscale().resize(9, 8, { fit: 'fill' }).raw().toBuffer();
  let hex = '';
  for (let row = 0; row < 8; row++) {
    let byte = 0;
    for (let col = 0; col < 8; col++) byte = (byte << 1) | (px[row * 9 + col] > px[row * 9 + col + 1] ? 1 : 0);
    hex += byte.toString(16).padStart(2, '0');
  }
  return hex;
}

async function fetchBytes(url) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: ctl.signal, headers: { 'User-Agent': 'Mozilla/5.0 (OpenRent photo check)' } });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return Buffer.from(await res.arrayBuffer());
  } finally { clearTimeout(t); }
}

// listings: normalised listings with photoUrls. prevFeed: last feed (for the URL→hash cache).
// Sets l.photoHashes = [{url, h}] in place. Returns a summary for feed.checks.
async function hashAll(listings, prevFeed, opts) {
  const fetcher = (opts && opts.fetch) || fetchBytes;
  const cache = {};
  ((prevFeed && prevFeed.listings) || []).forEach(l => (l.photoHashes || []).forEach(p => { if (p.h) cache[p.url] = p.h; }));
  const summary = { decoder: sharp ? 'sharp' : null, photos: 0, hashed: 0, cached: 0, failed: 0, errors: [] };
  const jobs = [];
  listings.forEach(l => {
    l.photoHashes = [];
    (l.photoUrls || []).slice(0, MAX_PER_LISTING).forEach(url => {
      summary.photos++;
      if (cache[url]) { l.photoHashes.push({ url, h: cache[url] }); summary.cached++; summary.hashed++; return; }
      jobs.push({ l, url });
    });
  });
  if (!sharp) {
    summary.failed += jobs.length;
    if (jobs.length) summary.errors.push('decoder missing: ' + missingReason());
    return summary;
  }
  let i = 0;
  async function worker() {
    while (i < jobs.length) {
      const j = jobs[i++];
      try { j.l.photoHashes.push({ url: j.url, h: await dhash(await fetcher(j.url)) }); summary.hashed++; }
      catch (e) { summary.failed++; if (summary.errors.length < 5) summary.errors.push(e.message); }
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  return summary;
}

// '' when the decoder loaded; else names the dep, the install command and the load error.
function missingReason() {
  return sharp ? '' : 'dependency "sharp" (watch/package.json) failed to load — run: ' + INSTALL + ' — ' + loadError;
}

module.exports = { dhash, hashAll, available: () => !!sharp, missingReason, INSTALL };
