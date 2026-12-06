# OpenRent

OpenRent — a Dawn Studio project, founded 2026-11-21. Live at https://openrent.dawnstudio.app/

Status: Live — dogfood #1, the Livingston (Calgary) basement-suite watch.

## Files
- `index.html` — the page (EN / 繁中). The founding sections stay; the watch renders into `#watch`.
- `watch/core.js` — shared rules (browser + Node): trust labels, flags, cross-post matching, feed validation, URL state.
- `watch/sources.js` — source adapters: RentFaster (JSON API), Kijiji (`__NEXT_DATA__`), REW (server-rendered cards). Zumper and Rentals.ca are probed and reported as blocked (bot challenge) — never shown as empty.
- `watch/sweep.js` — `node watch/sweep.js` fetches every source and writes `watch/listings.json`. firstSeen survives sweeps; a failing source keeps its last good listings marked stale.
- `watch/ui.js` — renders the feed; filters live in the URL (`?max=1350&beds=2&label=verified&pets=1&new=1&lang=zh`).
- `test.js` — `node test.js`; seam tests on real trimmed responses in `test/fixtures/`.
- `.github/workflows/sweep.yml` — sweeps every 3 h, runs `test.js` on the new feed, commits only if it passes. Push to `main` redeploys.

## Trust labels (exactly one per listing)
- **Verified poster** — the source itself attests who posted it: RentFaster identity check, Kijiji verified poster, or an MLS number (licensed brokerage). OpenRent has not seen the unit.
- **Unverified** — no such attestation, no red flag.
- **Suspect** — a red flag (scam-pattern wording, whole-suite price under $650). Beats "verified".

Flags ride alongside: cross-posted (with links to the other copies), area from text only, room-only, no street number, no photos.
Landlord phone numbers and emails are never republished; the source link carries contact.
