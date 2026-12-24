#!/usr/bin/env bash
set -euo pipefail
script=${1:-scripts/smoke-ui.py}
mkdir -p smoke-output
# Same layout as a 1080x2340 phone, a quarter of the pixels for the software renderer.
adb shell wm size 540x1170; adb shell wm density 220
# The emulator's own launcher sometimes hangs and covers the app; our app is checked by its process and log.
adb shell settings put global hide_error_dialogs 1
adb install -r release-apk/YAi-Retro-Camera-beta.apk
helper=$(find ui-dump-helper release-apk -name '*Test*.apk' -o -name 'test-helper.apk' 2>/dev/null | head -1)
test -n "$helper" || helper=$(find ui-dump-helper -name '*.apk' -print -quit)
adb install -r "$helper"
trap 'timeout 20s adb logcat -d > smoke-output/logcat.txt || true' EXIT
adb logcat -G 8M || true
timeout 15s adb logcat -c || true
timeout 40s adb shell am start -W -n com.eai.retrocamera/.MainActivity
sleep 12
timeout 15s adb shell pidof com.eai.retrocamera
python3 -u "$script"
timeout 15s adb shell pidof com.eai.retrocamera
timeout 20s adb logcat -d > smoke-output/logcat.txt
if grep -E 'FATAL EXCEPTION|ANR in com.eai.retrocamera|JavascriptException|Unable to load script|ReanimatedError|WorkletsError' smoke-output/logcat.txt; then exit 1; fi
