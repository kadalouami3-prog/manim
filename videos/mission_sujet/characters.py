"""Characters and props for "مهمة السوجي" (cartoon shapes, all drawn in code)."""

from __future__ import annotations

from xml.sax.saxutils import escape

import numpy as np
from manim import *

AR = "Noto Kufi Arabic"
SKIN = "#F2C29B"
SKIN_DARK = "#DDA27A"
SOOT = "#4E433C"
SUIT = "#F2F4F7"
SUIT_LINE = "#7D8790"
HIJAB = "#6A4C93"
HIJAB_SOOT = "#3B2E4D"
MUSTACHE = "#3E2A1C"
LIP = "#7A1F1F"


def ar(text, size=34, color=WHITE, weight=BOLD, font=AR):
    # MarkupText lays out right-to-left lines correctly (plain Text can drop
    # the first words of an Arabic line that contains "!" or "...").
    return MarkupText(escape(text), font=font, font_size=size, color=color, weight=weight)


def P(x, y):
    return np.array([x, y, 0.0])


# ------------------------------------------------------------------ props
def dz_flag(h=0.4):
    """Small Algerian flag."""
    w = 1.5 * h
    green = Rectangle(width=w / 2, height=h).set_fill("#006233", 1).set_stroke(width=0)
    white = Rectangle(width=w / 2, height=h).set_fill(WHITE, 1).set_stroke(width=0)
    green.move_to(P(-w / 4, 0))
    white.move_to(P(w / 4, 0))
    crescent = Difference(
        Circle(radius=0.25 * h), Circle(radius=0.2 * h).shift(RIGHT * 0.07 * h)
    ).set_fill("#D21034", 1).set_stroke(width=0)
    crescent.move_to(P(0.0, 0))
    star = Star(5, outer_radius=0.1 * h, inner_radius=0.04 * h)
    star.set_fill("#D21034", 1).set_stroke(width=0).rotate(-PI / 10).move_to(P(0.09 * h, 0))
    border = Rectangle(width=w, height=h).set_stroke(GREY_D, 1).set_fill(opacity=0)
    return VGroup(green, white, crescent, star, border)


def sujet_paper(w=1.2, h=1.55, burnt=False):
    paper = Rectangle(width=w, height=h).set_fill("#FFFDF4", 1).set_stroke("#9E9E9E", 2)
    title = Text("SUJET", font="DejaVu Sans", weight=BOLD, color=RED_D).scale_to_fit_width(w * 0.62)
    title.move_to(paper.get_top() + DOWN * 0.2 * h)
    lines = VGroup(
        *[
            Line(P(-w * 0.38, 0), P(w * (0.38 - 0.18 * (i % 2)), 0)).set_stroke(GREY_B, 2)
            for i in range(5)
        ]
    ).arrange(DOWN, buff=h * 0.08, aligned_edge=LEFT)
    lines.next_to(title, DOWN, buff=h * 0.08)
    stamp_t = ar("سري", 20, RED)
    stamp_t.scale_to_fit_width(w * 0.42)
    stamp_b = SurroundingRectangle(stamp_t, buff=0.04, color=RED, stroke_width=2, corner_radius=0.04)
    stamp = VGroup(stamp_b, stamp_t).rotate(18 * DEGREES).move_to(paper.get_bottom() + UP * 0.2 * h + RIGHT * 0.15 * w)
    g = VGroup(paper, title, lines, stamp)
    if burnt:
        c = paper.get_corner(UR)
        burn = Polygon(
            c,
            c + LEFT * 0.42 * w,
            c + LEFT * 0.3 * w + DOWN * 0.1 * h,
            c + LEFT * 0.18 * w + DOWN * 0.06 * h,
            c + LEFT * 0.08 * w + DOWN * 0.2 * h,
            c + DOWN * 0.32 * h,
        ).set_fill("#2B2B2B", 1).set_stroke("#6D4C41", 2)
        smudge = Ellipse(width=0.4 * w, height=0.15 * h).set_fill(GREY_D, 0.35).set_stroke(width=0)
        smudge.move_to(paper.get_left() + RIGHT * 0.3 * w + DOWN * 0.1 * h)
        g.add(burn, smudge)
    return g


def glow(mob, color=YELLOW, layers=8, max_r=1.0):
    c = mob.get_center()
    return VGroup(
        *[
            Circle(radius=max_r * (i + 1) / layers).move_to(c).set_fill(color, 0.07).set_stroke(width=0)
            for i in range(layers)
        ]
    )


def cloud(scale=1.0, opacity=0.95):
    parts = [Circle(radius=r).shift(P(x, y)) for x, y, r in [(-0.6, 0, 0.42), (0, 0.18, 0.55), (0.62, 0, 0.42), (0.1, -0.12, 0.45)]]
    shape = parts[0]
    for p in parts[1:]:
        shape = Union(shape, p)
    return shape.set_fill(WHITE, opacity).set_stroke(width=0).scale(scale)


