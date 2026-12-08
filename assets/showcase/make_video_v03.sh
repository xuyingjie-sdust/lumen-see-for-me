#!/usr/bin/env bash
set -euo pipefail
ROOT=/home/user/Doubao/chats/38457307605031170/lumen-see-for-me
FRAMES=$ROOT/assets/showcase/frames
SEG=$ROOT/assets/showcase/segments_v03
NARR=$ROOT/assets/showcase/narration.wav
BGM=$ROOT/assets/showcase/bgm.wav
OUT=$ROOT/videos/video_1/06_成片/Lumen_展示视频_16x9_v03.mp4
mkdir -p "$SEG" "$(dirname "$OUT")"

durations=(4.0 4.0 3.8 3.8 3.0 3.8 5.7)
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

base=$SEG/base.mp4
ffmpeg -y -f concat -safe 0 -i "$concat" \
  -f lavfi -i anullsrc=channel_layout=stereo:sample_rate=44100 \
  -c:v libx264 -pix_fmt yuv420p -r 25 -c:a aac -shortest "$base"

ffmpeg -y -i "$base" -i "$NARR" -stream_loop -1 -i "$BGM" \
  -filter_complex "[1:a]volume=1.0[narr];[2:a]volume=0.15,afade=t=in:0:d=1,afade=t=out:st=27.1:d=1[music];[narr][music]amix=inputs=2:duration=first:weights=1 0.25[a]" \
  -map 0:v -map "[a]" -c:v copy -c:a aac -shortest "$OUT"

ffprobe -v error -show_entries format=duration,size -of default=noprint_wrappers=1 "$OUT"
ffmpeg -i "$OUT" -af volumedetect -f null - 2>&1 | grep -E 'mean_volume|max_volume'
