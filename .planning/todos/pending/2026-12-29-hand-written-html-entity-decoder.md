---
created: 2026-12-29
title: "The HTML entity decoder is a partial copy of what a vetted library does"
severity: low
source: .planning/audits/drift-2026-12-29.md #12
---

## Problem

watch/sources.js:13 handles five entities. Checked: `&nbsp;` and `&#x27;` stay raw, and `&amp;lt;` is decoded twice into `<`. No entity is left in the current feed, and watch/ui.js escapes output, so this is not an injection.

## Solution

Reuse `entities` or `he` in watch/package.json (sweep side only; the page ships no dependency).
