#!/bin/sh
# Makes phone-sized copies of the trailers (1280 wide) in android/trailers, for the Android app.
# The originals in assets/trailers are not changed. Needs FFmpeg. Run it again after adding a trailer.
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