def sweat_drop(size=0.18):
    drop = Union(
        Circle(radius=size * 0.5),
        Polygon(P(-size * 0.45, size * 0.18), P(size * 0.45, size * 0.18), P(0, size * 1.05)),
    )
    return drop.set_fill("#81D4FA", 1).set_stroke("#0288D1", 2)


def bolt(height=3.0):
    pts = [(0.3, 1.5), (-0.35, 0.15), (0.05, 0.15), (-0.4, -1.5), (0.45, 0.35), (0.05, 0.35), (0.5, 1.5)]
    b = Polygon(*[P(x, y) for x, y in pts]).set_fill(YELLOW, 1).set_stroke(ORANGE, 4)
    return b.scale_to_fit_height(height)


def burst(n=14, r1=1.6, r2=1.0, color=YELLOW):
    pts = []
    for i in range(2 * n):
        a = PI * i / n
        r = r1 if i % 2 == 0 else r2
        r *= 1 + 0.12 * np.sin(5 * i)
        pts.append(P(r * np.cos(a), r * np.sin(a)))
    return Polygon(*pts).set_fill(color, 1).set_stroke(RED, 6)


def bubble(text, size=28, tail=LEFT, color=BLACK, bg=WHITE):
    """Comic speech bubble.  The tail tip is stored as ``bubble.tip``."""
    t = ar(text, size, color)
    w, h = t.width + 0.6, t.height + 0.5
    box = RoundedRectangle(corner_radius=min(0.3, h / 2 - 0.02), width=w, height=h)
    sx = -1 if np.allclose(tail, LEFT) else 1
    bx = sx * min(w * 0.25, 1.0)
    tip_pt = P(bx + sx * 0.35, -h / 2 - 0.45)
    tail_poly = Polygon(P(bx - 0.17, -h / 2 + 0.05), P(bx + 0.17, -h / 2 + 0.05), tip_pt)
    shape = Union(box, tail_poly).set_fill(bg, 1).set_stroke(BLACK, 3)
    t.move_to(box.get_center())
    tip = Dot(tip_pt, radius=0.01).set_opacity(0)
    g = VGroup(shape, t, tip)
    g.tip = tip
    return g


def place_bubble(b, point):
    b.shift(point - b.tip.get_center())
    return b


def caption(text, color=YELLOW, size=32):
    t = ar(text, size, color)
    if t.width > 12.4:
        t.scale_to_fit_width(12.4)
    bg = RoundedRectangle(corner_radius=0.2, width=t.width + 0.7, height=t.height + 0.35)
    bg.set_fill(BLACK, 0.62).set_stroke(width=0)
    g = VGroup(bg, t)
    t.move_to(bg)
    return g.to_edge(UP, buff=0.3)


# ---------------------------------------------------------------- characters
class Toon(VGroup):
    """Base class: swappable mouths and blinking eyes."""

    def setup_mouths(self, center, s=1.0, lip=LIP, start="smile", stroke=3):
        variants = {
            "smile": Arc(radius=0.12 * s, start_angle=1.2 * PI, angle=0.6 * PI, arc_center=center + UP * 0.06 * s)
            .set_stroke(BLACK, stroke)
            .set_fill(opacity=0),
            "open": Ellipse(width=0.14 * s, height=0.17 * s).move_to(center).set_fill(lip, 1).set_stroke(BLACK, 2),
            "o": Circle(radius=0.075 * s).move_to(center + DOWN * 0.01 * s).set_fill(lip, 1).set_stroke(BLACK, 2),
            "frown": Arc(radius=0.12 * s, start_angle=0.2 * PI, angle=0.6 * PI, arc_center=center + DOWN * 0.11 * s)
            .set_stroke(BLACK, stroke)
            .set_fill(opacity=0),
            "wavy": VMobject()
            .set_points_smoothly([center + P(x, 0.028 * s * np.sin(x * 75 / s)) for x in np.linspace(-0.13 * s, 0.13 * s, 9)])
            .set_stroke(BLACK, stroke)
            .set_fill(opacity=0),
        }
        grin = Arc(radius=0.17 * s, start_angle=PI, angle=PI, arc_center=center + UP * 0.05 * s)
        grin.add_line_to(grin.get_start())
        variants["grin"] = grin.set_fill(WHITE, 1).set_stroke(BLACK, stroke)
        self.mouth_styles = {k: v.copy() for k, v in variants.items()}
        self.mouth_slots = VGroup(*[v.copy().set_opacity(0) for v in variants.values()])
        self.mouth_keys = list(variants.keys())
        self.mouth = variants[start].copy()
        self.add(self.mouth_slots, self.mouth)

    def mouth_target(self, kind):
        slot = self.mouth_slots[self.mouth_keys.index(kind)]
        return slot.copy().match_style(self.mouth_styles[kind])

    def set_mouth(self, kind, run_time=0.2):
        return Transform(self.mouth, self.mouth_target(kind), run_time=run_time)

    def snap_mouth(self, kind):
        self.mouth.become(self.mouth_target(kind))
        return self

    def talk(self, duration=1.2, end="smile"):
        return Talk(self, run_time=duration, end=end)

    def blink(self):
        return Blink(self)

    @staticmethod
    def make_eye(pos, r=0.085):
        white = Circle(radius=r).move_to(pos).set_fill(WHITE, 1).set_stroke(BLACK, 1.5)
        pupil = Dot(pos + DOWN * 0.01, radius=r * 0.5, color=BLACK)
        shine = Dot(pos + UP * r * 0.3 + RIGHT * r * 0.25, radius=r * 0.16, color=WHITE)
        return VGroup(white, pupil, shine)


