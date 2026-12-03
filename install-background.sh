#!/bin/zsh
# Runs Bright Career's search every 30 minutes, even with Obsidian closed.
# It only searches while the plugin's search window is on, and steps aside while Obsidian is open.
# Usage: zsh install-background.sh <vault folder>    Remove: zsh install-background.sh --remove
LABEL=com.brightcareer.search
PL=~/Library/LaunchAgents/$LABEL.plist
if [[ "$1" == "--remove" ]]; then
  launchctl bootout gui/$(id -u) $PL 2>/dev/null; rm -f $PL; echo "Background search removed."; exit 0
fi
VAULT=${1:?Usage: zsh install-background.sh <vault folder>}
VAULT=${VAULT%/}
RUNNER="$VAULT/${BK_CONFIG:-.obsidian}/plugins/bright-career/career-run.mjs"
NODE=$(command -v node)
[[ -f "$RUNNER" ]] || { echo "Can't find $RUNNER. Install the plugin first."; exit 1; }
[[ -n "$NODE" ]] || { echo "Node isn't installed."; exit 1; }
mkdir -p ~/Library/LaunchAgents ~/Library/Logs
cat > $PL <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
 <key>Label</key><string>$LABEL</string>
 <key>ProgramArguments</key><array><string>$NODE</string><string>$RUNNER</string><string>$VAULT</string></array>
 <key>StartInterval</key><integer>1800</integer>
 <key>RunAtLoad</key><true/>
 <key>StandardOutPath</key><string>$HOME/Library/Logs/bright-career.log</string>
 <key>StandardErrorPath</key><string>$HOME/Library/Logs/bright-career.log</string>
</dict></plist>
PLIST
launchctl bootout gui/$(id -u) $PL 2>/dev/null
launchctl bootstrap gui/$(id -u) $PL && echo "Background search on: every 30 min. Log: ~/Library/Logs/bright-career.log"
sleep 5; tail -2 ~/Library/Logs/bright-career.log 2>/dev/null
