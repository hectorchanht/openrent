---
created: 2027-01-01
title: "Analytics opt-out does not reach OpenRent"
severity: medium
source: .planning/audits/coverage-2027-01-01.md
---

## Problem

index.html says analytics has an "opt-out in footer/settings", but no control calls DA.setOptOut. The footer links to dawnstudio.app/privacy, whose opt-out writes `dawn-analytics-off` to that origin's localStorage; openrent.dawnstudio.app never sees it. Known bug in test.js ("page: the analytics note promises an opt-out").

## Solution

Likely affects every Dawn site on its own origin that links to the same privacy page (not checked). Fix it in the shared parts: a footer control in dawn-chrome that calls DA.setOptOut, or an opt-out carried across subdomains. Then turn the knownBug into ok().