class Talk(Animation):
    """Mouth flaps open/closed, then settles on ``end`` (follows the toon if it moves)."""

    def __init__(self, toon, run_time=1.2, end="smile", period=0.14, **kw):
        self.toon = toon
        self.end, self.period = end, period
        super().__init__(toon.mouth, run_time=run_time, rate_func=linear, **kw)

    def interpolate_mobject(self, alpha):
        alpha = min(max(alpha, 0.0), 1.0)
        if alpha >= 1 - 1e-9:
            k = self.end
        else:
            k = "open" if int(alpha * self.run_time / self.period) % 2 == 0 else "smile"
        self.mobject.become(self.toon.mouth_target(k))


class Blink(Animation):
    def __init__(self, toon, run_time=0.18, **kw):
        self.toon = toon
        super().__init__(toon.eyes, run_time=run_time, rate_func=linear, **kw)

    def begin(self):
        self.h0 = self.toon.head_center.get_center().copy()
        super().begin()

    def interpolate_mobject(self, alpha):
        alpha = min(max(alpha, 0.0), 1.0)
        s = 1 - 0.92 * np.sin(PI * alpha)
        shift = self.toon.head_center.get_center() - self.h0
        self.mobject.become(self.starting_mobject.copy().shift(shift).stretch(s, 1))


class ArmSwing(Animation):
    def __init__(self, arm, theta, run_time=1.4, **kw):
        self.theta = theta
        self.pivot_pt = arm.pivot.get_center().copy()
        super().__init__(arm, run_time=run_time, rate_func=linear, **kw)

    def begin(self):
        self.pivot_pt = self.mobject.pivot.get_center().copy()
        super().begin()

    def interpolate_mobject(self, alpha):
        alpha = min(max(alpha, 0.0), 1.0)
        self.mobject.become(self.starting_mobject.copy().rotate(self.theta(alpha), about_point=self.pivot_pt))


