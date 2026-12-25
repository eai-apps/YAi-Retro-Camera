#!/usr/bin/env bash
for p in $(pgrep qemu-system); do sudo prlimit --pid $p --core=unlimited; done
adb shell wm size 540x1170; adb shell wm density 220
adb install -r -g "$(find apk -name 'YAi*.apk' | head -1)"
(adb shell -tt logcat > live.txt 2>/dev/null &)
adb shell am start -W -n com.eai.retrocamera/.MainActivity
sleep 14
for n in 1 2 3 4 5 6; do
  adb shell uiautomator dump /sdcard/u.xml; adb pull /sdcard/u.xml u.xml >/dev/null
  python3 - <<'P' && break
import re,subprocess,sys
x=open('u.xml').read()
m=re.search(r'"Начать"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"',x)
print('start button',m and m.groups())
if not m: print(re.findall(r'text="([^"]+)"',x)[:12]);sys.exit(1)
a,b,c,d=map(int,m.groups());subprocess.run(['adb','shell','input','tap',str((a+c)//2),str((b+d)//2)])
P
  sleep 5
done
for i in $(seq 1 14); do sleep 4; adb shell uiautomator dump /sdcard/u.xml >/dev/null 2>&1; if ! timeout 10 adb shell echo alive $i; then echo "EMULATOR DIED at $((i*4)) s"; break; fi; done
adb shell pidof com.eai.retrocamera || true
