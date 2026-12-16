#!/bin/sh
# Open the adjacent offline demo in a Chrome or Edge app window. No installation.
dir=$(cd "$(dirname "$0")" && pwd)
page="$dir/Tavi.html"
if [ ! -f "$page" ]; then
  echo "Extract the entire ZIP first, then open Start-Tavi.command."
  exit 1
fi
# Percent-encode the characters that would break a file URL.
url="file://$(printf '%s' "$page" | sed -e 's/%/%25/g' -e 's/ /%20/g' -e 's/#/%23/g' -e 's/?/%3F/g')"
for app in "Google Chrome" "Microsoft Edge" "Chromium"; do
  if open -Ra "$app" 2>/dev/null; then
    open -na "$app" --args --app="$url" --window-size=850,925
    exit 0
  fi
done
echo "Tavi needs desktop Chrome or Edge. Opening it in your default browser instead."
open "$page"
