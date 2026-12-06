"""Sound effects and background music for "مهمة السوجي", synthesised with numpy.

Everything is generated from code (no downloaded audio), so the video can be
rebuilt anywhere.  Run ``python sfx.py`` to (re)create the files in ./assets.
"""

from __future__ import annotations

from pathlib import Path

import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, sosfilt

SR = 44100
ASSETS = Path(__file__).resolve().parent / "assets"
rng = np.random.default_rng(7)


def t_(dur: float) -> np.ndarray:
    return np.arange(int(SR * dur)) / SR


def lp(x, fc, order=4):
    return sosfilt(butter(order, fc, "low", fs=SR, output="sos"), x)


def hp(x, fc, order=4):
    return sosfilt(butter(order, fc, "high", fs=SR, output="sos"), x)


def bp(x, lo, hi, order=3):
    return sosfilt(butter(order, [lo, hi], "band", fs=SR, output="sos"), x)


def fade(x, a=0.01, r=0.05):
    n = len(x)
    e = np.ones(n)
    na, nr = max(1, int(a * SR)), max(1, int(r * SR))
    e[:na] = np.linspace(0, 1, na)
    e[-nr:] = np.minimum(e[-nr:], np.linspace(1, 0, nr))
    return x * e


def phase(freq):
    return 2 * np.pi * np.cumsum(freq) / SR


def square(ph, duty=0.5):
    return np.where((ph / (2 * np.pi)) % 1 < duty, 1.0, -1.0)


def saw(ph):
    return 2 * ((ph / (2 * np.pi)) % 1) - 1


def tri(ph):
    return 2 * np.abs(saw(ph)) - 1


def save(name, x, gain=0.9):
    ASSETS.mkdir(exist_ok=True)
    x = np.asarray(x, dtype=float)
    x = x / (np.max(np.abs(x)) + 1e-9) * gain
    wavfile.write(ASSETS / f"{name}.wav", SR, (x * 32767).astype(np.int16))


# --------------------------------------------------------------------- effects
def whoosh(dur=0.7):
    t = t_(dur)
    n = rng.standard_normal(len(t))
    w = t / dur
    x = lp(n, 500) * (1 - w) + bp(n, 1200, 5000) * w * 0.7
    return fade(x * np.sin(np.pi * w) ** 2)


def rumble(dur=4.0):
    t = t_(dur)
    n = rng.standard_normal(len(t))
    x = lp(n, 110) * 3 + lp(n, 450) * 0.6
    x *= 1 + 0.35 * np.sin(2 * np.pi * 6 * t + rng.uniform(0, 6))
    crackle = (rng.random(len(t)) < 0.002) * rng.standard_normal(len(t)) * 2
    x += hp(lp(crackle, 3000), 300)
    return fade(x, 0.4, 0.9)


def boing(dur=0.7):
    t = t_(dur)
    f = 170 + 110 * np.sin(2 * np.pi * 13 * t) * np.exp(-4.5 * t) + 80 * t
    p = phase(f)
    return fade((np.sin(p) + 0.25 * np.sin(2 * p)) * np.exp(-3.2 * t), 0.003, 0.08)


def pop(dur=0.11):
    t = t_(dur)
    f = 950 * (230 / 950) ** (t / dur)
    return fade(np.sin(phase(f)) * np.exp(-25 * t), 0.002, 0.02)


def slide_down(dur=1.8, f0=1500, f1=220):
    t = t_(dur)
    f = f0 * (f1 / f0) ** (t / dur) * (1 + 0.025 * np.sin(2 * np.pi * 6 * t))
    p = phase(f)
    return fade(np.sin(p) + 0.3 * np.sin(2 * p) + 0.1 * np.sin(3 * p), 0.05, 0.1)


def boom(dur=2.6):
    t = t_(dur)
    n = rng.standard_normal(len(t))
    body = lp(n, 160) * np.exp(-1.8 * t) * 4
    mid = lp(n, 900) * np.exp(-4 * t)
    thump = np.sin(phase(95 * (32 / 95) ** (t / 0.6))) * np.exp(-3 * t) * 1.5
    click = hp(n, 1500) * np.exp(-60 * t) * 0.8
    return fade(body + mid + thump + click, 0.001, 0.4)


