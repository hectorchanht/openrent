---
created: 2026-12-29
title: "Street types and number ranges are misparsed"
severity: low
source: .planning/audits/drift-2026-12-29.md #11
---

## Problem

watch/core.js streetKey does not know Wy, Vw, Heights or He, nor numbered streets: 6 numbered addresses in the current feed have no key, so they cannot match as cross-posts by address (known bug test.js:682). num() in watch/sources.js glues "$1,100 - $1,300" into 11001300 (test.js:683).

## Solution

Add the street types and take the first number of a range.