class Teacher(Toon):
    """kind='m': math teacher (glasses, big moustache, bald with side hair).
    kind='f': physics teacher (hijab)."""

    def __init__(self, kind="m", helmet=True, soot=False, **kw):
        super().__init__(**kw)
        self.kind = kind
        skin = SOOT if soot else SKIN
        head_c = P(0, 0.9)
        self.head_center = Dot(head_c, radius=0.01).set_opacity(0)

        # legs & boots
        legs = VGroup()
        for sx in (-1, 1):
            leg = RoundedRectangle(corner_radius=0.1, width=0.34, height=0.62).move_to(P(0.24 * sx, -0.88))
            leg.set_fill(SUIT, 1).set_stroke(SUIT_LINE, 2.5)
            boot = RoundedRectangle(corner_radius=0.08, width=0.44, height=0.2).move_to(P(0.27 * sx, -1.22))
            boot.set_fill("#5B6670", 1).set_stroke(BLACK, 2)
            legs.add(leg, boot)

        # arms (each arm has an invisible shoulder pivot)
        self.arms = VGroup()
        for sx in (-1, 1):
            sleeve = RoundedRectangle(corner_radius=0.12, width=0.27, height=0.85).move_to(P(0.6 * sx, 0.02))
            sleeve.set_fill(SUIT, 1).set_stroke(SUIT_LINE, 2.5)
            glove = Circle(radius=0.15).move_to(P(0.6 * sx, -0.45)).set_fill("#9AA5B1", 1).set_stroke(BLACK, 2)
            pivot = Dot(P(0.58 * sx, 0.4), radius=0.01).set_opacity(0)
            arm = VGroup(sleeve, glove, pivot)
            arm.pivot = pivot
            arm.glove = glove
            arm.rotate(-sx * 8 * DEGREES, about_point=pivot.get_center())
            self.arms.add(arm)

        torso = RoundedRectangle(corner_radius=0.25, width=1.08, height=1.15).move_to(P(0, -0.02))
        torso.set_fill(SUIT, 1).set_stroke(SUIT_LINE, 2.5)
        panel = RoundedRectangle(corner_radius=0.06, width=0.42, height=0.3).move_to(P(-0.14, -0.05))
        panel.set_fill("#C9D3DD", 1).set_stroke(SUIT_LINE, 1.5)
        buttons = VGroup(*[Dot(radius=0.04, color=c) for c in (RED, GREEN, YELLOW)]).arrange(RIGHT, buff=0.06).move_to(panel)
        flag = dz_flag(0.17).move_to(P(0.27, 0.3))
        belt = Line(P(-0.53, -0.42), P(0.53, -0.42)).set_stroke(SUIT_LINE, 4)
        body = VGroup(torso, panel, buttons, flag, belt)
        if soot:
            body.add(*[
                Circle(radius=r).move_to(P(x, y)).set_fill(GREY_D, 0.45).set_stroke(width=0)
                for x, y, r in [(-0.3, 0.25, 0.14), (0.2, -0.3, 0.18), (0.35, 0.05, 0.08), (-0.1, -0.35, 0.1)]
            ])

        collar = RoundedRectangle(corner_radius=0.07, width=0.8, height=0.16).move_to(P(0, 0.5))
        collar.set_fill("#B0BAC4", 1).set_stroke(SUIT_LINE, 2)

        self.add(self.head_center, legs, self.arms[0], self.arms[1], body, collar)

        if kind == "m":
            ears = VGroup(*[Circle(radius=0.09).move_to(P(0.44 * sx, 0.88)).set_fill(skin, 1).set_stroke(BLACK, 1.5) for sx in (-1, 1)])
            head = Circle(radius=0.45).move_to(head_c).set_fill(skin, 1).set_stroke(BLACK, 2)
            if soot:
                hair = self._frizz(head_c, 0.42, 0.78, "#2A2A2A")
                tufts = VGroup()
            else:
                hair = VGroup(*[
                    Arc(radius=0.3 + 0.05 * i, start_angle=60 * DEGREES, angle=60 * DEGREES, arc_center=head_c + DOWN * (0.0 + 0.04 * i))
                    .set_stroke("#5D4A3C", 3)
                    for i in range(3)
                ])
                tufts = VGroup(*[
                    Ellipse(width=0.16, height=0.3).move_to(P(0.42 * sx, 1.02)).set_fill("#8D8D8D", 1).set_stroke(width=0)
                    for sx in (-1, 1)
                ])
            self.eyes = VGroup(self.make_eye(P(-0.16, 0.97), 0.075), self.make_eye(P(0.16, 0.97), 0.075))
            glasses = VGroup(
                Circle(radius=0.13).move_to(P(-0.16, 0.97)),
                Circle(radius=0.13).move_to(P(0.16, 0.97)),
                Line(P(-0.03, 0.99), P(0.03, 0.99)),
                Line(P(-0.29, 0.99), P(-0.42, 1.0)),
                Line(P(0.29, 0.99), P(0.42, 1.0)),
            ).set_stroke("#212121", 3).set_fill(opacity=0)
            nose = Ellipse(width=0.12, height=0.14).move_to(P(0, 0.82)).set_fill(SKIN_DARK if not soot else "#3E352F", 1).set_stroke(BLACK, 1.2)
            m_pts = [(-0.27, -0.01), (-0.14, 0.05), (0, 0.03), (0.14, 0.05), (0.27, -0.01), (0.13, -0.035), (0, -0.005), (-0.13, -0.035), (-0.27, -0.01)]
            mustache = VMobject().set_points_smoothly([P(x, 0.73 + y) for x, y in m_pts])
            mustache.set_fill(MUSTACHE if not soot else "#1F1A16", 1).set_stroke(BLACK, 1)
            self.add(ears, tufts, head, hair, self.eyes, glasses, nose)
            self.setup_mouths(P(0, 0.6), 1.25)
            self.add(mustache)
        else:
            hc = HIJAB_SOOT if soot else HIJAB
            back = Circle(radius=0.57).move_to(head_c + UP * 0.02).set_fill(hc, 1).set_stroke(BLACK, 2)
            drape = Polygon(P(-0.5, 0.78), P(0.5, 0.78), P(0.7, 0.3), P(-0.7, 0.3)).round_corners(0.08)
            drape.set_fill(hc, 1).set_stroke(BLACK, 2)
            face = Ellipse(width=0.7, height=0.8).move_to(head_c + DOWN * 0.02).set_fill(skin, 1).set_stroke(BLACK, 1.5)
            rim = Ellipse(width=0.76, height=0.86).move_to(face).set_stroke("#9B7BC8" if not soot else "#5A4A6E", 4).set_fill(opacity=0)
            self.eyes = VGroup(self.make_eye(P(-0.14, 0.95), 0.08), self.make_eye(P(0.14, 0.95), 0.08))
            lashes = VGroup(*[
                Line(P(0.2 * sx, 1.0), P(0.26 * sx, 1.05)).set_stroke(BLACK, 2) for sx in (-1, 1)
            ])
            cheeks = VGroup(*[Circle(radius=0.06).move_to(P(0.21 * sx, 0.8)).set_fill("#FF8A80", 0.45).set_stroke(width=0) for sx in (-1, 1)])
            nose = Arc(radius=0.05, start_angle=1.2 * PI, angle=0.6 * PI, arc_center=P(0, 0.86)).set_stroke(BLACK, 2)
            parts = [back, drape, face, rim, self.eyes, lashes, nose]
            if soot:
                fringe = self._frizz(head_c + UP * 0.05, 0.36, 0.46, "#2A2A2A", start=50, end=130, n=9)
                parts.insert(3, fringe)
                parts.append(Circle(radius=0.12).move_to(P(0.3, 1.25)).set_fill(GREY_D, 0.5).set_stroke(width=0))
            else:
                parts.append(cheeks)
            self.add(*parts)
            self.setup_mouths(P(0, 0.68), 1.15)

        self.helmet = VGroup()
        if helmet:
            dome = Circle(radius=0.68).move_to(head_c).set_fill("#BFE6FF", 0.16).set_stroke("#9AD0F5", 4)
            shine = Arc(radius=0.54, start_angle=100 * DEGREES, angle=45 * DEGREES, arc_center=head_c).set_stroke(WHITE, 5, opacity=0.8)
            self.helmet = VGroup(dome, shine)
            self.add(self.helmet)

    @staticmethod
    def _frizz(c, r1, r2, color, start=15, end=165, n=13):
        pts = [c + r1 * np.array([np.cos(start * DEGREES), np.sin(start * DEGREES), 0])]
        angs = np.linspace(start, end, 2 * n + 1)
        for i, a in enumerate(angs):
            r = r2 * (1 + 0.15 * np.sin(3 * i)) if i % 2 else r1
            pts.append(c + r * np.array([np.cos(a * DEGREES), np.sin(a * DEGREES), 0]))
        pts.append(c + r1 * np.array([np.cos(end * DEGREES), np.sin(end * DEGREES), 0]))
        pts.append(c)
        return Polygon(*pts).set_fill(color, 1).set_stroke(BLACK, 1.5)

    def wave(self, side=1, times=2, angle=110 * DEGREES, run_time=1.4):
        arm = self.arms[1 if side > 0 else 0]
        sgn = 1 if side > 0 else -1

        def theta(a):
            up = min(1.0, a / 0.2, (1 - a) / 0.2)
            return sgn * (angle * smooth(max(0.0, up)) - 25 * DEGREES * np.sin(times * TAU * a) * max(0.0, up))

        return ArmSwing(arm, theta, run_time=run_time)

    def raise_arm(self, side=1, angle=150 * DEGREES, run_time=0.4):
        arm = self.arms[1 if side > 0 else 0]
        sgn = 1 if side > 0 else -1
        return Rotate(arm, sgn * angle, about_point=arm.pivot.get_center(), run_time=run_time)

    def head_top(self):
        return self.head_center.get_center() + UP * 0.5 * self.height / 3.0


