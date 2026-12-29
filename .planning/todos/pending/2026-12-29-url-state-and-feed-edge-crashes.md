---
created: 2026-12-29
title: "A bad URL or a missing source status takes down the whole watch"
severity: medium
source: .planning/audits/drift-2026-12-29.md #9
---

## Problem

watch/core.js parseState calls decodeURIComponent unguarded and watch/ui.js:35 calls it at load (known bug test.js:192). watch/ui.js:58, 60 dereference feed.sources[k] without a check (test.js:465). ?max=1100 filters while the menu reads "Any" (test.js:689). Also new: the failure text at watch/ui.js:16 says the sources are listed below, but the failed branch at :105 lists none.

## Solution

Reuse the platform URLSearchParams instead of the hand-written query parser: it tolerates a malformed % (checked). Render an unknown state for a missing source and show the source links on failure.
