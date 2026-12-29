---
created: 2026-12-29
title: "The page and READMEs promise a 3 h sweep that includes REW"
severity: medium
source: .planning/audits/drift-2026-12-29.md #8
---

## Problem

index.html:125, 126, 138 (EN and 繁中) say swept every 3 h from RentFaster, Kijiji and REW. The commit gap for the GitHub sweep since 2026-12-16 averages 7.4 h (42 commits; min 4.2, max 11.4), although sweep.yml asks for `17 */3 * * *`. REW has not been swept since 2026-12-16. watch/ui.js:11 says "every few hours", which also counts all five sources as swept; two never have been.

## Solution

State the real cadence, or point at the "Last sweep" time, and let source state speak for REW. If 3 h matters, restore the runner first.
