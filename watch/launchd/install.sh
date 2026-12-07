#!/bin/bash
# Install / refresh the OpenRent residential runner as a per-user LaunchAgent (every 3 h + at load).
# Remove: launchctl bootout gui/$(id -u)/app.dawnstudio.openrent-sweep && rm ~/Library/LaunchAgents/app.dawnstudio.openrent-sweep.plist
set -euo pipefail
LABEL=app.dawnstudio.openrent-sweep
RUNNER_DIR="${OPENRENT_RUNNER_DIR:-$HOME/.local/share/openrent-runner}"
SCRIPT="$RUNNER_DIR/watch/run-local.sh"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
[ -d "$RUNNER_DIR/.git" ] || git clone -q git@github-hectorchanht:hectorchanht/openrent.git "$RUNNER_DIR"
cat > "$PLIST" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key><array><string>/bin/bash</string><string>$SCRIPT</string></array>
  <key>StartInterval</key><integer>10800</integer>
  <key>RunAtLoad</key><true/>
  <key>StandardOutPath</key><string>$HOME/Library/Logs/openrent-sweep.log</string>
  <key>StandardErrorPath</key><string>$HOME/Library/Logs/openrent-sweep.log</string>
</dict></plist>
EOF
launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$PLIST"
echo "installed $LABEL → $SCRIPT (log ~/Library/Logs/openrent-sweep.log)"
