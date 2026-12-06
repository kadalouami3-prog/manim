"""Visual identity shared by the videos: background, header, footer, cards.

The layout copies the vertical (9:16) template of Prof. Kadda Louami's
videos: light lavender background, round logo on the right, the name in
indigo with the Latin handle in gold under it, a topic pill on the left,
an indigo -> purple -> gold rule under the header, white cards for the
content and an Instagram pill at the bottom.
"""

from __future__ import annotations

from pathlib import Path

import numpy as np

from manim import *

# --------------------------------------------------------------------------
# Frame: portrait 9 x 16 units (1080 x 1920 px at full quality)
# --------------------------------------------------------------------------
config.frame_width = 9
config.frame_height = 16
if config.pixel_width > config.pixel_height:  # a landscape -q flag was used
    config.pixel_width, config.pixel_height = (
        config.pixel_height,
        config.pixel_width,
    )

# --------------------------------------------------------------------------
# Palette and fonts
# --------------------------------------------------------------------------
INDIGO = ManimColor("#2E3087")
INDIGO_2 = ManimColor("#3D45C2")
PURPLE = ManimColor("#7B52D9")
GOLD = ManimColor("#D99A2B")
INK = ManimColor("#1C1C33")
RED_C = ManimColor("#D63B3B")
GREEN_C = ManimColor("#23995A")
BLUE_C = ManimColor("#3F5BE6")
ORANGE_C = ManimColor("#E8742C")
SOFT = ManimColor("#8E8FA8")
GRID = ManimColor("#E2E1EF")
CARD_STROKE = ManimColor("#E3E2F0")

AR_FONT = "Amiri"
LATIN_FONT = "Montserrat"

HANDLE = "Prof.Kadda_louami"


# --------------------------------------------------------------------------
# Text helpers
# --------------------------------------------------------------------------
def sort_rtl(mob: Mobject) -> Mobject:
    """Order glyphs right to left so Write/FadeIn follow the Arabic reading."""
    mob.submobjects.sort(key=lambda m: -m.get_center()[0])
    return mob


def ar(text: str, size: float = 34, color=INK, bold: bool = False) -> MarkupText:
    """Arabic text (Pango markup allowed: <span foreground="..."> ...)."""
    t = MarkupText(
        text,
        font=AR_FONT,
        font_size=size,
        color=color,
        weight=BOLD if bold else NORMAL,
    )
    return sort_rtl(t)


def latin(text: str, size: float = 30, color=INK, weight=BOLD) -> Text:
    return Text(text, font=LATIN_FONT, font_size=size, color=color, weight=weight)


def tex(s: str, size: float = 34, color=INK, **kw) -> MathTex:
    return MathTex(s, font_size=size, color=color, **kw)


class M(str):
    """Marks a piece of a mixed line as LaTeX math."""


def line(
    *parts,
    size: float = 34,
    color=INK,
    buff: float = 0.17,
    math_scale: float = 1.2,
    bold: bool = False,
):
    """A right-to-left line mixing Arabic text and math.

    Parts are given in reading order (right to left). Strings are Arabic
    (markup allowed), ``M("...")`` is LaTeX, any Mobject is used as is.
    """
    mobs = []
    for p in parts:
        if isinstance(p, Mobject):
            mobs.append(p)
        elif isinstance(p, M):
            mobs.append(tex(str(p), size=size * math_scale, color=color))
        else:
            mobs.append(ar(p, size=size, color=color, bold=bold))
    g = VGroup(*mobs).arrange(LEFT, buff=buff)
    # Arabic glyphs sit a little low next to LaTeX: lift them slightly.
    for m in g:
        if isinstance(m, MarkupText):
            m.shift(UP * 0.04 * size / 34)
    return g


def fit(mob: Mobject, max_w: float, max_h: float | None = None) -> Mobject:
    """Shrink a mobject so it fits in max_w x max_h (never enlarge)."""
    if mob.width > max_w:
        mob.scale_to_fit_width(max_w)
    if max_h is not None and mob.height > max_h:
        mob.scale_to_fit_height(max_h)
    return mob


def rtl_column(*lines_, buff: float = 0.22, right: float | None = None, max_w: float = 8.0):
    """Stack lines and align them on the right (Arabic paragraph)."""
    for ln in lines_:
        fit(ln, max_w)
    g = VGroup(*lines_).arrange(DOWN, buff=buff, aligned_edge=RIGHT)
    if right is not None:
        g.shift(RIGHT * (right - g.get_right()[0]))
    return g


