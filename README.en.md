# OpenRent

**[繁體中文](README.md) | [English](README.en.md)**

OpenRent — a Dawn Studio project, founded 2026-11-21. Live at https://openrent.dawnstudio.app/

Status: Live — dogfood #1, the Livingston (Calgary) basement-suite watch.

## Files
- `index.html` — the page (EN / 繁中). The founding sections stay; the watch renders into `#watch`.
- `watch/core.js` — shared rules (browser + Node): trust labels, flags, cross-post matching, feed validation, URL state.
- `watch/sources.js` — source adapters: RentFaster (JSON API), Kijiji (`__NEXT_DATA__`), REW (server-rendered cards). Zumper and Rentals.ca are probed and reported as blocked (bot challenge) — never shown as empty.
- `watch/sweep.js` — `node watch/sweep.js` fetches every source and writes `watch/listings.json`. firstSeen survives sweeps; a failing source keeps its last good listings marked stale, and drops them (saying so) once its last good sweep is older than 72 h.
- `watch/photos.js` — photo fingerprints (64-bit dHash via sharp) for OpenRent's own check; cached by photo URL across sweeps. Deps live in `watch/package.json` (`cd watch && npm ci`), kept out of the repo root so the static Pages deploy never installs them.
- `watch/alerts.json` — the alert outbox: a NEW legal suite at or under $1,350 that is not suspect is recorded once. `delivered` stays `null`: no shared Dawn push/spoken alert path exists yet (HuntSteals' only path is its member cascade in production D1, not for this).
- `watch/run-local.sh` + `watch/launchd/install.sh` — the residential runner: same sweep + same test gate, from a home IP (REW answers GitHub runners with 403), in its own clone (`~/.local/share/openrent-runner`), every 3 h via a LaunchAgent. `OPENRENT_DRY_RUN=1` sweeps and gates without pushing.
- `watch/ui.js` — renders the feed; filters live in the URL (`?max=1350&beds=2&label=verified&pets=1&new=1&lang=zh`).
- `test.js` — `node test.js`; seam tests on real trimmed responses in `test/fixtures/`.
- `.github/workflows/sweep.yml` — fallback runner: sweeps every 3 h, runs `test.js` on the new feed, commits only if it passes. Push to `main` redeploys.

## Trust labels (exactly one per listing)
- **OpenRent checked** — the source attests the poster AND OpenRent's own check passed this sweep: the listing's photos were fingerprinted and none appears under another poster or at another price (same photo + same price on another source = cross-post, fine), and its price is not under 70% of the feed's median. A photo shared by 4+ listings is treated as a placeholder, not evidence. Still not a visit.
- **Verified poster** — the source itself attests who posted it: RentFaster identity check, Kijiji verified poster, or an MLS number (licensed brokerage). OpenRent has not seen the unit.
- **Unverified** — no such attestation, no red flag.
- **Suspect** — a red flag (scam-pattern wording, whole-suite price under $650, a photo reused by another poster or at another price, a price outlier). Beats every other label.

Flags ride alongside: cross-posted (with links to the other copies), area from text only, room-only, no street number, no photos.
Landlord phone numbers and emails are never republished; the source link carries contact.
