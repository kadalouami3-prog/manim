"""Mix the rendered effects track with the background music (ducked at the comic beats)."""

from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

import numpy as np
from scipy.io import wavfile

import sfx

HERE = Path(__file__).resolve().parent


def main(raw: str, out: str):
    tmp = HERE / "media" / "fx_track.wav"
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", raw, "-vn", "-ac", "2", "-ar", str(sfx.SR), str(tmp)], check=True)
    sr, fx = wavfile.read(tmp)
    fx = fx.astype(float) / 32768.0
    vdur = float(subprocess.run(
        ["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "format=duration", "-of", "csv=p=0", raw],
        check=True, capture_output=True, text=True).stdout.strip())
    n = int(round(vdur * sr))
    fx = np.pad(fx, ((0, max(0, n - len(fx))), (0, 0)))[:n]
    dur = n / sr
    music = sfx.music(dur)[:n]
    music = np.pad(music, (0, n - len(music)))
    music /= np.max(np.abs(music)) + 1e-9

    marks = json.loads((HERE / "media" / "marks.json").read_text())
    t = np.arange(n) / sr
    gain = np.full(n, 0.30)
    windows = []
    if "boom" in marks and "sujet_safe" in marks:
        windows.append((marks["boom"] + 0.2, marks["sujet_safe"] + 0.2))
    if "sting" in marks:
        windows.append((marks["sting"] - 0.1, marks["sting"] + 2.4))
    if "reentry" in marks:
        windows.append((marks["reentry"], marks.get("part5", marks["reentry"] + 12)))
    for a, b in windows:
        ramp = 0.35
        w = np.clip(np.minimum((t - a) / ramp, (b - t) / ramp), 0, 1)
        gain = np.minimum(gain, 0.30 - (0.30 - 0.06) * w)
    mix = fx + (music * gain)[:, None]
    peak = np.max(np.abs(mix))
    if peak > 0.97:
        mix *= 0.97 / peak
    mixed = HERE / "media" / "mix.wav"
    wavfile.write(mixed, sr, (mix * 32767).astype(np.int16))
    subprocess.run(
        ["ffmpeg", "-y", "-v", "error", "-i", raw, "-i", str(mixed), "-map", "0:v", "-map", "1:a",
         "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", out],
        check=True,
    )
    print("written", out)


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
