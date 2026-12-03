#!/bin/zsh
# Install Bright Career into an Obsidian vault on a Mac (or Linux).
# One line, in Terminal:
#   curl -fsSL https://raw.githubusercontent.com/RobinsonArgo/Bright-Career/main/install.sh | zsh
# Or double-click "Install Bright Career.command".
# It downloads the latest release from GitHub, puts it in the vault you pick, turns it on,
# and, if you use BRAT, adds it to BRAT so it updates itself.
# Answers can be preset for scripts: BK_VAULT=/path/to/vault BK_YES=1.
set -e
REPO="${BK_REPO:-RobinsonArgo/Bright-Career}"
ID="bright-career"
BASE="${BK_RELEASE_URL:-https://github.com/$REPO/releases/latest/download}"

ask() { # ask "question" default -> REPLY
  if [[ -n "$BK_YES" ]]; then REPLY="$2"; return; fi
  print -n "$1 "
  if [[ -r /dev/tty ]]; then read -r REPLY < /dev/tty; else read -r REPLY; fi
  [[ -z "$REPLY" ]] && REPLY="$2"
  return 0
}

print "\nBright Career: internships and jobs that fit you, in Obsidian\n"

# 1. Find the vault
VAULT="$BK_VAULT"
if [[ -z "$VAULT" ]]; then
  CONF="$HOME/Library/Application Support/obsidian/obsidian.json"
  [[ -f "$CONF" ]] || CONF="$HOME/.config/obsidian/obsidian.json"
  VAULTS=()
  if [[ -f "$CONF" ]]; then
    # every "path":"..." in Obsidian's list of vaults
    VAULTS=("${(@f)$(grep -o '"path":"[^"]*"' "$CONF" | sed 's/"path":"//; s/"$//' | sed 's/\\\//\//g')}")
  fi
  VAULTS=(${VAULTS:#})
  if (( ${#VAULTS} == 0 )); then
    ask "Drag your vault folder into this window (or type its path), then press Return:" ""
    VAULT="${REPLY//\\ / }"; VAULT="${VAULT%% }"; VAULT="${VAULT#\'}"; VAULT="${VAULT%\'}"
  elif (( ${#VAULTS} == 1 )); then
    VAULT="${VAULTS[1]}"
  else
    print "Your Obsidian vaults:"
    for i in {1..${#VAULTS}}; do print "  $i. ${VAULTS[$i]}"; done
    ask "Which one? [1]" "1"
    VAULT="${VAULTS[$REPLY]}"
  fi
fi
[[ -d "$VAULT" ]] || { print "Couldn't find the vault folder: $VAULT"; exit 1; }
print "✓ Vault: $VAULT"

# Bright Career is an add-on to Argo-Link: it only runs in a vault Argo-Link set up.
if [[ ! -f "$VAULT/.claude/scripts/install.json" && ! -f "$VAULT/.codex/scripts/install.json" && ! -f "$VAULT/.claude/argo-link.json" && ! -f "$VAULT/.codex/argo-link.json" ]]; then
  print "Bright Career works with Argo-Link, and this vault doesn't have it yet."
  print "Install Argo-Link first (github.com/RobinsonArgo/Argo-Link), then run this again."
  exit 1
fi

# 2. Obsidian rewrites its plugin list when it quits, so it has to be closed while we change it
if [[ -z "$BK_YES" ]] && pgrep -x Obsidian >/dev/null 2>&1; then
  print "Obsidian is open. Quit it (Cmd+Q)."
  while pgrep -x Obsidian >/dev/null 2>&1; do sleep 1; done
fi

# 3. Download the latest release
CFG="$VAULT/.obsidian"
DIR="$CFG/plugins/$ID"
mkdir -p "$DIR"
for f in main.js manifest.json styles.css career-run.mjs; do
  curl -fsSL -o "$DIR/$f" "$BASE/$f" || { print "Couldn't download $f from github.com/$REPO. Check your internet and try again."; exit 1; }
done
VER="$(sed -n 's/.*"version": *"\([^"]*\)".*/\1/p' "$DIR/manifest.json" | head -1)"
print "✓ Downloaded Bright Career $VER"

# 4. Turn it on
LIST="$CFG/community-plugins.json"
if [[ ! -s "$LIST" ]]; then
  print '[\n  "bright-career"\n]' > "$LIST"
elif ! grep -q "\"$ID\"" "$LIST"; then
  perl -0pi -e 's/\[\s*\]/["bright-career"]/s or s/\s*\]\s*$/,\n  "bright-career"\n]\n/s' "$LIST"
fi
print "✓ Turned on"

# 5. Updates through BRAT, if it's installed
BRAT="$CFG/plugins/obsidian42-brat/data.json"
if [[ -f "$BRAT" ]] && ! grep -q "$REPO" "$BRAT"; then
  perl -0pi -e 's/("pluginList"\s*:\s*\[)\s*\]/$1"'"${REPO//\//\\/}"'"]/s or s/("pluginList"\s*:\s*\[)/$1"'"${REPO//\//\\/}"'",/s' "$BRAT"
  print "✓ Added to BRAT, so it updates itself when Obsidian starts"
elif [[ ! -f "$BRAT" ]]; then
  print "  To get updates: run this installer again, or install BRAT and add $REPO."
fi

# 6. Optional: keep searching while Obsidian is closed (Mac)
if [[ "$(uname)" == "Darwin" ]]; then
  ask "Keep searching every 30 min even when Obsidian is closed? It only searches while you've turned searching on. [y/N]" "n"
  if [[ "$REPLY" == [yY]* ]]; then
    curl -fsSL -o "$DIR/install-background.sh" "https://raw.githubusercontent.com/$REPO/main/install-background.sh" && zsh "$DIR/install-background.sh" "$VAULT" && print "✓ Background search set up"
  fi
fi

print "\nDone. Open Obsidian and click the briefcase icon (or Cmd+P → \"Bright Career: Open\")."
print "If plugins are off: Settings → Community plugins → Turn on community plugins.\n"
