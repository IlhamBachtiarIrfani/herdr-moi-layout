#!/bin/sh
# Installs the Moi pack into Herdr: the layout, its mods, the keys, and the programs the mods run.
# Safe to run again. Run it from a clone of the repo, or from ~/.config/herdr-app itself.
#
#   sh install.sh
#
# HERDR_APP_HOME picks another Herdr home (default ~/.config/herdr-app).
# AGENT_USAGE_BIN picks where usagebar goes (default ~/.local/bin/usagebar).
set -eu

here=$(cd "$(dirname "$0")" && pwd -P)
dest=${HERDR_APP_HOME:-$HOME/.config/herdr-app}
mkdir -p "$dest/mods" "$dest/layouts"
dest=$(cd "$dest" && pwd -P)
backup="$dest/backup-moi-$(date +%Y%m%d-%H%M%S)"
say() { printf '%s\n' "$*"; }
keep() { # keep: moves a file or folder that's about to be replaced into the backup folder
  mkdir -p "$backup/$(dirname "$1")"
  cp -R "$dest/$1" "$backup/$1"
}

# 1. The layout and its mods. A mod you already have is backed up first if it differs.
#    Its built helpers (bin/) and its local.json stay.
if [ "$here" != "$dest" ]; then
  for f in layouts/moi-layout.json layouts/moi-layout.svg; do
    if [ -e "$dest/$f" ] && ! cmp -s "$here/$f" "$dest/$f"; then keep "$f"; fi
    cp "$here/$f" "$dest/$f"
  done
  for m in "$here"/mods/*/; do
    m=$(basename "$m")
    if [ -d "$dest/mods/$m" ] && ! diff -rq -x bin -x local.json -x '*.d.ts' -x jsconfig.json \
        "$here/mods/$m" "$dest/mods/$m" >/dev/null 2>&1; then keep "mods/$m"; fi
    mkdir -p "$dest/mods/$m"
    rsync -a --delete --exclude /bin/ --exclude /local.json --exclude gpui-kit.d.ts --exclude herdr.d.ts \
      --exclude jsconfig.json "$here/mods/$m/" "$dest/mods/$m/"
  done
  say "Copied the layout and $(ls -d "$here"/mods/*/ | wc -l | tr -d ' ') mods into $dest."
  [ -d "$backup" ] && say "What they replaced is in $backup."
fi

# 2. Keys: adds the pack's keys you don't have yet. A key you already use is left alone and listed.
if [ -f "$dest/keys.json" ]; then
  python3 - "$here/tools/keys.json" "$dest/keys.json" <<'EOF'
import json, sys
pack, path = json.load(open(sys.argv[1])), sys.argv[2]
mine = json.load(open(path))
added, kept = 0, []
for section, keys in pack.items():
    have = mine.setdefault(section, {})
    for key, action in keys.items():
        if key not in have: have[key] = action; added += 1
        elif have[key] != action: kept.append(f"{section} {key} (yours: {have[key]}, pack: {action})")
if added:
    open(path, "w").write(json.dumps(mine, indent=2) + "\n")
print(f"Keys: added {added}." + ("".join(f"\n  kept yours: {k}" for k in kept)))
EOF
else
  say "Keys: no keys.json yet. Start Herdr once, then run this again to add the pack's keys."
fi

# 3. usagebar, for the usage meters: senna-lang/herdr-agent-usage v0.5.32, checked against its
#    published SHA256SUMS. An existing usagebar is kept.
bin=${AGENT_USAGE_BIN:-$HOME/.local/bin/usagebar}
if [ -x "$bin" ]; then
  say "usagebar: using $bin."
else
  case "$(uname -s)-$(uname -m)" in
    Darwin-arm64) asset=usagebar-darwin-arm64 sum=66ec942c5024ebebe7e6b17dc9e5fdfe87961df4999f6406c9b716b326fb8793 ;;
    Darwin-x86_64) asset=usagebar-darwin-amd64 sum=415082fdd36c37a9586a698c64d674311b65011416ac7cf23af9f48ba214be49 ;;
    Linux-x86_64) asset=usagebar-linux-amd64 sum=241328641a09596411e1d2cdb208e8a36b0548a47ff690485983a3ac0f2ece8e ;;
    Linux-aarch64|Linux-arm64) asset=usagebar-linux-arm64 sum=854a6dac9f7c351cc03461368504d6e7f109a6792ec446d2a3b77b63f2f768fa ;;
    *) asset= sum= ;;
  esac
  if [ -z "$asset" ]; then
    say "usagebar: no build for $(uname -s) $(uname -m); the usage meters stay empty."
  else
    tmp=$(mktemp)
    curl -fsSL -o "$tmp" "https://github.com/senna-lang/herdr-agent-usage/releases/download/v0.5.32/$asset"
    if [ "$(shasum -a 256 "$tmp" | cut -d' ' -f1)" = "$sum" ]; then
      mkdir -p "$(dirname "$bin")" && mv "$tmp" "$bin" && chmod +x "$bin"
      say "usagebar: installed v0.5.32 at $bin."
    else
      rm -f "$tmp"; say "usagebar: the download didn't match its checksum, so it wasn't installed."
    fi
  fi
fi

# 4. The pull request and issue helpers, built from the Go source in each mod.
if command -v go >/dev/null 2>&1; then
  for pair in branch-pr:herdr-pr branch-issue:herdr-linear; do
    m=${pair%%:*} out=${pair#*:}
    (cd "$dest/mods/$m/helper" && go build -o "../bin/$out" .) && say "Built $m's helper."
  done
else
  say "Go isn't installed: Pull requests and issues stay empty until you install Go 1.23+ and run this again."
fi
command -v gh >/dev/null 2>&1 || say "gh isn't installed: Pull requests and issues need it (and 'gh auth login')."

# 5. File icons from Flow Icons, if you own it and it's installed in VS Code or Cursor.
if ls "$HOME"/.*/extensions/thang-nm.flow-icons-* >/dev/null 2>&1; then
  HERDR_APP_HOME=$dest python3 "$here/tools/flow-icons.py" dim && say "Built file icons from Flow Icons."
else
  say "Flow Icons not found: the panels use their own file icons."
fi

# 6. Check every mod loads.
if command -v herdr-app >/dev/null 2>&1; then
  failed=0
  for m in "$here"/mods/*/; do
    herdr-app check "$dest/mods/$(basename "$m")" >/dev/null 2>&1 || { say "Check failed: $(basename "$m")"; failed=1; }
  done
  [ $failed = 0 ] && say "Every mod passed herdr-app check."
fi
say "Done. Pick Moi in Herdr's Settings > Look."
