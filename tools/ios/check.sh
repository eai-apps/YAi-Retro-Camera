#!/bin/bash
# Film road, app and watch inside simulators. usage: check.sh <YAiRetroCamera.app> <output folder>
set -uo pipefail
app=$1 out=$2 id=com.eai.retrocamera failed=0
mkdir -p "$out"
note() { echo "$1" | tee -a "$out/result.txt"; }
read -r type system major <<< "$(python3 tools/ios/pick.py iOS '^iPhone (17|18)( Pro)?$')"
phone=$(xcrun simctl create YAiPhone "$type" "$system") || { note "FAILED no iPhone simulator"; exit 1; }
read -r type system _ <<< "$(python3 tools/ios/pick.py iOS '^iPad (Air|Pro) 11')"
pad=$(xcrun simctl create YAiPad "$type" "$system") || { note "FAILED no iPad simulator"; exit 1; }
# The owner's phone speaks Russian; the app has to find that out by itself.
russian() { xcrun simctl spawn "$1" defaults write "Apple Global Domain" AppleLanguages -array ru-RU; xcrun simctl spawn "$1" defaults write "Apple Global Domain" AppleLocale -string ru_RU; }
xcrun simctl boot "$phone"; xcrun simctl bootstatus "$phone" -b > /dev/null; russian "$phone"
# What the system asks, in four languages.
for lang in ru de en uk; do for key in NSCameraUsageDescription NSMicrophoneUsageDescription NSPhotoLibraryAddUsageDescription NSLocationWhenInUseUsageDescription NSMotionUsageDescription; do
  echo "$lang $(plutil -extract $key raw -o - "$app/$lang.lproj/InfoPlist.strings")" >> "$out/asks.txt" || { note "FAILED permission text $lang $key"; failed=1; }
