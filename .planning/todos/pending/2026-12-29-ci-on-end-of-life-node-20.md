---
created: 2026-12-29
title: "The sweep and test workflows run on Node 20, past end of life"
severity: low
source: .planning/audits/drift-2026-12-29.md #14
---

## Problem

.github/workflows/sweep.yml and test.yml set node-version 20 (upstream end of life 2026-04-30); dawn-publish.yml uses 24. The full test run passed on Node 26 in this audit.

## Solution

Move both to 24 and raise engines in watch/package.json.
