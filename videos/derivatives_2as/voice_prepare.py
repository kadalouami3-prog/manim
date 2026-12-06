"""Clean a voice recording and cut it into the clips the scenes play.

    python voice_prepare.py voice/part1_cuts.json voice/raw/part1.opus voice/clips/part1

The cuts file maps clip ids to the time (in the raw recording) where each
clip starts, plus "_end". Every cut is moved to the quietest instant just
before the given time, so no word is chopped. The audio is high-passed,
denoised and loudness-normalised once, then each clip is written as a WAV
with short fades, together with manifest.json (clip id -> file, duration)
that the scenes read through BrandScene.voice_manifest.
"""

from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

import numpy as np
from scipy.io import wavfile

SR = 48000
FILTERS = "highpass=f=70,afftdn=nf=-28,loudnorm=I=-16:TP=-1.5:LRA=11"


def clean(src: Path, dst: Path) -> np.ndarray:
    subprocess.run(
        ["ffmpeg", "-y", "-v", "error", "-i", str(src), "-af", FILTERS, "-ac", "1", "-ar", str(SR), str(dst)],
        check=True,
    )
    sr, x = wavfile.read(dst)
    assert sr == SR
    return x.astype(np.float32) / 32768


def snap(x: np.ndarray, t: float, exact: bool = False) -> float:
    """Move a cut to the pause nearest to t, just before the speech resumes.

    The pause is searched in [t - 1.2, t + 0.6] s; a quieter frame wins
    unless it is much farther away (8 dB per second). With exact=True the
    cut only moves to the quietest frame within 0.15 s (no pause there).
    """
    hop = int(0.01 * SR)
    n = len(x) // hop
    db = 20 * np.log10(np.sqrt((x[: n * hop].reshape(n, hop) ** 2).mean(1) + 1e-12))
    db = np.convolve(db, np.ones(5) / 5, mode="same")
    i = int(round(t * 100))
    lo, hi = (i - 15, i + 15) if exact else (i - 120, i + 60)
    w = np.arange(max(1, lo), min(n - 1, hi))
    j = int(w[np.argmin(db[w] + (0 if exact else 8) * np.abs(w - i) / 100)])
    if not exact:
        while j + 1 < n and db[j + 1] < -48:
            j += 1
        j = max(j - 5, int(w[0]))
    return j * hop / SR


def main(cuts_file: str, raw: str, out_dir: str):
    out = Path(out_dir)
    out.mkdir(parents=True, exist_ok=True)
    x = clean(Path(raw), out / "_clean.wav")
    if len(x) / SR < 1:
        raise SystemExit("recording too short")
    cuts = json.loads(Path(cuts_file).read_text())
    end = float(cuts.pop("_end", len(x) / SR))
    def when(v):  # 12.3 or [12.3, "exact"]
        return (float(v[0]), True) if isinstance(v, list) else (float(v), False)

    items = sorted(cuts.items(), key=lambda kv: when(kv[1])[0])
    starts = [0.0 if when(v)[0] <= 0.05 else snap(x, *when(v)) for _, v in items]
    starts.append(min(end, len(x) / SR))
    fade = int(0.008 * SR)
    manifest = {"source": Path(raw).name, "clips": {}}
    for (name, _), a, b in zip(items, starts[:-1], starts[1:]):
        clip = x[int(a * SR) : int(b * SR)].copy()
        clip[:fade] *= np.linspace(0, 1, fade)
        clip[-fade:] *= np.linspace(1, 0, fade)
        wavfile.write(out / f"{name}.wav", SR, (np.clip(clip, -1, 1) * 32767).astype(np.int16))
        manifest["clips"][name] = {"file": f"{name}.wav", "start": round(a, 3), "dur": round(len(clip) / SR, 3)}
    (out / "manifest.json").write_text(json.dumps(manifest, indent=1))
    total = sum(c["dur"] for c in manifest["clips"].values())
    print(f"{len(manifest['clips'])} clips, {total:.1f} s -> {out}")


if __name__ == "__main__":
    main(*sys.argv[1:4])
