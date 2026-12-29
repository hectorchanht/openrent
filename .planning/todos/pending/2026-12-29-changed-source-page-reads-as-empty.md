---
created: 2026-12-29
title: "A source whose page shape changed is reported \"ok, 0 scanned\" and its listings vanish"
severity: medium
source: .planning/audits/drift-2026-12-29.md #5
---

## Problem

README.md:13 / README.en.md:13 say a failing source keeps its last good listings, marked stale. Known bugs at test.js:478-480: REW without cards (watch/sources.js parseRew), RentFaster JSON without `listings` (watch/sources.js:129) and Kijiji without Apollo state all return an empty success.

## Solution

Throw when the expected container is missing; keep a genuine empty result as ok.