# --------------------------------------------------------------------------
# Background
# --------------------------------------------------------------------------
def _hex(c: str) -> np.ndarray:
    c = c.lstrip("#")
    return np.array([int(c[i : i + 2], 16) for i in (0, 2, 4)], dtype=float)


def background_array() -> np.ndarray:
    """RGBA pixels of the background, used directly as the camera background."""
    w, h = config.pixel_width, config.pixel_height
    y = np.linspace(0, 1, h)[:, None]
    x = np.linspace(0, 1, w)[None, :]

    top, mid, bottom = _hex("#E6E5F4"), _hex("#F2F1FA"), _hex("#F5F4FB")
    t1 = np.clip(y / 0.32, 0, 1)[..., None]
    t2 = np.clip((y - 0.32) / 0.68, 0, 1)[..., None]
    img = np.where(
        (y < 0.32)[..., None],
        top * (1 - t1) + mid * t1,
        mid * (1 - t2) + bottom * t2,
    )
    img = np.broadcast_to(img, (h, w, 3)).copy()

    def glow(cx, cy, r, color, strength):
        aspect = w / h
        d2 = ((x - cx) * aspect) ** 2 + (y - cy) ** 2
        a = (np.exp(-d2 / (2 * r * r)) * strength)[..., None]
        return a * (_hex(color) - img)

    img += glow(0.05, 0.08, 0.20, "#D9D6F2", 0.55)
    img += glow(0.95, 0.55, 0.28, "#ECE6FA", 0.45)
    img += glow(0.90, 0.98, 0.22, "#F6ECDB", 0.40)
    img = np.clip(img, 0, 255).astype(np.uint8)
    alpha = np.full((h, w, 1), 255, dtype=np.uint8)
    return np.concatenate([img, alpha], axis=2)


# --------------------------------------------------------------------------
# Header
# --------------------------------------------------------------------------
HEADER_RULE_Y = 5.55


def logo(radius: float = 0.86) -> VGroup:
    halo = Circle(radius=radius + 0.06).set_fill("#FFFFFF", 0.7).set_stroke(width=0)
    outer = Circle(radius=radius).set_fill("#F1F1F4", 1).set_stroke("#A9A9B4", 2.5)
    inner = Circle(radius=radius * 0.78).set_fill("#E9E9EE", 1).set_stroke("#8F8F9A", 2)
    t1 = ar("الأستاذ", size=15, color="#4A4A55")
    t2 = ar("لوامي قادة", size=25, color="#2F2F3A", bold=True)
    t3 = ar("الرياضيات", size=15, color="#4A4A55")
    words = VGroup(t1, t2, t3).arrange(DOWN, buff=0.04)
    words.scale_to_fit_width(radius * 1.15)
    return VGroup(halo, outer, inner, words)


def pill(label: str, width: float | None = None, color=INDIGO, size=30) -> VGroup:
    t = ar(label, size=size, color=color, bold=True)
    w = width or t.width + 0.7
    box = RoundedRectangle(width=w, height=0.82, corner_radius=0.41)
    box.set_fill(WHITE, 0.35).set_stroke(color, 2.6)
    t.move_to(box).shift(UP * 0.03)
    return VGroup(box, t)


def header(topic: str = "الاشتقاقية") -> VGroup:
    lg = logo().move_to([3.45, 6.75, 0])
    title = ar("الأستاذ لوامي قادة", size=50, color=INDIGO, bold=True)
    title.scale_to_fit_height(0.74)
    title.move_to([0, 7.05, 0]).align_to([2.42, 0, 0], RIGHT)
    sub = latin("Prof. Kadda_louami", size=30, color=GOLD)
    sub.scale_to_fit_height(0.34)
    sub.move_to([0, 6.28, 0]).align_to(title, RIGHT)
    tag = pill(topic).move_to([-3.05, 6.68, 0])
    rule = Line([-4.5, HEADER_RULE_Y, 0], [4.5, HEADER_RULE_Y, 0])
    rule.set_stroke(color=[INDIGO_2, PURPLE, GOLD], width=5)
    rule.set_sheen_direction(RIGHT)
    return VGroup(lg, title, sub, tag, rule)


# --------------------------------------------------------------------------
# Footer: progress dots + Instagram pill
# --------------------------------------------------------------------------
FOOTER_Y = -6.95
DOTS_Y = -6.18


