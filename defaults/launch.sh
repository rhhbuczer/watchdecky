#!/usr/bin/env bash
# Opens a streaming service in a kiosk browser window.
#   launch.sh <service-id>   the address is read from services/<service-id>.url
#   launch.sh --setup        normal window with the illustrated setup guide (Chrome engine only)
set -u
umask 077
DIR="$(cd -- "$(dirname -- "$0")" && pwd)"
ID="${1:?service id required}"
[[ "$ID" == --setup || "$ID" =~ ^[a-z0-9][a-z0-9-]*$ ]] || { echo "Invalid service id" >&2; exit 1; }
[[ -e "$DIR/services/$ID.alias" ]] && ID="$(cat -- "$DIR/services/$ID.alias")" # an own site that is built in now
unset LD_PRELOAD LD_LIBRARY_PATH

ENGINE="$(cat -- "$DIR/engine" 2>/dev/null || echo chromium)"
[[ "$ID" == --setup ]] && ENGINE=chrome
SCALE="$(cat -- "$DIR/services/$ID.scale" 2>/dev/null || cat -- "$DIR/scale" 2>/dev/null || echo 1.5)"
VIEW="$(cat -- "$DIR/services/$ID.view" 2>/dev/null)"
[[ "$SCALE" =~ ^[0-9](\.[0-9]+)?$ ]] || SCALE=1.5
case "$ENGINE" in
  chrome) APP=com.google.Chrome ;;
  *) ENGINE=chromium; APP=io.github.ungoogled_software.ungoogled_chromium ;;
esac
PROFILE="$HOME/.var/app/$APP/watchdecky"

if [[ "$ID" == --setup ]]; then
  URL="file://$DIR/guide/setup.html"
else
  URL="$(head -n1 -- "$DIR/services/$ID.url")" || exit 1
  [[ "$URL" =~ ^https?:// ]] || { echo "Invalid address: $URL" >&2; exit 1; }
  # Show the controls guide once, then continue to the service.
  # Without gamepad control it is not needed, and pages for televisions use the d-pad their own way.
  PAGE=start
  if [[ "$VIEW" != tv ]] && ! grep -qs '"controls": false' -- "$DIR/services/$ID.site.json"; then
    [[ -e "$DIR/guide-seen-$ENGINE" ]] || PAGE=guide
    touch "$DIR/guide-seen-$ENGINE"
  fi
  BUTTONS="$(cat -- "$DIR/buttons" 2>/dev/null)"
  [[ "$BUTTONS" =~ ^[a-z0-9=\&]+$ ]] || BUTTONS=
  if [[ "$PAGE" == guide ]]; then # lets the guide hand its choice back to the plugin
    exec 3< <(exec python3 "$DIR/helper.py" listen "$DIR" 2>/dev/null)
    read -r -t 5 PORT TOKEN <&3 && BUTTONS+="&port=$PORT&token=$TOKEN"
    exec 3<&-
  fi
  NEXT="$(python3 -c 'import sys, urllib.parse as u; print(u.quote(sys.argv[1], safe=""))' "$URL")" &&
    URL="file://$DIR/guide/$PAGE.html?next=$NEXT&$BUTTONS"
fi

# One window at a time, in either browser: close the previous service, or Steam loses track of the new one.
RUNNING="--user-data-dir=$HOME/\.var/app/[A-Za-z_.]+/watchdecky( |\$)"
if pkill -TERM -f -- "$RUNNING"; then
  for _ in {1..30}; do pgrep -f -- "$RUNNING" >/dev/null || break; sleep 0.2; done
fi

# The extension gets access to exactly what this site needs, and only while it is open.
for FILE in manifest site; do
  FROM="$DIR/services/$ID.$FILE.json"
  [[ -e "$FROM" ]] || FROM="$DIR/$FILE.json"
  cp -- "$FROM" "$DIR/extension/$FILE.json" || exit 1
done
printf 'globalThis.watchDeckySite = %s;\n' "$(cat -- "$DIR/extension/site.json")" > "$DIR/extension/site.js"

mkdir -p "$PROFILE/Default"
chmod 700 "$PROFILE"
# First-run preferences: never offer to save passwords, no translation popups.
[[ -e "$PROFILE/Default/Preferences" ]] || cat > "$PROFILE/Default/Preferences" <<'JSON'
{"credentials_enable_service":false,"profile":{"password_manager_enabled":false},"translate":{"enabled":false},"extensions":{"ui":{"developer_mode":true}}}
JSON

CDM="$PROFILE/WidevineCdm"
ARGS=(--user-data-dir="$PROFILE" --no-first-run --no-default-browser-check --password-store=basic)
if [[ "$ENGINE" == chrome ]]; then
  # Keep Chrome on its bundled Widevine (the Flathub package does the same for the default profile).
  [[ -d "$CDM" ]] && rm -rf -- "$CDM"
  touch "$CDM"
else
  ARGS+=(--load-extension="$DIR/extension")
  # Chromium finds Widevine through a hint file. The module has to live inside the profile,
  # because that is the only folder Chromium passes on to its sandboxed processes.
  VERSION="$(cat -- "$DIR/widevine/VERSION" 2>/dev/null)"
  if [[ "$VERSION" =~ ^[0-9.]+$ && ! -d "$CDM/$VERSION" ]]; then
    rm -rf -- "$CDM"
    mkdir -p "$CDM"
    cp -r -- "$DIR/widevine/WidevineCdm" "$CDM/$VERSION" &&
      printf '{"LastBundledVersion":"%s","Path":"%s"}' "$VERSION" "$CDM/$VERSION" > "$CDM/latest-component-updated-widevine-cdm"
  fi
fi
# Games are streamed over WebRTC. ungoogled-chromium keeps that from connecting directly, so a game would load forever.
grep -qs '"kind": "game"' -- "$DIR/services/$ID.site.json" && ARGS+=(--webrtc-ip-handling-policy=default)
# Browsers do not take a gamepad press for a click and would block the windows it opens. Only where the site may lead anywhere.
grep -qs '"blockLinks": false' -- "$DIR/services/$ID.site.json" && ARGS+=(--disable-popup-blocking)
# Without this the browser shows a bar about the "debugging" that a real click on "Skip" takes.
[[ "$ID" == youtube ]] && ARGS+=(--silent-debugger-extension-api)
# Asks for the page that tablets or televisions get, by naming such a device. The browser version stays the real one.
if [[ -n "$VIEW" ]]; then
  MAJOR="$(LC_ALL=C flatpak info "$APP" 2>/dev/null | sed -nE 's/^ *Version: *([0-9]+)\..*/\1/p' | head -n1)"
  CHROME="AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${MAJOR:-140}.0.0.0"
  case "$VIEW" in
    tablet) ARGS+=(--touch-events=enabled "--user-agent=Mozilla/5.0 (Linux; Android 10; K) $CHROME Safari/537.36") ;;
    tv) ARGS+=("--user-agent=Mozilla/5.0 (SMART-TV; Linux; Tizen 6.0) $CHROME TV Safari/537.36") ;;
  esac
fi
[[ "$ID" == --setup ]] || ARGS+=(--ozone-platform=x11 --kiosk --force-device-scale-factor="$SCALE")

# /run/udev: without it the sandboxed browser cannot see gamepads.
exec flatpak run --arch="$(uname -m)" --filesystem=/run/udev:ro --filesystem="$DIR:ro" \
  --nofilesystem=xdg-desktop --nofilesystem=xdg-download "$APP" "${ARGS[@]}" "$URL"
