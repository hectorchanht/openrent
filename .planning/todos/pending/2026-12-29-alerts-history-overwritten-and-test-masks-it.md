---
created: 2026-12-29
title: "A damaged alerts.json loses its history, and the test for it reports a pass"
severity: high
source: .planning/audits/drift-2026-12-29.md #3
---

## Problem

watch/sweep.js:100 swallows the parse error and :104-106 writes a fresh outbox. Reproduced by calling writeAlerts with a damaged file, a readable previous feed and one new listing: the old entry is gone. test.js:670 damages listings.json at the same time, so prev is null, newAlerts returns [] and nothing is written; knownBug then counts it as passed (18 knownBug calls, 17 reported).

## Solution

Treat only ENOENT as a first run; stop with a non-zero exit on a parse error. Give the test a readable listings.json with one new alert-worthy listing.

## Progress

2026-12-29 coverage pass: the test half is done. test.js now damages only alerts.json, with a readable feed and one new legal suite, and reports the bug; a healthy run on the same input proves an alert is written. The product fix is still open.
