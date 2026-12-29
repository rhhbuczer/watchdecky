#!/usr/bin/env bash
# Installs WatchDecky into Decky Loader. Run it in Desktop Mode: double-click it, or `bash install.sh`.
set -u
cd -- "$(dirname -- "$0")" || exit 1

# Started without a terminal: open one, because sudo has to ask for the password.
if [[ ! -t 0 && -z "${WATCHDECKY_TERMINAL:-}" ]]; then
  export WATCHDECKY_TERMINAL=1
  for t in konsole ptyxis gnome-terminal xterm; do
    command -v "$t" >/dev/null || continue
    case "$t" in ptyxis | gnome-terminal) exec "$t" -- bash "$PWD/install.sh" ;; *) exec "$t" -e bash "$PWD/install.sh" ;; esac
  done
fi

finish() { echo; [[ -t 0 ]] && read -rp "Press Enter to close. " _; exit "$1"; }
stop() { echo; echo "WatchDecky was NOT installed: $1"; finish 1; }

[[ $EUID -ne 0 ]] || stop "please run this without sudo. It asks for your password when it needs it."
ZIP="$PWD/WatchDecky.zip"
PLUGINS="$HOME/homebrew/plugins"
[[ -f "$ZIP" ]] || stop "WatchDecky.zip is missing. Extract the whole archive first and run install.sh from the extracted folder."
[[ -d "$PLUGINS" ]] || stop "Decky Loader was not found. Install it first: https://decky.xyz"
[[ "$(sha256sum "$ZIP" | cut -d' ' -f1)" == "$(cut -d' ' -f1 WatchDecky.zip.sha256 2>/dev/null)" ]] ||
  stop "WatchDecky.zip is damaged. Download the installer again."

TMP="$(mktemp -d)" || stop "could not create a temporary folder."
trap '[[ -n "$TMP" ]] && rm -rf -- "$TMP"' EXIT
python3 -c 'import sys, zipfile; zipfile.ZipFile(sys.argv[1]).extractall(sys.argv[2])' "$ZIP" "$TMP" &&
  [[ -f "$TMP/WatchDecky/plugin.json" ]] || stop "could not unpack WatchDecky.zip."

echo "Installing WatchDecky into Decky Loader."
if [[ "$(passwd -S 2>/dev/null | cut -d' ' -f2)" == NP ]]; then
  stop "your account has no password yet. Open a terminal, run: passwd   choose a password, then start this again."
fi
echo "Decky's plugin folder belongs to the system, so please enter your password. Nothing shows while you type."
sudo -v || stop "the password was not accepted."

# Former names of this plugin. Their settings and sign-ins are taken over at the first start.
for old in "VOD-Pad" "WatchDeck" "WatchDecky"; do
  sudo rm -rf -- "${PLUGINS:?}/$old" || stop "could not replace $old."
done
# The same ownership Decky itself sets: the files belong to you, the folder and plugin.json to root.
sudo cp -r -- "$TMP/WatchDecky" "$PLUGINS/WatchDecky" &&
  sudo chown -R "$(id -u):$(id -g)" "$PLUGINS/WatchDecky" &&
  sudo chmod -R u=rwX,go=rX "$PLUGINS/WatchDecky" &&
  sudo chown root:root "$PLUGINS/WatchDecky" "$PLUGINS/WatchDecky/plugin.json" || stop "could not copy the files."
sudo systemctl restart plugin_loader.service || stop "the files are in place, but Decky did not restart. Restart your device."

echo
echo "Done. Go to Game Mode, open the quick access menu (...), then Decky, then WatchDecky."
finish 0
