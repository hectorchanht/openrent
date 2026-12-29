---
created: 2026-12-29
title: "Merged branches and worktrees are left behind"
severity: low
source: .planning/audits/drift-2026-12-29.md #15
---

## Problem

Five local worktree branches (coverage-burn 12-07, 12-09, 12-14, 12-21 and t17-preview-clamp) and origin/dawn-chrome, origin/worktree-coverage-burn-2026-12-21 are 0 commits ahead of main.

## Solution

Confirm no session uses them and the worktrees are clean, then remove.
