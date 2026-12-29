---
created: 2026-12-29
title: "An unreadable feed or a >72 h outage resets firstSeen and can re-alert old listings"
severity: medium
source: .planning/audits/drift-2026-12-29.md #6
---

## Problem

README.md:13 / README.en.md:13 say firstSeen survives sweeps. watch/sweep.js:69 treats any read error as a first sweep (known bug test.js:669); buildFeed drops expired listings with their firstSeen, so a returning source looks new (known bug test.js:337). REW has now been out for more than 72 h, so its return would hit this; the alert outbox still prevents a repeat for ids it already holds.

## Solution

Fail on an unparsable feed; keep a small id → firstSeen map for expired listings.