class Student(Toon):
    def __init__(self, shirt=BLUE_D, hair="short", skin=SKIN, hair_color="#2B1B12", **kw):
        super().__init__(**kw)
        hc = P(0, 0.3)
        self.head_center = Dot(hc, radius=0.01).set_opacity(0)
        body = RoundedRectangle(corner_radius=0.35, width=1.25, height=1.1).move_to(P(0, -0.55))
        body.set_fill(shirt, 1).set_stroke(BLACK, 2)
        collar = Polygon(P(-0.18, -0.02), P(0.18, -0.02), P(0, -0.22)).set_fill(WHITE, 1).set_stroke(BLACK, 1.5)
        head = Circle(radius=0.42).move_to(hc).set_fill(skin, 1).set_stroke(BLACK, 2)
        back, front = VGroup(), VGroup()
        if hair == "short":
            cap = Intersection(Circle(radius=0.45).move_to(hc), Rectangle(width=1.2, height=0.6).move_to(hc + UP * 0.42))
            front.add(cap.set_fill(hair_color, 1).set_stroke(BLACK, 1.5))
        elif hair == "curly":
            for a in np.linspace(15, 165, 8):
                d = np.array([np.cos(a * DEGREES), np.sin(a * DEGREES), 0])
                front.add(Circle(radius=0.15).move_to(hc + 0.42 * d).set_fill(hair_color, 1).set_stroke(BLACK, 1.2))
        elif hair == "pony":
            back.add(Ellipse(width=0.3, height=0.6).move_to(hc + P(0.45, -0.1)).rotate(-20 * DEGREES).set_fill(hair_color, 1).set_stroke(BLACK, 1.5))
            cap = Intersection(Circle(radius=0.45).move_to(hc), Rectangle(width=1.2, height=0.62).move_to(hc + UP * 0.4))
            front.add(cap.set_fill(hair_color, 1).set_stroke(BLACK, 1.5))
            front.add(Circle(radius=0.07).move_to(hc + P(0.36, 0.12)).set_fill(PINK, 1).set_stroke(width=0))
        elif hair == "hijab":
            back.add(Circle(radius=0.52).move_to(hc).set_fill(hair_color, 1).set_stroke(BLACK, 2))
            back.add(Polygon(P(-0.45, 0.15), P(0.45, 0.15), P(0.6, -0.25), P(-0.6, -0.25)).round_corners(0.06).set_fill(hair_color, 1).set_stroke(BLACK, 2))
            head = Ellipse(width=0.66, height=0.76).move_to(hc).set_fill(skin, 1).set_stroke(BLACK, 1.5)
        self.eyes = VGroup(self.make_eye(P(-0.14, 0.35), 0.075), self.make_eye(P(0.14, 0.35), 0.075))
        self.sweat = sweat_drop(0.2).move_to(hc + P(0.38, 0.2)).set_opacity(0)
        self.add(self.head_center, back, body, collar, head, front, self.eyes)
        self.setup_mouths(P(0, 0.12), 0.9)
        self.add(self.sweat)


