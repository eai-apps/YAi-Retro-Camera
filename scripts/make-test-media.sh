#!/usr/bin/env bash
set -euo pipefail
folder="modules/retro-export/android/src/androidTest/assets"
mkdir -p "$folder"
for n in 1 2 3; do
  ffmpeg -hide_banner -loglevel error -y -f lavfi -i "color=c=gray:s=160x284:r=30:d=0.5" -f lavfi -i "sine=frequency=$((330+n*110)):sample_rate=48000:duration=0.5" -c:v libx264 -pix_fmt yuv420p -c:a aac -b:a 128k -shortest "$folder/clip-$n.mp4"
done
# Uneven recordings: five frames a second with short sound, thirty with long sound; noise makes the files heavy like real ones.
make() { ffmpeg -hide_banner -loglevel error -y -f lavfi -i "color=c=$2:s=360x640:r=$3:d=$4,noise=alls=40:allf=t" -f lavfi -i "sine=frequency=440:sample_rate=48000:duration=$5" -c:v libx264 -b:v 8M -pix_fmt yuv420p -c:a aac -b:a 128k "$folder/clip-$1.mp4"; }
make 4 red 5 6 4
make 5 blue 30 3 4.5
# Phones hold the camera upright but write the picture lying on its side with a note about the turn: the left half must become the top.
ffmpeg -hide_banner -loglevel error -y -f lavfi -i "color=c=red:s=320x360:r=30:d=2" -f lavfi -i "color=c=blue:s=320x360:r=30:d=2" -f lavfi -i "sine=frequency=440:sample_rate=48000:duration=2" -filter_complex "[0][1]hstack" -c:v libx264 -pix_fmt yuv420p -c:a aac -metadata:s:v rotate=90 "$folder/clip-6.mp4"
