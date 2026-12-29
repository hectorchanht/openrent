---
created: 2026-12-29
title: "Four ways of saying \"not legal\" are read as a legal suite"
severity: medium
source: .planning/audits/drift-2026-12-29.md #7
---

## Problem

watch/core.js:155 NOT_LEGAL_RE misses "non legal", "not yet legal", "isn't legal" and "not-legal" (known bugs test.js:217, 328, 391, 392). README.md:15 / README.en.md:15 say alerts are for legal suites.

## Solution

Extend the negation pattern and turn the four knownBug lines into ok().