class Rocket(VGroup):
    def __init__(self, with_minis=True, **kw):
        super().__init__(**kw)
        body = Ellipse(width=1.3, height=3.4).set_fill("#F5F5F5", 1).set_stroke("#546E7A", 4)
        nose = Intersection(body.copy(), Rectangle(width=2, height=1.2).move_to(P(0, 1.7)))
        nose.set_fill("#E53935", 1).set_stroke("#546E7A", 4)
        stripe = Intersection(body.copy(), Rectangle(width=2, height=0.22).move_to(P(0, -0.78)))
        stripe.set_fill("#E53935", 1).set_stroke(width=0)
        fins = VGroup()
        for sx in (-1, 1):
            fins.add(
                Polygon(P(-0.55 * sx, -0.5), P(-1.1 * sx, -1.35), P(-1.1 * sx, -1.95), P(-0.3 * sx, -1.5))
                .round_corners(0.06)
                .set_fill("#E53935", 1)
                .set_stroke("#8E1B1B", 3)
            )
        nozzle = Polygon(P(-0.28, -1.6), P(0.28, -1.6), P(0.4, -1.98), P(-0.4, -1.98)).set_fill("#607D8B", 1).set_stroke("#37474F", 3)
        cfin = Ellipse(width=0.16, height=0.9).move_to(P(0, -1.45)).set_fill("#B71C1C", 1).set_stroke("#8E1B1B", 2)
        windows = VGroup(*[
            Circle(radius=0.27).move_to(P(0, y)).set_fill("#81D4FA", 1).set_stroke("#9E9E9E", 7) for y in (0.55, -0.12)
        ])
        flag = dz_flag(0.17).move_to(P(0, -0.52))
        self.minis = VGroup()
        if with_minis:
            m = VGroup(
                Circle(radius=0.16).set_fill(SKIN, 1).set_stroke(BLACK, 1.5),
                Circle(radius=0.05).shift(P(-0.06, 0.03)).set_stroke(BLACK, 1.5),
                Circle(radius=0.05).shift(P(0.06, 0.03)).set_stroke(BLACK, 1.5),
                Ellipse(width=0.18, height=0.05).shift(P(0, -0.06)).set_fill(MUSTACHE, 1).set_stroke(width=0),
            ).move_to(windows[0])
            f = VGroup(
                Circle(radius=0.19).set_fill(HIJAB, 1).set_stroke(BLACK, 1.5),
                Ellipse(width=0.22, height=0.26).set_fill(SKIN, 1).set_stroke(width=0),
                Dot(P(-0.05, 0.03), radius=0.022, color=BLACK),
                Dot(P(0.05, 0.03), radius=0.022, color=BLACK),
                Arc(radius=0.05, start_angle=1.2 * PI, angle=0.6 * PI, arc_center=P(0, -0.02)).set_stroke(BLACK, 1.5),
            ).move_to(windows[1])
            self.minis.add(m, f)
        shine = VGroup(*[
            Arc(radius=0.2, start_angle=100 * DEGREES, angle=50 * DEGREES, arc_center=w.get_center()).set_stroke(WHITE, 3, opacity=0.8)
            for w in windows
        ])
        self.nose_pt = Dot(P(0, 1.7), radius=0.01).set_opacity(0)
        self.tail_pt = Dot(P(0, -1.98), radius=0.01).set_opacity(0)
        self.base_len = 3.68
        self.add(nozzle, fins, body, nose, stripe, cfin, windows, self.minis, shine, flag, self.nose_pt, self.tail_pt)

    def axis(self):
        nose, tail = self.nose_pt.get_center(), self.tail_pt.get_center()
        v = tail - nose
        L = np.linalg.norm(v)
        return nose, tail, v / L, L / self.base_len


def flame_for(rocket, length=1.1, colors=("#FF6D00", "#FFD54F", "#FFFFFF")):
    """Flickering exhaust that follows the rocket every frame (add it *behind* the rocket)."""
    flame = VGroup(VMobject(), VMobject(), VMobject())
    flame.on = True
    flame.length = length

    def upd(m, dt):
        if not m.on:
            for sm in m:
                sm.set_points(np.zeros((0, 3)))
            return
        _, tail, d, k = rocket.axis()
        perp = np.array([-d[1], d[0], 0])
        f = 0.78 + 0.4 * np.random.rand()
        for i, (sm, col) in enumerate(zip(m, colors)):
            w = 0.36 * k * (1 - 0.3 * i)
            h = m.length * k * f * (1 - 0.28 * i)
            pts = [
                tail + perp * w,
                tail + perp * w * 0.75 + d * h * 0.4,
                tail + d * h,
                tail - perp * w * 0.75 + d * h * 0.4,
                tail - perp * w,
                tail + perp * w,
            ]
            sm.set_points_smoothly(pts)
            sm.set_fill(col, 0.95 if i < 2 else 0.8).set_stroke(width=0)

    flame.add_updater(upd)
    return flame