done; done; cat "$out/asks.txt"
# 1. Film road with the real Swift files.
target="arm64-apple-ios$major.0-simulator"
(cd modules/retro-export/ios && xcrun --sdk iphonesimulator swiftc -O -suppress-warnings -target "$target" -o /tmp/film RetroError.swift FilmShaderSource.swift RunningTitle.swift FilmCompositor.swift Portrait.swift AudioTools.swift MediaFiles.swift PairPainter.swift PairCompositor.swift DuoTape.swift SceneGuess.swift TunePlayer.swift EyeFinder.swift VideoExporter.swift ../../../tools/ios/film/main.swift) || { note "FAILED film test does not compile"; exit 1; }
xcrun simctl spawn "$phone" /tmp/film "$PWD" 2>&1 | tee "$out/film.txt"
grep -q "iPhone film road works" "$out/film.txt" && note "ok film road" || { note "FAILED film road"; failed=1; }
pairs=$(find ~/Library/Developer/CoreSimulator/Devices/"$phone"/data -type d -name retro_sessions | head -1)
for f in "$pairs"/pair-*.jpg; do sips -s format png "$f" --out "$out/$(basename "$f" .jpg).png" > /dev/null; done
# Every camera of the shelf through Metal, next to the pictures of the Android engine.
node tools/ios/cameras.cjs > /tmp/cameras.json; node tools/ios/light.cjs /tmp/light
(cd modules/retro-export/ios && xcrun --sdk macosx swiftc -O -suppress-warnings -o /tmp/engine RetroError.swift FilmShaderSource.swift RunningTitle.swift FilmCompositor.swift Portrait.swift AudioTools.swift PairPainter.swift PairCompositor.swift DuoTape.swift SceneGuess.swift EyeFinder.swift ../../../tools/ios/Looks.swift ../../../tools/ios/main.swift) && /tmp/engine /tmp/engine-out "$PWD" /tmp/cameras.json /tmp/light > "$out/engine.txt" 2>&1 && note "ok all cameras" || { note "FAILED cameras"; tail -5 "$out/engine.txt"; failed=1; }
cp /tmp/engine-out/cameras.png /tmp/engine-out/light.png /tmp/engine-out/cine-*.png "$out/"
films=$(find ~/Library/Developer/CoreSimulator/Devices/"$phone"/data -type d -name retro_sessions | head -1)
# 2. The app itself, walked through by a robot.
walk() { # device, folder, flow
  mkdir -p "$out/$2"
  xcrun simctl install "$1" "$app" || { note "FAILED install $2"; failed=1; return; }
  for right in camera microphone photos-add location; do xcrun simctl privacy "$1" grant $right $id; done
  python3 tools/ios/fixtures.py "$films" "$(xcrun simctl get_app_container "$1" $id data)" || failed=1
  local flow="$PWD/tools/ios/flows/$3.yaml" start=/tmp/start-$2-$3; touch "$start"
  local good=1
  for attempt in 1 2; do
    (cd "$out/$2" && maestro --device "$1" test "$flow") > "$out/$2-$3.txt" 2>&1; good=$?
    # The robot itself sometimes fails to start or sees nothing on a slow Mac: only then once more.
    [ $good != 0 ] && [ $attempt = 1 ] && { grep -q "driver not ready" "$out/$2-$3.txt" || [ "$(grep -c COMPLETED "$out/$2-$3.txt")" -le 1 ]; } && echo "second try: $2 $3" || break
  done
  grep -v "^[[:space:]]*at " "$out/$2-$3.txt" | tail -60
  if [ $good = 0 ]; then note "ok $2 $3"; else note "FAILED $2 $3"; failed=1; fi
  xcrun simctl io "$1" screenshot "$out/$2/last-$3.png" > /dev/null 2>&1
  # Maestro keeps its pictures in a folder of its own.
  find ~/.maestro/tests -name '?-*.png' -newer "$start" -exec cp {} "$out/$2/" \;
}
# Double tap and two fingers on the prints that the walk "album" has left there.
fingers() { # device, folder
  rm -rf /tmp/fingers /tmp/fingers-*.png; mkdir -p /tmp/fingers; cp tools/ios/fingers/Fingers.swift /tmp/fingers/
  # The robot may leave the app in a state the system test cannot end by itself.
  xcrun simctl terminate "$1" $id > /dev/null 2>&1; sleep 3
  ruby tools/ios/fingers/make-project.rb /tmp/fingers && xcodebuild test -project /tmp/fingers/Fingers.xcodeproj -scheme Fingers -parallel-testing-enabled NO -retry-tests-on-failure -test-iterations 3 -destination "id=$1" -derivedDataPath /tmp/fingersbuild > "$out/fingers-$2.txt" 2>&1 \
    && note "ok $2 fingers" || { note "FAILED $2 fingers"; grep -A60 "error:" "$out/fingers-$2.txt" | head -90; failed=1; }
  for f in /tmp/fingers-*.png; do [ -f "$f" ] && cp "$f" "$out/$2/$(basename "$f")"; done
}
# What the walk "edit" has left in the settings: the little picture and the keys beside the frame really did something.
swapped() { # device, folder
  python3 -c "import json,sys;d=json.load(open(sys.argv[1]));print('two cameras:',d['duo'],'tune:',d['tune']);sys.exit(not(d['duo']['swapped'] and not d['duo']['on'] and d['duo']['corner']!=1 and d['tune']['music']))" \
    "$(xcrun simctl get_app_container "$1" $id data)/Library/Application Support/retro_sessions/settings.json" && note "ok $2 two cameras and tune" || { note "FAILED $2 two cameras and tune"; failed=1; }
}
# What the walk "eight" has left: a favourite, a recent camera, the little window where the finger put it.
eighth() { # device, folder
  python3 -c "import json,sys;d=json.load(open(sys.argv[1]));print('favorites:',d['favorites'],'recent:',d['recent'],'duo:',d['duo']);sys.exit(not('film-8' in d['favorites'] and 'film-8' in d['recent'] and d['duo']['corner']>=100))" \
    "$(xcrun simctl get_app_container "$1" $id data)/Library/Application Support/retro_sessions/settings.json" && note "ok $2 favourites and dragged window" || { note "FAILED $2 favourites and dragged window"; failed=1; }
}
# The words for ChatGPT and Gemini must wait in the clipboard after the test "fingers" has opened the sheet.
words() { xcrun simctl pbpaste "$1" > "$out/clipboard-$2.txt"; [ "$(wc -c < "$out/clipboard-$2.txt")" -gt 100 ] && note "ok $2 words in the clipboard" || { note "FAILED $2 clipboard"; failed=1; }; }
# Short run: only the newest walkthrough and the engine, to see a slip within half an hour.
if [ "${QUICK:-}" = true ]; then walk "$phone" phone edit; swapped "$phone" phone; fingers "$phone" phone; words "$phone" phone; cat "$out/result.txt"; exit $failed; fi
walk "$phone" phone walk
walk "$phone" phone new
walk "$phone" phone album
walk "$phone" phone edit
swapped "$phone" phone
fingers "$phone" phone
words "$phone" phone
walk "$phone" phone eight
eighth "$phone" phone
# The same app on a German phone: the system language and the question about the camera.
python3 tools/ios/fixtures.py "$films" "$(xcrun simctl get_app_container "$phone" $id data)"; xcrun simctl privacy "$phone" reset all $id
xcrun simctl launch --terminate-running-process "$phone" $id -AppleLanguages "(de)" -AppleLocale de_DE; sleep 12; xcrun simctl io "$phone" screenshot "$out/phone/german.png"
# Two booted devices are too much for the free Mac.
xcrun simctl shutdown "$phone"
xcrun simctl boot "$pad"; xcrun simctl bootstatus "$pad" -b > /dev/null; russian "$pad"
walk "$pad" pad walk
walk "$pad" pad new
walk "$pad" pad album
walk "$pad" pad edit
swapped "$pad" pad
fingers "$pad" pad
words "$pad" pad
walk "$pad" pad eight
eighth "$pad" pad
walk "$pad" pad lying
xcrun simctl shutdown "$pad"
# 3. The watch: how it looks, and one real press that travels to the iPhone and back.
if [ -d "$app/Watch/YAiWatch.app" ]; then
  read -r type system _ <<< "$(python3 tools/ios/pick.py watchOS '^Apple Watch Series .*46mm')"
  watch=$(xcrun simctl create YAiWatchSim "$type" "$system")
  pair=$(xcrun simctl pair "$watch" "$phone")
  xcrun simctl boot "$phone"; xcrun simctl boot "$watch"; xcrun simctl pair_activate "$pair" || true; xcrun simctl bootstatus "$phone" -b > /dev/null; xcrun simctl bootstatus "$watch" -b > /dev/null
  xcrun simctl install "$watch" "$app/Watch/YAiWatch.app" && note "ok watch installed" || { note "FAILED watch install"; failed=1; }
  for extra in "" "-rolling"; do
    xcrun simctl launch --terminate-running-process "$watch" $id.watchkitapp -demo $extra; sleep 8
    xcrun simctl io "$watch" screenshot "$out/watch$extra.png"
  done
  xcrun simctl launch --terminate-running-process "$phone" $id; sleep 15
  xcrun simctl launch --terminate-running-process "$watch" $id.watchkitapp -press timer; sleep 40; xcrun simctl list pairs
  xcrun simctl io "$watch" screenshot "$out/watch-live.png"; xcrun simctl io "$phone" screenshot "$out/phone-after-watch.png"
  data=$(xcrun simctl get_app_container "$phone" $id data)
  python3 -c "import json,sys;t=json.load(open(sys.argv[1]))['timer'];print('timer on the iPhone after a press on the watch:',t);sys.exit(t!=3)" "$data/Library/Application Support/retro_sessions/settings.json" && note "ok watch press reached the iPhone" || note "NOT PROVEN watch press did not reach the iPhone in the simulator"
else note "FAILED no watch app inside"; failed=1; fi
cat "$out/result.txt"
exit $failed
