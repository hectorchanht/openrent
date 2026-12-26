#!/bin/bash
# OpenRent residential runner: the same sweep as .github/workflows/sweep.yml, run from a home IP so
# REW (403 to GitHub runners) and Rentals.ca (when its challenge passes) are swept too.
# The GitHub cron stays as the fallback; whichever runs last wins, and the 72 h stale-expiry
# drops a source's listings if neither refreshes them.
# - Works in its OWN clone ($OPENRENT_RUNNER_DIR), never in a developer checkout.
# - Same gate as CI: `node test.js` must pass on the new feed, or nothing is committed.
# - Push races with the GitHub cron are retried from a fresh origin/main.
# Installed as a LaunchAgent by watch/launchd/install.sh (every 3 h). Log: ~/Library/Logs/openrent-sweep.log
set -euo pipefail
export PATH="/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:$PATH"
DIR="${OPENRENT_RUNNER_DIR:-$HOME/.local/share/openrent-runner}"
REMOTE="${OPENRENT_REMOTE:-git@github-hectorchanht:hectorchanht/openrent.git}"
DRY="${OPENRENT_DRY_RUN:-0}"   # 1 = sweep + gate, but do not commit or push

echo "== $(date -u +%Y-%m-%dT%H:%M:%SZ) openrent residential sweep (dry=$DRY)"
[ -d "$DIR/.git" ] || git clone -q "$REMOTE" "$DIR"
cd "$DIR"
git config user.name "openrent-sweep (residential runner)"
git config user.email "${OPENRENT_GIT_EMAIL:-$(git config --global user.email)}"

for attempt in 1 2 3; do
  git fetch -q origin main
  git reset -q --hard origin/main
  ( cd watch && npm ci --silent --no-audit --no-fund )
  node watch/sweep.js
  node test.js
  if git diff --quiet -- watch/listings.json watch/alerts.json; then echo "no change"; exit 0; fi
  if [ "$DRY" = "1" ]; then echo "dry run: gate passed, not committing"; git diff --stat; exit 0; fi
  git add watch/listings.json watch/alerts.json
  git commit -q -m "watch: residential sweep $(date -u +%Y-%m-%dT%H:%MZ)"
  if git push -q origin HEAD:main; then echo "pushed $(git rev-parse --short HEAD)"; exit 0; fi
  echo "push rejected (attempt $attempt) — re-sweeping on fresh origin/main"; sleep 30
done
echo "gave up after 3 push attempts" >&2
exit 1
