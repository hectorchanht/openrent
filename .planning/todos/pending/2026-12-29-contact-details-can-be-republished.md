---
created: 2026-12-29
title: "Phone and email leaks: \"never republished\" is not enforced"
severity: high
source: .planning/audits/drift-2026-12-29.md #2
---

## Problem

README.md:28 / README.en.md:28 claim it. Known bugs at test.js:503, 678, 679: a phone written "403 - 555 - 1234" passes redact and the seam; the address field is not redacted (watch/sources.js:34, 72) or checked (watch/core.js, listingProblems reads title + text only); an email is never checked at the seam. A wider search of title, text and address in the current feed found 0 leaks, so this is a gap, not a live leak.

## Solution

Redact address as well, widen the phone pattern, and check title + text + address for phones and emails in listingProblems. Turn the three knownBug lines into ok().
