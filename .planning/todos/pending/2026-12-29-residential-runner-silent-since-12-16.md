---
created: 2026-12-29
title: "The residential runner has been silent since 2026-12-16, so REW is not swept"
severity: high
source: .planning/audits/drift-2026-12-29.md #1
---

## Problem

README.md:16 / README.en.md:16 say it runs every 3 h. Its last commit is 997985a (2026-12-16T02:40Z) and its own log ends at the same run, which passed and pushed. watch/listings.json: rew is `blocked`, okAt 2026-12-16T02:40:19Z, matched 0. Nothing reports the silence: test.js, sweep.yml and smoke.yml all stay green. Cause not established: launchd state could not be read from this session ("Domain does not support specified action"). A LaunchAgent also needs a logged-in GUI session, and the runner machine shows none since its 2026-12-23 reboot; that does not explain 12-16 to 12-23.

## Solution

On the runner machine, check the job is loaded in a GUI session and re-run watch/launchd/install.sh; consider a LaunchDaemon so it needs no login. Add an age check that goes red when a source that used to work has an okAt older than 72 h.
