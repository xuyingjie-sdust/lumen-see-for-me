#!/usr/bin/env bash
set -euo pipefail
ROOT=/home/user/Doubao/chats/38457307605031170/lumen-see-for-me
FRAMES=$ROOT/assets/showcase/frames
SEG=$ROOT/assets/showcase/segments
OUT=$ROOT/videos/video_1/06_成片/Lumen_展示视频_16x9_v01.mp4
mkdir -p "$SEG" "$(dirname "$OUT")"

durations=(2.5 2.5 2 2 2 2 2.5)
concat=$SEG/concat.txt
: > "$concat"

for i in "${!durations[@]}"; do
  n=$((i+1))
  frame=$FRAMES/frame_$(printf '%02d' "$n").png
  seg=$SEG/seg_$(printf '%02d' "$n").mp4
  d=${durations[$i]}
  ffmpeg -y -loop 1 -t "$d" -i "$frame" \
    -vf "scale=1280:720:force_original_aspect_ratio=decrease,pad=1280:720:(ow-iw)/2:(oh-ih)/2:color=0xF7F3E8" \
    -c:v libx264 -pix_fmt yuv420p -r 25 -t "$d" "$seg"
  echo "file '$seg'" >> "$concat"
done

ffmpeg -y -f concat -safe 0 -i "$concat" \
  -f lavfi -i anullsrc=channel_layout=stereo:sample_rate=44100 \
  -c:v libx264 -pix_fmt yuv420p -r 25 -c:a aac -shortest "$OUT"

ffprobe -v error -show_entries format=duration,size -of default=noprint_wrappers=1 "$OUT"
