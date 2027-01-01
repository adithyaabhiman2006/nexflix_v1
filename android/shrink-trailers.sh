#!/bin/sh
# Makes phone-sized copies (1280 wide) of the trailers in android/trailers and of the banner pictures in
# android/banners, for the Android app. The originals in assets/ are not changed. Needs FFmpeg.
# Run it again after adding a trailer or a banner.
set -e
cd "$(dirname "$0")"
mkdir -p trailers
for f in ../assets/trailers/*.mp4; do
  out="trailers/$(basename "$f")"
  [ "$out" -nt "$f" ] && continue
  ffmpeg -v error -y -i "$f" -vf "scale='min(1280,iw)':-2" -c:v libx264 -preset slow -crf 27 -maxrate 1600k -bufsize 3200k \
    -pix_fmt yuv420p -c:a aac -b:a 96k -ac 2 -movflags +faststart "$out"
  echo "made $out"
done
# The banner pictures are about 2500 wide, far more than a phone shows. Smaller copies open sooner.
mkdir -p banners
for f in ../assets/banners/*.jpg; do
  out="banners/$(basename "$f")"
  [ "$out" -nt "$f" ] && continue
  ffmpeg -v error -y -i "$f" -vf "scale='min(1280,iw)':-2:flags=lanczos" -q:v 4 "$out"
  echo "made $out"
done