def alarm(beeps=4):
    out = []
    for i in range(beeps):
        f = 880 if i % 2 == 0 else 660
        tt = t_(0.17)
        out.append(fade(lp(square(phase(np.full(len(tt), f)), 0.5), 3500) * 0.6, 0.005, 0.02))
        out.append(np.zeros(int(0.07 * SR)))
    return np.concatenate(out)


def brass(freqs, dur, trem=0.0):
    t = t_(dur)
    x = sum(saw(phase(np.full(len(t), f) * (1 + 0.004 * np.sin(2 * np.pi * 5 * t)))) for f in freqs)
    x = lp(x, 1800)
    if trem:
        x *= 1 + trem * np.sin(2 * np.pi * 7 * t)
    return x


def sting():
    a = fade(brass([146.8, 174.6, 220.0, 73.4], 0.22), 0.005, 0.05)
    gap = np.zeros(int(0.08 * SR))
    c = fade(brass([138.6, 164.8, 196.0, 233.1, 69.3], 1.7, 0.25), 0.01, 0.8)
    return np.concatenate([a, gap, a, gap, c])


def note(f, dur, kind="sq", decay=3.0):
    t = t_(dur)
    p = phase(np.full(len(t), f))
    if kind == "sq":
        x = lp(square(p, 0.5), 4000) * 0.5 + np.sin(p) * 0.5
    else:
        x = np.sin(p) + 0.3 * np.sin(2 * p)
    return fade(x * np.exp(-decay * t), 0.004, 0.05)


def mix_at(total, parts):
    out = np.zeros(int(total * SR))
    for start, x in parts:
        s = int(start * SR)
        e = min(len(out), s + len(x))
        out[s:e] += x[: e - s]
    return out


def tada():
    c5, e5, g5, c6 = 523.25, 659.25, 783.99, 1046.5
    parts = [(0.0, note(c5, 0.2)), (0.09, note(e5, 0.2)), (0.18, note(g5, 0.2))]
    chord = sum(note(f, 1.4, "sq", 1.6) for f in (c5, e5, g5, c6))
    parts.append((0.3, chord))
    return mix_at(1.8, parts)


def sparkle():
    scale = [1046.5, 1174.7, 1318.5, 1568.0, 1760.0, 2093.0, 2349.3, 2637.0]
    parts = [(i * 0.06, note(rng.choice(scale), 0.4, "sine", 9)) for i in range(10)]
    return mix_at(1.1, parts)


def flutter(dur=1.6):
    out = np.zeros(int(dur * SR))
    for _ in range(40):
        s = rng.uniform(0, dur - 0.06)
        ln = rng.uniform(0.015, 0.05)
        b = bp(rng.standard_normal(int(ln * SR)), 1200, 5000) * rng.uniform(0.3, 1)
        b = fade(b, 0.002, 0.01)
        i = int(s * SR)
        out[i : i + len(b)] += b
    return out


def bell(dur=2.3):
    t = t_(dur)
    tone = sum(a * np.sin(phase(np.full(len(t), f))) for f, a in ((2350, 1), (3420, 0.6), (5100, 0.3)))
    strike = (np.sin(2 * np.pi * 24 * t) > 0).astype(float)
    strike = lp(strike, 200)
    return fade(tone * (0.35 + strike), 0.005, 0.25)


def blink():
    t = t_(0.07)
    return fade(np.sin(phase(1400 + 1800 * t / 0.07)) * 0.5, 0.002, 0.02)


def beep(f=880, dur=0.18):
    t = t_(dur)
    return fade(np.sin(phase(np.full(len(t), f))) + 0.2 * square(phase(np.full(len(t), f))), 0.005, 0.03)


def zap(dur=1.0):
    t = t_(dur)
    n = rng.standard_normal(len(t))
    crack = hp(n, 800) * np.exp(-7 * t)
    buzz = lp(square(phase(60 + 40 * rng.random(len(t))), 0.5), 900) * np.exp(-4 * t) * 0.5
    return fade(crack + buzz, 0.001, 0.2)


