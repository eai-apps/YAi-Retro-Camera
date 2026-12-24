#!/usr/bin/env bash
# Emulator screenshots of the last run: branch ci-shots, one folder per device.
set -euo pipefail
sudo apt-get install -y -qq webp >/dev/null 2>&1 || true
export GIT_AUTHOR_NAME='github-actions[bot]' GIT_COMMITTER_NAME='github-actions[bot]' GIT_AUTHOR_EMAIL='41898282+github-actions[bot]@users.noreply.github.com' GIT_COMMITTER_EMAIL='41898282+github-actions[bot]@users.noreply.github.com'
url="https://x-access-token:${GH_TOKEN}@github.com/${GITHUB_REPOSITORY}"
for attempt in 1 2 3 4; do
  rm -rf shots
  git clone -q --depth 1 --branch ci-shots "$url" shots 2>/dev/null || { git init -q -b ci-shots shots; git -C shots remote add origin "$url"; }
  rm -rf "shots/$1"; mkdir -p "shots/$1"
  for f in smoke-output/*.png; do cwebp -quiet -q 82 "$f" -o "shots/$1/$(basename "$f" .png).webp" || cp "$f" "shots/$1/"; done
  for f in smoke-output/Pictures/*.jpg; do [ -f "$f" ] && cwebp -quiet -q 85 -resize 1200 0 "$f" -o "shots/$1/photo-$(basename "$f" .jpg).webp" || true; done
  for f in smoke-output/Movies/*.mp4; do [ -f "$f" ] && cp "$f" "shots/$1/film.mp4" || true; done
  pid=$(grep -m1 'Running "main"' smoke-output/logcat.txt | awk '{print $3}') || true
  awk -v p="${pid:-0}" '$3==p' smoke-output/logcat.txt 2>/dev/null | grep -v 'invokeOnAverage\|Skipped\|Davey\|updateAndRelease' | cut -c1-300 | tail -n 5000 > "shots/$1/logcat.txt" || true
  git -C shots add -A; git -C shots commit -q -m "Run ${GITHUB_RUN_NUMBER}: $1" || exit 0
  git -C shots push -q origin ci-shots && exit 0
  sleep $((RANDOM % 8 + 2))
done
