---
created: 2026-12-29
title: "A photo shared by exactly 4 listings is called theft, not a placeholder"
severity: medium
source: .planning/audits/drift-2026-12-29.md #4
---

## Problem

README.md:22 / README.en.md:22 and the comment at watch/core.js:126 say 4 or more listings. watch/core.js:128 counts the OTHER listings against PLACEHOLDER_N = 4, so it takes 5. Run with synthetic listings from different posters: 4 sharing one photo are all `reused` / Suspect; 5 are `unchecked`. test.js:91 uses 5, so it misses the edge.

## Solution

Compare others + 1 with PLACEHOLDER_N, and test 3, 4 and 5.
