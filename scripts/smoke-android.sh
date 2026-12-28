#!/usr/bin/env bash
set -euo pipefail
script=${1:-scripts/smoke-ui.py}
# Evidence of a failed first attempt must survive the second one.
if [ -e smoke-output/last-state.png ]; then for f in last-state.png last-state.xml logcat.txt logcat-live.txt; do mv "smoke-output/$f" "smoke-output/first-$f" || true; done; fi
mkdir -p smoke-output
# Same layout as a 1080x2340 phone, a quarter of the pixels for the software renderer.
adb shell wm size 540x1170; adb shell wm density 220
# The emulator's own launcher sometimes hangs and covers the app; our app is checked by its process and log.
adb shell settings put global hide_error_dialogs 1
adb install -r release-apk/YAi-Retro-Camera-beta.apk
helper=$(find ui-dump-helper release-apk -name '*Test*.apk' -o -name 'test-helper.apk' 2>/dev/null | head -1)
test -n "$helper" || helper=$(find ui-dump-helper -name '*.apk' -print -quit)
adb install -r "$helper"
trap 'code=$?; timeout 20s adb logcat -d > smoke-output/logcat.txt || true; [ -s smoke-output/logcat.txt ] || cp smoke-output/logcat-live.txt smoke-output/logcat.txt || true; if [ $code != 0 ]; then echo "== cause"; grep -E " (W|E) (ReactNativeJS|RetroExport)|ExportException|E AndroidRuntime|Codec.*rror|lowmemorykiller.*retrocamera" smoke-output/logcat.txt | tail -60 | cut -c1-300; echo "== crash"; grep -E " F (libc|DEBUG) |Fatal signal|am_crash|Process com\.eai\.retrocamera.*has died|Force finishing.*retrocamera|lowmemorykiller|Abort message| #[0-9]+ pc " smoke-output/logcat.txt | tail -70 | cut -c1-260; fi' EXIT
adb logcat -G 8M || true
timeout 15s adb logcat -c || true
# If the emulator itself dies, this copy is the only witness.
(adb logcat > smoke-output/logcat-live.txt 2>/dev/null &) || true
timeout 40s adb shell am start -W -n com.eai.retrocamera/.MainActivity
sleep 12
timeout 15s adb shell pidof com.eai.retrocamera
python3 -u "$script"
timeout 15s adb shell pidof com.eai.retrocamera
timeout 20s adb logcat -d > smoke-output/logcat.txt
if grep -E 'FATAL EXCEPTION|ANR in com.eai.retrocamera|JavascriptException|Unable to load script|ReanimatedError|WorkletsError' smoke-output/logcat.txt; then exit 1; fi