def plasma_for(rocket):
    """Re-entry fire around the nose of the rocket."""
    shell = VGroup(VMobject(), VMobject(), VMobject())
    shell.on = True

    def upd(m, dt):
        nose, tail, d, k = rocket.axis()
        perp = np.array([-d[1], d[0], 0])
        for i, (sm, col) in enumerate(zip(m, ("#FF3D00", "#FF9100", "#FFEA00"))):
            if not m.on:
                sm.set_points(np.zeros((0, 3)))
                continue
            f = 0.85 + 0.3 * np.random.rand()
            front = 0.55 * k * (1 - 0.25 * i)
            wide = (1.15 - 0.25 * i) * k * f
            back = (4.4 - 0.9 * i) * k * f
            pts = [
                nose - d * front,
                nose + perp * wide * 0.8 - d * 0.1 * k,
                nose + perp * wide * 0.9 + d * back * 0.45,
                nose + d * back,
                nose - perp * wide * 0.9 + d * back * 0.45,
                nose - perp * wide * 0.8 - d * 0.1 * k,
                nose - d * front,
            ]
            sm.set_points_smoothly(pts)
            sm.set_fill(col, 0.55 + 0.15 * i).set_stroke(width=0)

    shell.add_updater(upd)
    return shell


class Particles(VGroup):
    """Tiny particle system for smoke puffs and trails."""

    def __init__(self, source, rate=20.0, life=1.4, color=GREY_B, r0=0.08, r1=0.45, opacity=0.7, velocity=None, seed=0, **kw):
        super().__init__(**kw)
        self.source = source
        self.rate = rate
        self.life = life
        self.pcolor = color
        self.r0, self.r1 = r0, r1
        self.popacity = opacity
        self.velocity = velocity or (lambda rng: np.array([rng.uniform(-0.3, 0.3), rng.uniform(0.2, 0.6), 0]))
        self.rng = np.random.default_rng(seed)
        self.emitting = True
        self.acc = 0.0
        self._owner_id = id(self)
        self.add_updater(self._upd)

    def burst(self, n, at=None):
        for _ in range(n):
            self._spawn(at)

    def _spawn(self, at=None):
        p0 = self.source() if at is None else at
        if p0 is None:
            return
        c = Circle(radius=self.r0).move_to(p0 + np.array([*self.rng.normal(0, 0.06, 2), 0]))
        col = self.pcolor if isinstance(self.pcolor, (str, ManimColor)) else self.rng.choice(self.pcolor)
        c.set_fill(col, self.popacity).set_stroke(width=0)
        c.age, c.r = 0.0, self.r0
        c.vel = self.velocity(self.rng)
        c.lifetime = self.life * self.rng.uniform(0.75, 1.2)
        self.add(c)

    def _upd(self, m, dt):
        # copies made by animations (deep copies) must not evolve on their own
        if dt <= 0 or id(self) != self._owner_id:
            return
        for p in list(self.submobjects):
            p.age += dt
            if p.age >= p.lifetime:
                self.remove(p)
                continue
            a = p.age / p.lifetime
            p.shift(p.vel * dt)
            nr = self.r0 + (self.r1 - self.r0) * np.sqrt(a)
            p.scale(nr / p.r)
            p.r = nr
            p.set_fill(opacity=self.popacity * (1 - a))
        if self.emitting:
            self.acc += self.rate * dt
            while self.acc >= 1:
                self.acc -= 1
                self._spawn()


def make_stars(n=200, seed=1, w=16.5, h=9.5):
    rng = np.random.default_rng(seed)
    stars = VGroup()
    for _ in range(n):
        d = Dot(P(rng.uniform(-w / 2, w / 2), rng.uniform(-h / 2, h / 2)), radius=rng.uniform(0.008, 0.035), color=WHITE)
        d.base_op = rng.uniform(0.35, 1.0)
        d.set_opacity(d.base_op)
        d.depth = rng.uniform(0.3, 1.0)
        d.phase = rng.uniform(0, TAU)
        stars.add(d)
    stars.t = 0.0
    stars.vx = ValueTracker(0.0)
    stars.half_w = w / 2

    def upd(m, dt):
        m.t += dt
        v = m.vx.get_value()
        for d in m:
            if v:
                d.shift(LEFT * v * d.depth * dt)
                x = d.get_x()
                if x < -m.half_w:
                    d.shift(RIGHT * 2 * m.half_w)
                elif x > m.half_w:
                    d.shift(LEFT * 2 * m.half_w)
            d.set_opacity(d.base_op * (0.55 + 0.45 * np.sin(2.2 * m.t * d.depth + d.phase) ** 2))

    stars.add_updater(upd)
    return stars


