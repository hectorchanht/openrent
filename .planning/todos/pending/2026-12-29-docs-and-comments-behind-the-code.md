---
created: 2026-12-29
title: "README file list and code comments lag the code; no CLAUDE.md"
severity: low
source: .planning/audits/drift-2026-12-29.md #13
---

## Problem

README.md / README.en.md Files omit functions/_middleware.js, _routes.json, dawn-publish.json, dawn-chrome.json, scripts/dawn-chrome.mjs, .smoke/ and three of the four workflows, so nothing says a new site file must be allowlisted. watch/core.js:3 and :238 name three labels; there are four. watch/run-local.sh:3 says Rentals.ca is swept when its challenge passes, but watch/sources.js:153-161 only probes it and has no parser. No CLAUDE.md or AGENTS.md exists.

## Solution

Update the lists and comments. Add a short CLAUDE.md: allowlist rule, sweep gate, shared files not to edit, `cd watch && npm ci` before `node test.js`.
