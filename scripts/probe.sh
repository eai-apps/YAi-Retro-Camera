#!/usr/bin/env bash
adb shell wm size 540x1170; adb shell wm density 220
adb install -r -g "$(find apk -name 'YAi*.apk' | head -1)"
(adb shell -tt logcat > live.txt 2>/dev/null &)
adb shell am start -W -n com.eai.retrocamera/.MainActivity
sleep 14
adb shell uiautomator dump /sdcard/u.xml >/dev/null; adb pull /sdcard/u.xml u.xml
python3 - <<'P'
import re,subprocess
x=open('u.xml').read()
m=re.search(r'"Начать"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"',x)
print('start button',m and m.groups())
a,b,c,d=map(int,m.groups());subprocess.run(['adb','shell','input','tap',str((a+c)//2),str((b+d)//2)])
P
for i in $(seq 1 12); do sleep 3; if ! timeout 10 adb shell echo alive $i; then echo "EMULATOR DIED at $((i*3)) s"; break; fi; done
adb shell pidof com.eai.retrocamera || true