def earth(radius=2.5, seed=3):
    rng = np.random.default_rng(seed)
    ocean = Circle(radius=radius).set_fill("#1E88E5", 1).set_stroke("#90CAF9", 3)
    land = VGroup()
    for _ in range(6):
        c = P(*rng.uniform(-0.75, 0.75, 2) * radius)
        k = 9
        rs = rng.uniform(0.18, 0.42, k) * radius
        pts = [c + r * np.array([np.cos(a), np.sin(a), 0]) for r, a in zip(rs, np.linspace(0, TAU, k, endpoint=False))]
        blob = VMobject().set_points_smoothly(pts + [pts[0]])
        clipped = Intersection(blob, Circle(radius=radius * 0.995))
        land.add(clipped.set_fill("#43A047", 1).set_stroke(width=0))
    clouds = VGroup(*[
        cloud(rng.uniform(0.25, 0.45) * radius / 2.5, 0.75).move_to(P(*rng.uniform(-0.6, 0.6, 2) * radius)) for _ in range(4)
    ])
    halo = VGroup(*[Circle(radius=radius * (1 + 0.04 * i)).set_stroke("#64B5F6", 6, opacity=0.25 - 0.05 * i) for i in range(4)])
    return VGroup(halo, ocean, land, clouds)


def school_scene(flag_t=None):
    """Sky, ground, high-school building with a waving Algerian flag."""
    sky = Rectangle(width=17, height=10).set_fill(["#4FC3F7", "#B3E5FC"], 1).set_stroke(width=0)
    sky.set_sheen_direction(DOWN)
    sun = VGroup(
        *[Line(ORIGIN, 1.0 * np.array([np.cos(a), np.sin(a), 0])).shift(np.array([np.cos(a), np.sin(a), 0]) * 0.75).set_stroke("#FFD54F", 6) for a in np.linspace(0, TAU, 12, endpoint=False)],
        Circle(radius=0.6).set_fill("#FFEB3B", 1).set_stroke("#FBC02D", 4),
    ).move_to(P(-5.6, 3.0))
    clouds = VGroup(cloud(0.9).move_to(P(-2.2, 3.1)), cloud(0.7).move_to(P(4.8, 3.3)), cloud(0.6).move_to(P(1.6, 2.6)))
    ground = Rectangle(width=17, height=2.6).set_fill("#7CB342", 1).set_stroke(width=0).move_to(P(0, -3.4))
    yard = Rectangle(width=17, height=0.55).set_fill("#BCAAA4", 1).set_stroke(width=0).move_to(P(0, -2.25))

    bx, by, bw, bh = 3.4, -0.25, 6.6, 3.4
    building = Rectangle(width=bw, height=bh).move_to(P(bx, by)).set_fill("#F3E5AB", 1).set_stroke("#8D6E63", 4)
    roof = Rectangle(width=bw + 0.4, height=0.3).move_to(P(bx, by + bh / 2 + 0.15)).set_fill("#A1887F", 1).set_stroke("#6D4C41", 3)
    wins = VGroup()
    for r in range(2):
        for c in range(5):
            if r == 0 and c == 2:
                continue
            win = Rectangle(width=0.7, height=0.7).move_to(P(bx - 2.5 + 1.25 * c, by + 0.75 - 1.25 * r))
            win.set_fill("#81D4FA", 1).set_stroke("#5D4037", 4)
            wins.add(win, Line(win.get_top(), win.get_bottom()).set_stroke("#5D4037", 2))
    door = Rectangle(width=0.9, height=1.3).move_to(P(bx, by - bh / 2 + 0.65)).set_fill("#6D4C41", 1).set_stroke("#3E2723", 3)
    sign_t = ar("ثانوية الأمل", 26, "#3E2723")
    sign = VGroup(RoundedRectangle(corner_radius=0.1, width=sign_t.width + 0.5, height=sign_t.height + 0.25).set_fill(WHITE, 1).set_stroke("#3E2723", 3), sign_t)
    sign_t.move_to(sign[0])
    sign.move_to(P(bx, by + 0.75))
    pole = Line(P(bx + 2.6, by + bh / 2 + 0.3), P(bx + 2.6, by + bh / 2 + 2.0)).set_stroke(GREY_C, 5)
    flag = dz_flag(0.6)
    for sm in flag.family_members_with_points():
        sm.insert_n_curves(24)
    flag.next_to(pole.get_top(), RIGHT, buff=0).shift(DOWN * 0.3)
    base = flag.copy()
    x0 = flag.get_left()[0]
    flag.t = 0.0

    def wave(m, dt):
        m.t += dt
        tt = m.t

        def f(p):
            dx = p[0] - x0
            return p + UP * 0.07 * np.sin(4 * dx - 5 * tt) * dx

        m.become(base.copy().apply_function(f))
        m.t = tt

    flag.add_updater(wave)
    school = VGroup(building, roof, wins, door, sign, pole, flag)
    return VGroup(sky, sun, clouds, ground, yard, school)
