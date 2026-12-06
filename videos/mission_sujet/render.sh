#!/usr/bin/env bash
# Render "مهمة السوجي" and mix in the background music.
#   ./render.sh            -> 1080p, 30 fps
#   QUALITY=-ql ./render.sh -> quick 480p preview
set -euo pipefail
cd "$(dirname "$0")"
MANIM=${MANIM:-manim}
PY=${PY:-python3}
QUALITY=${QUALITY:--qh}
$MANIM $QUALITY --frame_rate 30 --disable_caching -o mission_sujet_raw mission_sujet.py MissionSujet
RAW=$(find media/videos -name mission_sujet_raw.mp4 -newer mission_sujet.py | head -n 1)
$PY mix.py "$RAW" mission_sujet.mp4
