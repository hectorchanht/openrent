---
created: 2026-12-29
title: "Six alerts recorded since 2026-12-09, none delivered"
severity: medium
source: .planning/audits/drift-2026-12-29.md #10
---

## Problem

watch/alerts.json: 6 entries, all `delivered: null`, latest 2026-12-28T22:35Z. README.md:15 / README.en.md:15 say no shared Dawn alert path exists; that reason dates from 77fe84a (2026-12) and was not re-verified here. The status text in index.html:126 does disclose it.

## Solution

Check whether a shared Dawn alert path exists now. If so, wire it after the legal-negation fix; if not, re-date the README note.