def instagram_pill() -> VGroup:
    a = latin("Instagram:", size=30, color=INDIGO)
    b = latin(" " + HANDLE, size=30, color=GOLD, weight=SEMIBOLD)
    txt = VGroup(a, b).arrange(RIGHT, buff=0.18)
    txt.scale_to_fit_height(0.36)
    box = RoundedRectangle(width=7.4, height=0.86, corner_radius=0.43)
    box.set_fill(WHITE, 0.6).set_stroke(CARD_STROKE, 1.5)
    txt.move_to(box)
    return VGroup(box, txt).move_to([0, FOOTER_Y, 0])


class ProgressDots(VGroup):
    """Purple = done, gold bar = current step, grey = still to come."""

    def __init__(self, n: int, **kw):
        super().__init__(**kw)
        self.n = n
        self.add(*self._build(0))

    def _build(self, k: int) -> list[VMobject]:
        mobs = []
        for i in range(self.n):
            if i == k:
                m = RoundedRectangle(width=0.62, height=0.2, corner_radius=0.1)
                m.set_fill(GOLD, 1).set_stroke(width=0)
            else:
                m = Circle(radius=0.1).set_stroke(width=0)
                m.set_fill(PURPLE if i < k else "#C9C8D8", 1)
            mobs.append(m)
        VGroup(*mobs).arrange(RIGHT, buff=0.16).move_to([0, DOTS_Y, 0])
        return mobs

    def step(self, k: int) -> Animation:
        return Transform(self, VGroup(*self._build(k)), run_time=0.6)


# --------------------------------------------------------------------------
# Content blocks
# --------------------------------------------------------------------------
SECTION_Y = 4.98


def star_badge(radius: float = 0.34) -> VGroup:
    shadow = Circle(radius=radius * 1.08).set_fill("#7F8BEA", 0.25).set_stroke(width=0)
    shadow.shift(DOWN * 0.05)
    disc = Circle(radius=radius).set_stroke(width=0)
    disc.set_fill(color=["#6A7BF2", "#3B42C9"], opacity=1)
    disc.set_sheen_direction(DR)
    star = Star(n=4, outer_radius=radius * 0.55, inner_radius=radius * 0.16)
    star.set_fill(WHITE, 1).set_stroke(width=0)
    return VGroup(shadow, disc, star)


def section_title(text: str) -> VGroup:
    badge = star_badge()
    t = ar(text, size=44, color=INDIGO, bold=True)
    t.scale_to_fit_height(0.62)
    g = VGroup(badge, t).arrange(LEFT, buff=0.3)
    g.move_to([0, SECTION_Y, 0]).align_to([4.15, 0, 0], RIGHT)
    return g


def card(
    width: float,
    height: float,
    center=ORIGIN,
    radius: float = 0.28,
    opacity: float = 0.94,
) -> VGroup:
    shadow = RoundedRectangle(width=width, height=height, corner_radius=radius)
    shadow.set_fill("#C7C6DD", 0.28).set_stroke(width=0).shift(DOWN * 0.07)
    box = RoundedRectangle(width=width, height=height, corner_radius=radius)
    box.set_fill(WHITE, opacity).set_stroke(CARD_STROKE, 1.5)
    return VGroup(shadow, box).move_to(center)


def number_disc(n: int | str, color=GOLD, radius: float = 0.27) -> VGroup:
    disc = Circle(radius=radius).set_fill(color, 1).set_stroke(width=0)
    num = latin(str(n), size=26, color=WHITE)
    num.scale_to_fit_height(radius * 0.95).move_to(disc)
    return VGroup(disc, num)


def number_chip(n: int | str, *title, color=GOLD, size: float = 34) -> VGroup:
    """Gold numbered disc followed (on its left) by a bold title."""
    t = line(*title, size=size, color=INDIGO, bold=True) if len(title) > 1 else (
        title[0] if isinstance(title[0], Mobject) else ar(title[0], size=size, color=INDIGO, bold=True)
    )
    return VGroup(number_disc(n, color), t).arrange(LEFT, buff=0.22)


def highlight_box(mob: Mobject, color=GOLD, buff: float = 0.14) -> SurroundingRectangle:
    r = SurroundingRectangle(mob, buff=buff, corner_radius=0.14)
    return r.set_stroke(color, 3).set_fill(color, 0.08)