def cough():
    out = []
    for _ in range(2):
        tt = t_(0.18)
        nz = bp(rng.standard_normal(len(tt)), 300, 2200) * np.exp(-14 * tt)
        out += [fade(nz, 0.005, 0.03), np.zeros(int(0.12 * SR))]
    return np.concatenate(out)


def thud():
    t = t_(0.3)
    return fade(np.sin(phase(120 * (55 / 120) ** (t / 0.3))) * np.exp(-9 * t), 0.002, 0.05)


# ----------------------------------------------------------------------- music
NOTE = {n: i for i, n in enumerate("C C# D D# E F F# G G# A A# B".split())}


def hz(name: str) -> float:
    pitch, octave = name[:-1], int(name[-1])
    return 440.0 * 2 ** ((NOTE[pitch] + 12 * (octave + 1) - 69) / 12)


def music(total: float, bpm=124) -> np.ndarray:
    """A light chiptune loop (C - G - Am - F) to sit under the effects."""
    beat = 60 / bpm
    eighth = beat / 2
    lead_bars = [
        "E5 G5 C6 G5 E5 G5 C6 D6",
        "D6 B5 G5 B5 D6 B5 G5 A5",
        "C6 A5 E5 A5 C6 A5 E5 G5",
        "A5 F5 C5 F5 A5 C6 A5 G5",
    ]
    roots = ["C3", "G2", "A2", "F2"]
    out = np.zeros(int((total + 2) * SR))

    def put(start, x, g=1.0):
        s = int(start * SR)
        e = min(len(out), s + len(x))
        if s < len(out):
            out[s:e] += g * x[: e - s]

    bar_len = 4 * beat
    nbars = int(total / bar_len) + 1
    for b in range(nbars):
        t0 = b * bar_len
        lead = lead_bars[b % 4].split()
        for i, nm in enumerate(lead):
            tt = t_(eighth * 0.9)
            p = phase(np.full(len(tt), hz(nm)))
            x = lp(square(p, 0.25), 3000) * np.exp(-2.5 * tt)
            put(t0 + i * eighth, fade(x, 0.003, 0.03), 0.18 if b % 8 < 4 else 0.13)
        r = hz(roots[b % 4])
        for i in range(8):
            f = r * (2 if i % 2 else 1)
            tt = t_(eighth * 0.85)
            put(t0 + i * eighth, fade(tri(phase(np.full(len(tt), f))), 0.003, 0.03), 0.32)
        for i in range(4):
            tt = t_(0.18)
            if i % 2 == 0:
                k = np.sin(phase(140 * (45 / 140) ** (tt / 0.18))) * np.exp(-14 * tt)
                put(t0 + i * beat, k, 0.55)
            else:
                s = bp(rng.standard_normal(len(tt)), 900, 6000) * np.exp(-22 * tt)
                put(t0 + i * beat, s, 0.22)
        for i in range(8):
            tt = t_(0.05)
            h = hp(rng.standard_normal(len(tt)), 7000) * np.exp(-60 * tt)
            put(t0 + i * eighth, h, 0.08 if i % 2 else 0.12)
    out = out[: int(total * SR)]
    return fade(out, 1.0, 3.0)


EFFECTS = {
    "whoosh": whoosh,
    "rumble": rumble,
    "rumble_long": lambda: rumble(9.0),
    "boing": boing,
    "pop": pop,
    "slide_down": slide_down,
    "faint": lambda: slide_down(0.9, 900, 250),
    "boom": boom,
    "alarm": alarm,
    "sting": sting,
    "tada": tada,
    "sparkle": sparkle,
    "flutter": flutter,
    "bell": bell,
    "blink": blink,
    "beep": beep,
    "beep_go": lambda: beep(1320, 0.45),
    "zap": zap,
    "cough": cough,
    "thud": thud,
}


def build_all(force=False):
    for name, fn in EFFECTS.items():
        if force or not (ASSETS / f"{name}.wav").exists():
            save(name, fn())


if __name__ == "__main__":
    import sys

    if len(sys.argv) > 2 and sys.argv[1] == "music":
        save("music", music(float(sys.argv[2])), 0.8)
    else:
        build_all(force=True)
        print("written to", ASSETS)
