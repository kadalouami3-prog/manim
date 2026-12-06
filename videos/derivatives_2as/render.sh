#!/usr/bin/env bash
# Render both parts in 1080x1920 (9:16) at 30 fps, then join them into one video.
# Requirements: manim, a LaTeX distribution, ffmpeg, and the fonts Amiri + Montserrat.
# Voice-over: put the recordings in voice/raw/part1.<ext> and voice/raw/part2.<ext>;
# they are cut with voice/partN_cuts.json. Without them the parts render silently.
set -euo pipefail
cd "$(dirname "$0")"

MEDIA=${MEDIA:-media}
OUT=${OUT:-output}
mkdir -p "$OUT"

for n in 1 2; do
  raw=$(ls voice/raw/part$n.* 2>/dev/null | head -1 || true)
  if [ -n "$raw" ] && [ -f "voice/part${n}_cuts.json" ]; then
    python voice_prepare.py "voice/part${n}_cuts.json" "$raw" "voice/clips/part$n"
  fi
done

# --disable_caching keeps the voice exactly on the frames (cached clips are not frame-exact).
manim -r 1080,1920 --fps 30 --disable_caching --media_dir "$MEDIA" part1_graphical_reading.py Part1GraphicalReading
manim -r 1080,1920 --fps 30 --disable_caching --media_dir "$MEDIA" part2_rational_function.py Part2RationalFunction

cp "$MEDIA/videos/part1_graphical_reading/1920p30/Part1GraphicalReading.mp4" "$OUT/part1_qiraa_bayania.mp4"
cp "$MEDIA/videos/part2_rational_function/1920p30/Part2RationalFunction.mp4" "$OUT/part2_dala_natiqa.mp4"

printf "file '%s'\nfile '%s'\n" part1_qiraa_bayania.mp4 part2_dala_natiqa.mp4 > "$OUT/list.txt"
ffmpeg -y -v error -f concat -safe 0 -i "$OUT/list.txt" -c copy "$OUT/ishtiqaqiya_2as_full.mp4"
rm "$OUT/list.txt"
echo "Videos written to $OUT/"