# --------------------------------------------------------------------------
# Sign / variation tables (laid out left to right, as in maths)
# --------------------------------------------------------------------------
class MathTable(VGroup):
    """Sign and variation table.

    xs: LaTeX strings of the first row.
    rows: list of dicts, either
      {"label": tex, "kind": "sign", "items": [...]}  with 2*len(xs)-1 items:
          even index -> mark at an x value ("0", "||" or ""),
          odd index  -> sign on the interval ("+", "-" or "");
      {"label": tex, "kind": "var", "values": [(tex|None, "top"|"bot"|None)...],
          "arrows": ["up"|"down", ...], "bars": [indices of forbidden values]}
    """

    def __init__(
        self,
        xs: list[str],
        rows: list[dict],
        width: float = 8.0,
        label_w: float = 1.35,
        row_h: float = 0.72,
        var_h: float = 1.45,
        size: float = 32,
        **kw,
    ):
        super().__init__(**kw)
        n = len(xs)
        heights = [row_h] + [var_h if r["kind"] == "var" else row_h for r in rows]
        total_h = sum(heights)
        left, top = -width / 2, total_h / 2
        inner_l = left + label_w + 0.45
        inner_r = width / 2 - 0.45
        cols = [inner_l + i * (inner_r - inner_l) / (n - 1) for i in range(n)]
        self.cols = cols

        frame = Rectangle(width=width, height=total_h).set_stroke(INK, 2.2)
        vline = Line([left + label_w, top, 0], [left + label_w, -top, 0]).set_stroke(INK, 2.2)
        hlines = VGroup()
        y = top
        row_tops = []
        for hgt in heights:
            row_tops.append(y)
            y -= hgt
            if y > -top + 1e-6:
                hlines.add(Line([left, y, 0], [width / 2, y, 0]).set_stroke(INK, 2.2))
        self.grid = VGroup(frame, vline, hlines)
        self.add(self.grid)

        def cy(i):
            return row_tops[i] - heights[i] / 2

        # x row
        self.x_label = tex("x", size=size).move_to([left + label_w / 2, cy(0), 0])
        self.x_vals = VGroup(*[tex(v, size=size).move_to([c, cy(0), 0]) for v, c in zip(xs, cols)])
        self.add(self.x_label, self.x_vals)

        self.labels = VGroup()
        self.contents = VGroup()
        for k, r in enumerate(rows, start=1):
            lab = tex(r["label"], size=size).move_to([left + label_w / 2, cy(k), 0])
            self.labels.add(lab)
            content = VGroup()
            if r["kind"] == "sign":
                for j, it in enumerate(r["items"]):
                    if not it:
                        continue
                    if j % 2 == 0:
                        x = cols[j // 2]
                    else:
                        x = (cols[j // 2] + cols[j // 2 + 1]) / 2
                    if it == "||":
                        content.add(self._double_bar(x, row_tops[k], heights[k]))
                    else:
                        color = GREEN_C if it == "+" else RED_C if it == "-" else INK
                        content.add(tex(it, size=size * 1.1, color=color).move_to([x, cy(k), 0]))
            else:
                t_y = row_tops[k] - 0.36
                b_y = row_tops[k] - heights[k] + 0.36
                vals = VGroup()
                for j, (v, lvl) in enumerate(r["values"]):
                    if v is None:
                        vals.add(VectorizedPoint([cols[j], cy(k), 0]))
                        continue
                    vy = t_y if lvl == "top" else b_y
                    vals.add(tex(v, size=size).move_to([cols[j], vy, 0]))
                bars = VGroup(
                    *[self._double_bar(cols[j], row_tops[k], heights[k]) for j in r.get("bars", [])]
                )
                arrows = VGroup()
                for j, d in enumerate(r["arrows"]):
                    gap_l = 0.42 if r["values"][j][0] is not None or j in r.get("bars", []) else 0.12
                    gap_r = 0.42 if r["values"][j + 1][0] is not None or (j + 1) in r.get("bars", []) else 0.12
                    x0, x1 = cols[j] + gap_l, cols[j + 1] - gap_r
                    y0, y1 = (b_y, t_y) if d == "up" else (t_y, b_y)
                    a = Arrow(
                        [x0, y0, 0],
                        [x1, y1, 0],
                        buff=0.0,
                        stroke_width=4,
                        max_tip_length_to_length_ratio=0.18,
                        tip_length=0.2,
                        color=INDIGO_2,
                    )
                    arrows.add(a)
                content.add(vals, bars, arrows)
                content.values, content.bars, content.arrows = vals, bars, arrows
            self.contents.add(content)
        self.add(self.labels, self.contents)

    @staticmethod
    def _double_bar(x, top, h):
        a = Line([x - 0.045, top, 0], [x - 0.045, top - h, 0]).set_stroke(INK, 2.2)
        b = Line([x + 0.045, top, 0], [x + 0.045, top - h, 0]).set_stroke(INK, 2.2)
        return VGroup(a, b)


# --------------------------------------------------------------------------
# A scene that already wears the template
# --------------------------------------------------------------------------
class BrandScene(Scene):
    topic = "الاشتقاقية"
    n_steps = 10

    def setup(self):
        self.camera.set_background(background_array())
        self.head = header(self.topic)
        self.insta = instagram_pill()
        self.dots = ProgressDots(self.n_steps)
        self.section = None

    def intro_template(self):
        lg, title, sub, tag, rule = self.head
        self.play(
            GrowFromCenter(lg),
            Write(title),
            FadeIn(sub, shift=UP * 0.2),
            FadeIn(tag, shift=RIGHT * 0.3),
            Create(rule),
            FadeIn(self.insta, shift=UP * 0.3),
            FadeIn(self.dots),
            run_time=2,
        )
        self.remove(*self.head.submobjects)
        self.add(self.head)

    def add_template(self):
        self.add(self.head, self.insta, self.dots)

    def set_section(self, text: str):
        new = section_title(text)
        if self.section is None:
            self.play(GrowFromCenter(new[0]), Write(new[1]), run_time=1.2)
        else:
            self.play(
                FadeOut(self.section[1], shift=UP * 0.3),
                FadeIn(new[1], shift=UP * 0.3),
                Rotate(self.section[0], angle=PI / 2),
                run_time=0.9,
            )
            self.remove(self.section[0])
        self.remove(*new.submobjects)
        self.add(new)
        self.section = new

    def step(self, k: int):
        self.play(self.dots.step(k))

    # ------------------------------------------------------------------
    # Voice-over
    # ------------------------------------------------------------------
    # Path of the manifest written by voice_prepare.py (clip id -> wav, duration).
    # Without it the scene renders silently with its own reading pauses.
    voice_manifest: str | None = None

    def _voice(self) -> dict[str, tuple[str, float]]:
        if not hasattr(self, "_voice_clips"):
            self._voice_clips = {}
            self._voice_free = 0.0
            p = Path(self.voice_manifest) if self.voice_manifest else None
            if p is not None and p.exists():
                import json

                data = json.loads(p.read_text())
                for k, v in data["clips"].items():
                    self._voice_clips[k] = (str((p.parent / v["file"]).resolve()), float(v["dur"]))
        return self._voice_clips

    @property
    def has_voice(self) -> bool:
        return bool(self._voice())

    def voice_sync(self, extra: float = 0.0):
        """Wait until the clip that is playing has finished."""
        if not self.has_voice:
            return
        dt = self._voice_free + extra - float(self.renderer.time)
        if dt > 1 / 30:
            self.wait(dt)

    def say(self, clip: str):
        """Start a voice clip now, after the previous one has finished."""
        clips = self._voice()
        if not clips:
            return
        if clip not in clips:
            logger.warning(f"voice clip {clip} not found")
            return
        self.voice_sync()
        path, dur = clips[clip]
        if not hasattr(self, "_voice_played"):
            self._voice_played = []
        self._voice_played.append(clip)
        self.mark_clip(clip)
        self.add_sound(path)
        self._voice_free = float(self.renderer.time) + dur

    def hold(self, t: float, voiced: float = 0.3):
        """Reading pause: t seconds when silent; with a voice, let it finish then breathe."""
        if self.has_voice:
            self.voice_sync()
            if voiced > 0:
                self.wait(min(t, voiced))
        else:
            self.wait(t)

    # ------------------------------------------------------------------
    # Timeline (used to line up the voice-over)
    # ------------------------------------------------------------------
    def mark(self, name: str):
        """Remember when a voice-over segment starts (seconds from the start)."""
        self.voice_sync()
        if not hasattr(self, "timeline"):
            self.timeline = {}
        self.timeline[name] = round(float(self.renderer.time), 2)

    def mark_clip(self, clip: str):
        if not hasattr(self, "timeline"):
            self.timeline = {}
        self.timeline.setdefault("_clips", {})[clip] = round(float(self.renderer.time), 3)

    def tear_down(self):
        if self.has_voice:
            played = getattr(self, "_voice_played", [])
            unused = [c for c in self._voice() if c not in played]
            twice = sorted({c for c in played if played.count(c) > 1})
            if unused or twice:
                logger.warning(f"voice clips unused: {unused}, played twice: {twice}")
        if getattr(self, "timeline", None):
            import json

            self.timeline["_end"] = round(float(self.renderer.time), 2)
            out = Path(config.media_dir) / f"{type(self).__name__}_timeline.json"
            out.parent.mkdir(parents=True, exist_ok=True)
            out.write_text(json.dumps(self.timeline, indent=2))

    # ------------------------------------------------------------------
    # Opening and closing cards
    # ------------------------------------------------------------------
    def title_card(self, part: str, subject: str, run: float = 3.0):
        """Centre card: level pill, big title, part, and a tangent gliding on a curve."""
        box = card(8.3, 7.4, [0, 0.4, 0])
        level = pill("السنة الثانية ثانوي", color=PURPLE, size=30)
        big = ar("الاشتقاقية", size=100, color=INDIGO, bold=True)
        part_t = ar(part, size=44, color=GOLD, bold=True)
        subj = ar(subject, size=38, color=INK)

        center = np.array([0, -1.75, 0])

        def p(t):
            return center + np.array([t * 0.95, 0.42 * (t**3 - 3 * t), 0])

        curve = ParametricFunction(p, t_range=[-2.05, 2.05, 0.02])
        curve.set_stroke(BLUE_C, 6)
        tt = ValueTracker(-1.8)

        def tangent():
            t = tt.get_value()
            d = np.array([0.95, 0.42 * (3 * t * t - 3), 0])
            d = d / np.linalg.norm(d)
            return Line(p(t) - 0.85 * d, p(t) + 0.85 * d).set_stroke(GOLD, 5)

        tan = always_redraw(tangent)
        dot = always_redraw(lambda: Dot(p(tt.get_value()), radius=0.09, color=ORANGE_C))

        texts = VGroup(level, big, part_t, subj).arrange(DOWN, buff=0.32)
        texts.move_to([0, 0, 0]).align_to(box, UP).shift(DOWN * 0.45)
        self.play(FadeIn(box, scale=0.95), run_time=0.6)
        self.play(
            FadeIn(level, shift=DOWN * 0.2),
            Write(big),
            run_time=1.4,
        )
        self.play(FadeIn(part_t, shift=UP * 0.2), FadeIn(subj, shift=UP * 0.2), Create(curve), run_time=1.2)
        self.add(tan, dot)
        self.play(tt.animate.set_value(1.8), run_time=run, rate_func=there_and_back_with_pause)
        tan.clear_updaters()
        dot.clear_updaters()
        self.play(FadeOut(VGroup(box, texts, curve, tan, dot), shift=UP * 0.4), run_time=0.8)

    def outro(self, message: str = "بالتوفيق للجميع"):
        lg = logo(1.25)
        thanks = ar("شكرا على المتابعة", size=56, color=INDIGO, bold=True)
        msg = ar(message, size=40, color=GOLD, bold=True)
        follow = ar("تابعوني على انستغرام لمزيد من التمارين", size=32, color=INK)
        g = VGroup(thanks, msg, follow).arrange(DOWN, buff=0.32)
        content = VGroup(lg, g).arrange(DOWN, buff=0.5).move_to([0, 0.6, 0])
        box = card(8.0, content.height + 1.2, content.get_center())
        self.play(FadeIn(box, scale=0.95), GrowFromCenter(lg), run_time=0.8)
        self.play(Write(thanks), run_time=1.2)
        self.play(FadeIn(msg, shift=UP * 0.2), FadeIn(follow, shift=UP * 0.2), run_time=0.8)
        self.play(Indicate(self.insta, color=GOLD, scale_factor=1.06), run_time=1.2)
        self.voice_sync()
        self.wait(2.0)

    def clear_content(self, *keep, run_time: float = 0.7):
        """Fade out everything except the template (and the given mobjects)."""
        protected = {self.head, self.insta, self.dots, *keep}
        if self.section is not None:
            protected.add(self.section)
        mobs = [m for m in self.mobjects if m not in protected]
        if mobs:
            self.play(*[FadeOut(m) for m in mobs], run_time=run_time)
