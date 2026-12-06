"""مهمة السوجي — a short comic Manim video.

Two teachers fly to space to fetch the exam "sujet", crash back at school,
and bring it to their students: the exam is tomorrow, Monday.

Render (see render.sh for the full pipeline with music):
    manim -qh --frame_rate 30 mission_sujet.py MissionSujet
Render one part only while editing (1..7):
    ONLY=5 manim -ql mission_sujet.py MissionSujet
"""

from __future__ import annotations

import json
import os
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

import sfx  # noqa: E402
from characters import *  # noqa: E402,F403

sfx.build_all()


def snd(name):
    return str(sfx.ASSETS / f"{name}.wav")


def full_rect(color=BLACK, opacity=1.0):
    return Rectangle(width=17, height=10).set_fill(color, opacity).set_stroke(width=0)


class SubFade(Animation):
    """Fade a sub-mobject (part of a bigger group) out or back in, keeping its style."""

    def __init__(self, mob, out=True, run_time=0.3, **kw):
        if not hasattr(mob, "_saved_style"):
            mob._saved_style = mob.copy()
        self.out = out
        super().__init__(mob, run_time=run_time, **kw)

    def begin(self):
        self.full = self.mobject._saved_style.copy()
        for a, b in zip(self.full.family_members_with_points(), self.mobject.family_members_with_points()):
            a.points = np.array(b.points)
        self.empty = self.full.copy().set_opacity(0)
        super().begin()

    def interpolate_mobject(self, alpha):
        a = self.rate_func(min(max(alpha, 0.0), 1.0))
        src, dst = (self.full, self.empty) if self.out else (self.empty, self.full)
        for sm, m1, m2 in zip(
            self.mobject.family_members_with_points(), src.family_members_with_points(), dst.family_members_with_points()
        ):
            sm.interpolate(m1, m2, a)


class MissionSujet(MovingCameraScene):
    def construct(self):
        self.marks = {}
        self.shake = ValueTracker(0.0)
        frame = self.camera.frame
        home = frame.get_center().copy()
        rng = np.random.default_rng(11)

        def shake_upd(m, dt):
            a = self.shake.get_value()
            off = np.array([rng.uniform(-a, a), rng.uniform(-a, a), 0.0]) if a > 0 else ORIGIN
            m.move_to(home + off)

        frame.add_updater(shake_upd)
        self.add(frame)

        only = os.environ.get("ONLY")
        parts = [self.part1_title, self.part2_launch, self.part3_space, self.part4_reentry,
                 self.part5_crash, self.part6_classroom, self.part7_end]
        for i, part in enumerate(parts, start=1):
            if only and str(i) not in only.split(","):
                continue
            self.mark(f"part{i}")
            part()
            self.reset()
        self.mark("end")
        out = HERE / "media" / "marks.json"
        out.parent.mkdir(exist_ok=True)
        out.write_text(json.dumps(self.marks, indent=1))

    # ------------------------------------------------------------ helpers
    def mark(self, name):
        self.marks[name] = round(self.renderer.time, 3)

    def sfx(self, name, gain=0.0, offset=0.0):
        self.add_sound(snd(name), time_offset=offset, gain=gain)

    def reset(self):
        self.shake.set_value(0)
        self.clear()
        self.add(self.camera.frame)

    def fade_all(self, run_time=0.6):
        mobs = [m for m in self.mobjects if m is not self.camera.frame]
        if mobs:
            self.play(*[FadeOut(m) for m in mobs], run_time=run_time)

    def tip_above(self, toon, extra=0.0, dx=0.1):
        s = getattr(toon, "s", 1.0)
        return toon.head_center.get_center() + UP * (0.78 * s + extra) + RIGHT * dx

    def say(self, toon, text, tail=LEFT, size=28, talk=1.2, hold=1.0, extra=0.0, dx=None, end="smile", sound="pop"):
        if dx is None:
            dx = 0.1 if np.allclose(tail, LEFT) else -0.1
        b = place_bubble(bubble(text, size, tail), self.tip_above(toon, extra, dx))
        # keep the bubble inside the frame
        if b.get_left()[0] < -6.95:
            b.shift(RIGHT * (-6.95 - b.get_left()[0]))
        if b.get_right()[0] > 6.95:
            b.shift(LEFT * (b.get_right()[0] - 6.95))
        if sound:
            self.sfx(sound)
        self.play(GrowFromPoint(b, b.tip.get_center()), run_time=0.25)
        if talk:
            self.play(toon.talk(talk, end))
        if hold:
            self.wait(hold)
        return b

    # ------------------------------------------------------------ part 1
    def part1_title(self):
        bg = full_rect("#070B1F")
        stars = make_stars(230, seed=2)
        title = ar("مهمة السوجي", 110, YELLOW)
        title.set_stroke(ORANGE, 3, background=True)
        title.shift(UP * 0.6)
        sub = ar("أساتذة راحوا للفضاء باش يجيبوا سوجي الاختبار!", 34, WHITE).next_to(title, DOWN, buff=0.55)
        self.add(bg)
        self.play(FadeIn(stars), run_time=0.6)
        self.sfx("sparkle")
        self.play(Write(title), run_time=1.6)
        self.play(FadeIn(sub, shift=UP * 0.3), run_time=0.6)
        r = Rocket().scale(0.32).rotate(-PI / 2 + 0.12).move_to(P(-9, -2.6))
        fl = flame_for(r, 1.5)
        self.add(fl, r)
        self.sfx("whoosh", offset=0.2)
        self.play(r.animate.move_to(P(9, -1.5)), run_time=1.3, rate_func=linear)
        self.wait(0.8)
        self.sfx("whoosh", -4)
        self.fade_all(0.6)

    # ------------------------------------------------------------ part 2
    def part2_launch(self):
        world = school_scene()
        pad = RoundedRectangle(corner_radius=0.05, width=2.6, height=0.18).set_fill(GREY_D, 1).set_stroke(BLACK, 2).move_to(P(-5, -2.14))
        rocket = Rocket(with_minis=False).move_to(P(-5, -0.2))
        minis = Rocket().minis.shift(rocket.nose_pt.get_center() - P(0, 1.7))
        flame = flame_for(rocket, 1.4)
        flame.on = False
        self.add(world, pad, flame, rocket)
        self.play(FadeIn(world), FadeIn(pad), FadeIn(rocket), run_time=0.8)

        cap = caption("الأحد الصباح... الاختبار غدوة والسوجي مازال ما وصلش!")
        self.play(FadeIn(cap, shift=DOWN * 0.2), run_time=0.5)

        m = Teacher("m").scale(1.15)
        f = Teacher("f").scale(1.15)
        m.s = f.s = 1.15
        m.move_to(P(-2.75, -0.62))
        f.move_to(P(-0.2, -0.62))
        self.sfx("whoosh", -6)
        self.play(FadeIn(m, shift=LEFT * 1.5), FadeIn(f, shift=LEFT * 1.5), run_time=0.7)
        tags = VGroup()
        for t, txt in ((m, "أستاذ الرياضيات"), (f, "أستاذة الفيزياء")):
            lab = ar(txt, 19, WHITE)
            pill = RoundedRectangle(corner_radius=0.15, width=lab.width + 0.3, height=lab.height + 0.2).set_fill(BLACK, 0.65).set_stroke(width=0)
            tg = VGroup(pill, lab)
            lab.move_to(pill)
            tg.next_to(t, DOWN, buff=0.12)
            tags.add(tg)
        self.play(FadeIn(tags), run_time=0.4)
        self.play(m.blink(), f.blink())

        b = self.say(m, "السوجي راه في الفضاء! يلا نروحو نجيبوه!", tail=LEFT, size=26, talk=1.4, hold=1.0)
        self.play(FadeOut(b), run_time=0.2)
        b = self.say(f, "يلا! قبل ما يفيقو بينا التلاميذ!", tail=LEFT, size=26, talk=1.2, hold=0.9, end="grin")
        self.play(FadeOut(b), FadeOut(tags), FadeOut(cap), run_time=0.25)
        self.play(m.wave(side=1, times=2, run_time=1.0))

        # into the rocket
        w0, w1 = minis[0].get_center(), minis[1].get_center()
        self.sfx("pop")
        self.sfx("pop", offset=0.25)
        self.play(m.animate.scale(0.1).move_to(w0), f.animate.scale(0.1).move_to(w1), run_time=0.7, rate_func=rush_into)
        self.remove(m, f)
        self.play(FadeIn(minis, scale=1.5), run_time=0.3)
        rocket.add(minis)

        # countdown
        for n in ("3", "2", "1"):
            num = Text(n, font="DejaVu Sans", weight=BOLD, font_size=120, color=WHITE).set_stroke(BLACK, 6, background=True)
            num.move_to(P(1.3, 1.6))
            self.sfx("beep")
            self.play(FadeIn(num, scale=1.8), run_time=0.25)
            self.wait(0.35)
            self.play(FadeOut(num, scale=0.6), run_time=0.2)
        go = ar("انطلاق!", 80, YELLOW).set_stroke(RED, 4, background=True).move_to(P(1.3, 1.6))
        self.sfx("beep_go")
        self.sfx("rumble", offset=0.1)
        self.play(FadeIn(go, scale=2), run_time=0.25)

        smoke = Particles(
            lambda: rocket.tail_pt.get_center(),
            rate=45, life=1.8, color=[GREY_A, GREY_B, WHITE], r0=0.18, r1=0.9, opacity=0.85,
            velocity=lambda g: np.array([g.uniform(-2.2, 2.2), g.uniform(-0.1, 0.5), 0]),
        )
        self.add(smoke)
        flame.on = True
        self.shake.set_value(0.06)
        self.play(FadeOut(go), run_time=1.0)
        self.play(rocket.animate.shift(UP * 9.5), run_time=2.0, rate_func=rush_into)
        smoke.emitting = False
        self.shake.set_value(0.0)
        self.wait(0.8)
        self.sfx("whoosh")
        self.fade_all(0.5)

    # ------------------------------------------------------------ part 3
    def part3_space(self):
        bg = full_rect("#05081A")
        stars = make_stars(240, seed=5)
        stars.vx.set_value(5)
        rocket = Rocket().scale(0.55).rotate(-PI / 2).move_to(P(-9.5, 2.85))
        flame = flame_for(rocket, 1.6)
        self.add(bg, stars, flame, rocket)
        cap = caption("في الفضاء... بعيد على الثانوية بزاف")
        self.sfx("whoosh")
        self.play(rocket.animate.move_to(P(-4.8, 2.85)), FadeIn(cap), run_time=1.6, rate_func=smooth)
        self.wait(0.6)

        # the planet of sujets
        planet = Circle(radius=1.9).set_fill("#7E57C2", 1).set_stroke("#B39DDB", 4)
        craters = VGroup(*[
            Circle(radius=r).move_to(P(x, y)).set_fill("#5E35B1", 1).set_stroke("#4527A0", 2)
            for x, y, r in [(-0.7, 0.6, 0.35), (0.6, -0.5, 0.45), (0.2, 1.1, 0.18), (-0.5, -1.0, 0.22), (1.1, 0.5, 0.15)]
        ])
        ring = Ellipse(width=5.2, height=1.0).set_stroke("#FFD54F", 6, opacity=0.8).rotate(-12 * DEGREES)
        plabel = ar("كوكب السوجيات", 28, "#FFE082").next_to(planet, DOWN, buff=0.35)
        pgroup = VGroup(ring, planet, craters, plabel).move_to(P(4.9 + 6, -0.4))
        orbit = VGroup(*[sujet_paper(0.32, 0.42) for _ in range(5)])
        orbit.t = 0.0

        def orbit_upd(m, dt):
            m.t += dt
            c = planet.get_center()
            for i, pp in enumerate(m):
                a = 0.7 * m.t + i * TAU / len(m)
                pp.move_to(c + P(2.6 * np.cos(a), 0.55 * np.sin(a) - 0.5 * np.cos(a) * 0.2))
                pp.set_z_index(1 if np.sin(a) < 0 else -1)

        orbit.add_updater(orbit_upd)
        golden = sujet_paper(0.9, 1.15)
        halo = glow(golden, YELLOW, 9, 1.0)
        prize = VGroup(halo, golden).move_to(P(1.9 + 6, 1.4))
        prize.t = 0.0

        def bob(m, dt):
            m.t += dt
            m.shift(UP * 0.18 * (np.sin(2 * m.t) - np.sin(2 * (m.t - dt))))
            m.rotate(0.12 * (np.cos(1.5 * m.t) - np.cos(1.5 * (m.t - dt))))

        prize.add_updater(bob)
        self.add(orbit, pgroup, prize)
        self.play(
            pgroup.animate.shift(LEFT * 6), prize.animate.shift(LEFT * 6),
            stars.vx.animate.set_value(0), FadeOut(cap), run_time=2.0,
        )
        flame.on = False
        self.sfx("sparkle", -4)
        self.play(Indicate(prize, color=YELLOW, scale_factor=1.15), run_time=0.8)

        # spacewalk
        m = Teacher("m")
        f = Teacher("f")
        m.s = f.s = 1.0
        door = rocket.get_center()
        m.move_to(door).scale(0.2)
        f.move_to(door).scale(0.2)
        self.play(SubFade(rocket.minis, out=True), run_time=0.2)
        self.sfx("pop")
        self.play(m.animate.scale(5).move_to(P(-1.3, -0.8)), f.animate.scale(5).move_to(P(-4.6, -1.3)), run_time=1.0)
        for t in (m, f):
            t.t = 0.0
            t.phase = np.random.uniform(0, 3)

            def drift(mm, dt):
                mm.t += dt
                mm.shift(UP * 0.08 * (np.sin(1.6 * mm.t + mm.phase) - np.sin(1.6 * (mm.t - dt) + mm.phase)))

            t.add_updater(drift)

        b = self.say(m, "أرواح لهنا يا السوجي!", tail=RIGHT, size=28, talk=1.0, hold=0.3)
        # the sujet dodges
        m.clear_updaters()
        f.clear_updaters()
        target = golden.get_center()
        self.play(FadeOut(b), m.animate.move_to(target + LEFT * 0.4 + DOWN * 0.4), run_time=0.7, rate_func=rush_into)
        self.sfx("boing")
        self.play(prize.animate.shift(UP * 1.1 + RIGHT * 1.0), run_time=0.35, rate_func=rush_from)
        self.sfx("slide_down", -6, offset=0.05)
        self.play(Rotate(m, angle=-1.5 * TAU - PI, about_point=m.get_center()), run_time=1.0)
        self.play(m.animate.move_to(P(1.0, -2.3)), run_time=0.7)
        self.play(m.set_mouth("o"), run_time=0.2)

        b = self.say(f, "بالفيزياء يا أستاذ... قانون الجاذبية!", tail=LEFT, size=26, talk=1.4, hold=0.4, end="grin")
        self.play(FadeOut(b), f.raise_arm(side=1, angle=125 * DEGREES), run_time=0.4)
        hand = f.arms[1].glove.get_center()
        rays = VGroup(*[
            Arc(radius=0.35 + 0.35 * i, start_angle=-35 * DEGREES, angle=70 * DEGREES, arc_center=hand).set_stroke(YELLOW, 4)
            for i in range(4)
        ])
        rays.rotate(np.arctan2(*(golden.get_center() - hand)[[1, 0]]), about_point=hand)
        self.play(Create(rays, lag_ratio=0.25), run_time=0.6)
        prize.clear_updaters()
        self.sfx("sparkle")
        self.play(prize.animate.scale(0.55).move_to(hand + UP * 0.45 + RIGHT * 0.2), FadeOut(rays), run_time=1.0)
        self.play(m.set_mouth("smile"), m.blink(), run_time=0.3)
        self.wait(0.5)

        # back in the rocket and home
        self.sfx("pop")
        self.play(
            m.animate.scale(0.1).move_to(rocket.get_center()),
            f.animate.scale(0.1).move_to(rocket.get_center()),
            prize.animate.scale(0.1).move_to(rocket.get_center()),
            run_time=0.7, rate_func=rush_into,
        )
        self.remove(m, f, prize)
        self.play(SubFade(rocket.minis, out=False), run_time=0.2)
        self.play(Rotate(rocket, PI, axis=UP, about_point=rocket.get_center()), run_time=0.6)
        flame.on = True
        self.sfx("whoosh")
        self.play(rocket.animate.move_to(P(-10, 2.6)), stars.vx.animate.set_value(-6), run_time=1.2, rate_func=rush_into)
        self.fade_all(0.4)

    # ------------------------------------------------------------ part 4
    def part4_reentry(self):
        bg = full_rect("#05081A")
        stars = make_stars(200, seed=8)
        globe = earth(3.4).move_to(P(4.6, -3.3))
        rocket = Rocket().scale(0.42)
        start, aim = P(-7.6, 3.6), P(1.4, -0.4)
        d = aim - start
        rocket.rotate(np.arctan2(d[1], d[0]) - PI / 2).move_to(start)
        flame = flame_for(rocket, 1.4)
        plasma = plasma_for(rocket)
        plasma.on = False
        self.add(bg, stars, globe, plasma, flame, rocket)
        cap = caption("الرجوع للأرض... ودخلو للغلاف الجوي!")
        self.sfx("whoosh")
        self.play(FadeIn(globe), FadeIn(cap), rocket.animate.move_to(start + 0.35 * d), run_time=1.6)

        red = full_rect(RED, 0.0)
        red.t = 0.0

        def pulse(m, dt):
            m.t += dt
            m.set_fill(RED, 0.22 * max(0.0, np.sin(6 * m.t)))

        red.add_updater(pulse)
        self.add(red)
        plasma.on = True
        self.mark("reentry")
        self.sfx("rumble_long")
        self.sfx("alarm")
        self.shake.set_value(0.05)
        self.play(
            rocket.animate.move_to(start + 0.85 * d).scale(1.7),
            globe.animate.scale(1.25, about_point=P(4.6, -3.3) + DOWN * 1.5),
            FadeOut(cap), run_time=2.6, rate_func=linear,
        )
        self.sfx("whoosh")
        flash = full_rect(WHITE, 0)
        self.add(flash)
        self.play(flash.animate.set_fill(opacity=1), run_time=0.25)
        self.clear()
        self.add(self.camera.frame)

        # ---- the cockpit
        cab = full_rect("#263238")
        window = RoundedRectangle(corner_radius=0.4, width=12.2, height=3.6).move_to(P(0, 2.05))
        window.set_fill("#FF6D00", 1).set_stroke(width=0)
        window.t = 0.0

        def fire_col(mm, dt):
            mm.t += dt
            k = 0.5 + 0.5 * np.sin(13 * mm.t) * np.sin(7.3 * mm.t + 1)
            mm.set_fill(interpolate_color(ManimColor("#DD2C00"), ManimColor("#FFAB00"), k), 1)

        window.add_updater(fire_col)
        fire = Particles(
            lambda: P(np.random.uniform(-5.3, 5.3), 0.35),
            rate=60, life=0.7, color=["#FFEA00", "#FF9100", "#FF3D00", "#FFF59D"], r0=0.25, r1=0.55, opacity=0.9,
            velocity=lambda g: np.array([g.uniform(-0.8, 0.8), g.uniform(2.8, 4.0), 0]), seed=4,
        )
        frame_w = RoundedRectangle(corner_radius=0.4, width=12.2, height=3.6).move_to(window).set_stroke("#90A4AE", 14).set_fill(opacity=0)
        bar = Line(window.get_top(), window.get_bottom()).set_stroke("#90A4AE", 12)
        shade_top = Rectangle(width=17, height=1.2).set_fill("#263238", 1).set_stroke(width=0).next_to(frame_w, UP, buff=0.07)

        m = Teacher("m").scale(1.7)
        f = Teacher("f").scale(1.7)
        m.s = f.s = 1.7
        m.move_to(P(-3.3, -1.31))
        f.move_to(P(3.3, -1.31))
        m.snap_mouth("smile")
        f.snap_mouth("wavy")

        dash = Polygon(P(-8.5, -2.0), P(8.5, -2.0), P(8.5, -5), P(-8.5, -5)).set_fill("#37474F", 1).set_stroke("#1C262B", 4)
        lip = RoundedRectangle(corner_radius=0.12, width=17, height=0.3).move_to(P(0, -2.0)).set_fill("#546E7A", 1).set_stroke("#1C262B", 3)
        lights = VGroup(*[
            Circle(radius=0.13).move_to(P(x, -2.75 - 0.45 * (i % 2))).set_fill(c, 1).set_stroke(BLACK, 2)
            for i, (x, c) in enumerate(zip(np.linspace(-6.5, 6.5, 14), [RED, GREEN, YELLOW, BLUE, RED, ORANGE, GREEN] * 2))
        ])
        lights.t = 0.0

        def blink_lights(mm, dt):
            mm.t += dt
            for i, c in enumerate(mm):
                c.set_fill(opacity=1.0 if np.sin(9 * mm.t + i * 1.7) > -0.2 else 0.25)

        lights.add_updater(blink_lights)
        screen = RoundedRectangle(corner_radius=0.1, width=2.0, height=1.0).move_to(P(0, -3.0)).set_fill(BLACK, 1).set_stroke(GREY, 3)
        danger = ar("خطر!", 36, RED).move_to(screen)
        danger.t = 0.0

        def flash_txt(mm, dt):
            mm.t += dt
            mm.set_opacity(1.0 if int(mm.t * 4) % 2 == 0 else 0.15)

        danger.add_updater(flash_txt)
        wheel = VGroup(
            Circle(radius=0.95).set_stroke("#212121", 20).set_fill(opacity=0),
            *[Line(ORIGIN, 0.95 * np.array([np.cos(a), np.sin(a), 0])).set_stroke("#212121", 10) for a in (PI / 2 + 0.3, 7 * PI / 6 + 0.3, -PI / 6 + 0.3)],
        ).move_to(P(-3.3, -2.15))
        wheel.t = 0.0

        def jiggle(mm, dt):
            mm.t += dt
            mm.rotate(0.35 * (np.sin(11 * mm.t) - np.sin(11 * (mm.t - dt))))

        wheel.add_updater(jiggle)
        red = full_rect(RED, 0.0)
        red.t = 0.0
        red.add_updater(pulse)

        self.add(cab, window, fire, shade_top, frame_w, bar, m, f, dash, lip, lights, screen, danger, wheel, red)
        self.shake.set_value(0.06)
        self.play(FadeOut(flash), run_time=0.3)
        self.sfx("alarm", -3)

        b = self.say(m, "ما تخافيش... راني نسوق مليح!", tail=LEFT, size=28, talk=1.4, hold=0.7, end="grin")
        self.play(FadeOut(b), run_time=0.2)
        b = self.say(f, "شكون عطاك البيرمي؟!!", tail=RIGHT, size=32, talk=1.0, hold=0.8, end="wavy")
        self.play(FadeOut(b), m.blink(), run_time=0.3)

        # the sujet flies around the cabin
        pages = VGroup(*[sujet_paper(0.7, 0.92) for _ in range(4)])
        beta = ValueTracker(0.0)
        lap = P(-3.3, -1.7)
        hold_pt = P(-1.75, -0.65)
        for i, pg in enumerate(pages):
            pg.template = pg.copy().move_to(ORIGIN)
            pg.t = 0.0
            pg.phi = i * 1.7

            def fly(mm, dt, i=i):
                mm.t += dt
                b_ = beta.get_value()
                path = P(4.2 * np.sin(1.25 * mm.t + mm.phi), 0.6 + 1.3 * np.sin(2.1 * mm.t + 2 * mm.phi))
                launch = min(1.0, mm.t / 0.5)
                pos = launch * path + (1 - launch) * lap
                tgt = hold_pt + P(0.12 * i, 0.05 * i)
                pos = (1 - b_) * pos + b_ * tgt
                ang = (1 - b_) * (3.0 * mm.t + mm.phi) + b_ * (0.1 * i - 0.15)
                mm.become(mm.template.copy().rotate(ang).move_to(pos))

            pg.add_updater(fly)
            pg.move_to(lap)
        self.add(pages)
        self.bring_to_front(red)
        self.sfx("flutter")
        self.play(m.set_mouth("o"), f.set_mouth("o"), run_time=0.2)
        self.wait(0.6)
        b = self.say(f, "السوجي راه طار!!", tail=RIGHT, size=34, talk=0.9, hold=0.6, end="o")
        self.play(FadeOut(b), run_time=0.2)
        self.sfx("flutter", -3)
        self.play(beta.animate.set_value(1.0), m.raise_arm(side=1, angle=60 * DEGREES), run_time=1.4, rate_func=smooth)
        self.sfx("pop")
        self.play(m.set_mouth("grin"), f.set_mouth("smile"), run_time=0.2)
        self.wait(0.4)
        self.sfx("thud")
        self.shake.set_value(0.25)
        self.wait(0.4)
        flash = full_rect(WHITE, 0)
        self.add(flash)
        self.play(flash.animate.set_fill(opacity=1), run_time=0.3)
        self.shake.set_value(0)
        self.clear()
        self.add(self.camera.frame)

    # ------------------------------------------------------------ part 5
    def part5_crash(self):
        world = school_scene()
        base = Rocket()
        rocket = base.copy()
        fall = ValueTracker(0.0)
        start, end = P(-7.8, 4.8), P(-3.85, -1.1)

        def place(mm):
            a = fall.get_value()
            pos = start + (end - start) * a + UP * 0.9 * np.sin(PI * a)
            ang = a * (2 * TAU + 0.92 * PI) - 0.6
            mm.become(base.copy().scale(0.45 + 0.4 * a).rotate(ang).move_to(pos))

        rocket.add_updater(place)
        trail = Particles(
            lambda: rocket.tail_pt.get_center(), rate=40, life=1.4, color=[GREY_D, GREY_C, GREY_B],
            r0=0.12, r1=0.55, opacity=0.8, velocity=lambda g: np.array([g.uniform(-0.3, 0.3), g.uniform(0.0, 0.4), 0]),
        )
        flash = full_rect(WHITE, 1)
        self.add(world, trail, rocket, flash)
        self.play(FadeOut(flash), run_time=0.4)
        self.sfx("slide_down")
        self.play(fall.animate.set_value(1.0), run_time=1.9, rate_func=rush_into)
        rocket.clear_updaters()
        trail.emitting = False

        # impact
        self.mark("boom")
        self.sfx("boom")
        mound = Ellipse(width=2.5, height=0.65).set_fill("#6D4C41", 1).set_stroke("#3E2723", 3).move_to(P(-4.25, -2.3))
        stones = VGroup(*[
            Circle(radius=r).move_to(P(x, y)).set_fill("#8D6E63", 1).set_stroke("#3E2723", 2)
            for x, y, r in [(-5.3, -2.35, 0.12), (-3.2, -2.4, 0.1), (-4.7, -2.05, 0.08), (-3.6, -2.1, 0.07)]
        ])
        fire = flame_for(rocket, 0.7, colors=("#FF3D00", "#FFAB00", "#FFF59D"))
        wisps = Particles(lambda: rocket.tail_pt.get_center() + UP * 0.4, rate=7, life=2.4, color=[GREY_B, GREY_C],
                          r0=0.1, r1=0.5, opacity=0.6, velocity=lambda g: np.array([g.uniform(-0.15, 0.25), g.uniform(0.5, 0.8), 0]))
        ms = Teacher("m", helmet=False, soot=True).scale(1.15)
        fs = Teacher("f", helmet=False, soot=True).scale(1.15)
        ms.s = fs.s = 1.15
        ms.move_to(P(-1.35, -0.6))
        fs.move_to(P(0.9, -0.75))
        ms.snap_mouth("o")
        fs.snap_mouth("wavy")
        head_smoke = VGroup(*[
            Particles(lambda t=t: t.head_center.get_center() + UP * 0.5, rate=5, life=2.0, color=GREY_B, r0=0.06, r1=0.3,
                      opacity=0.55, velocity=lambda g: np.array([g.uniform(-0.1, 0.1), g.uniform(0.4, 0.6), 0]), seed=k)
            for k, t in enumerate((ms, fs))
        ])
        whiteout = full_rect(WHITE, 1)
        cloud_rng = np.random.default_rng(3)
        puffs = VGroup(*[
            Circle(radius=cloud_rng.uniform(0.7, 1.6)).move_to(P(cloud_rng.uniform(-7, 2.2), cloud_rng.uniform(-3.2, 2.2)))
            .set_fill(cloud_rng.choice([GREY_A, GREY_B, "#EEEEEE", GREY_C]), 1).set_stroke(width=0)
            for _ in range(34)
        ])
        boom_txt = ar("بووووم!", 96, YELLOW, font="Noto Sans Arabic").set_stroke(RED, 5, background=True)
        star = burst(16, 2.3, 1.5, ORANGE)
        bang = VGroup(star, boom_txt).move_to(P(2.6, 1.7)).rotate(8 * DEGREES)
        boom_txt.move_to(star)

        self.add(mound, stones, fire, wisps, ms, fs, head_smoke, puffs, whiteout)
        self.shake.set_value(0.32)
        self.play(FadeOut(whiteout), FadeIn(bang, scale=0.3), run_time=0.35)
        self.play(self.shake.animate.set_value(0.0), run_time=1.0)
        self.wait(0.4)
        self.play(FadeOut(bang, scale=1.4), FadeOut(puffs, scale=1.3, lag_ratio=0.03), run_time=1.6)

        # comic beat
        self.wait(0.7)
        self.sfx("blink")
        self.play(ms.blink(), fs.blink())
        self.wait(0.25)
        self.sfx("blink")
        self.play(ms.blink(), fs.blink())
        self.wait(0.3)
        kh = ar("كح! كح!", 26, GREY_B).move_to(ms.head_center.get_center() + LEFT * 1.1 + DOWN * 0.1)
        puff = Particles(lambda: None, rate=0, life=0.9, color=GREY_C, r0=0.05, r1=0.28, opacity=0.8,
                         velocity=lambda g: np.array([g.uniform(-0.9, -0.4), g.uniform(-0.1, 0.3), 0]))
        self.add(puff)
        puff.burst(6, at=ms.mouth.get_center())
        self.sfx("cough")
        self.play(FadeIn(kh, shift=LEFT * 0.2), run_time=0.3)
        self.wait(0.4)
        puff.burst(5, at=ms.mouth.get_center())
        self.wait(0.4)
        self.play(FadeOut(kh), run_time=0.2)

        # the sujet survived!
        self.mark("sujet_safe")
        self.play(ms.raise_arm(side=1, angle=150 * DEGREES), ms.set_mouth("grin"), run_time=0.4)
        hand = ms.arms[1].glove.get_center()
        paper = sujet_paper(0.85, 1.1, burnt=True).move_to(hand + UP * 0.55 + RIGHT * 0.1).rotate(-8 * DEGREES)
        shine = glow(paper, YELLOW, 8, 1.0)
        self.sfx("tada")
        self.play(FadeIn(shine, scale=0.5), FadeIn(paper, shift=UP * 0.3), run_time=0.4)
        b = self.say(ms, "بصح... السوجي سالم!", tail=RIGHT, size=30, talk=1.1, hold=0.8, end="grin", dx=-0.25, extra=0.15)
        self.play(FadeOut(b), run_time=0.2)
        b2 = self.say(fs, "وصلنا في الوقت... الحمد لله!", tail=LEFT, size=28, talk=1.3, hold=1.2, end="smile")
        self.sfx("whoosh")
        self.fade_all(0.6)

    # ------------------------------------------------------------ part 6
    def part6_classroom(self):
        wall = full_rect("#F1E3C8")
        wains = Rectangle(width=17, height=3.2).set_fill("#7E9C83", 1).set_stroke(width=0).move_to(P(0, -3.4))
        trim = Line(P(-8.5, -1.8), P(8.5, -1.8)).set_stroke("#5D7562", 8)
        board = Rectangle(width=7.6, height=3.2).move_to(P(-1.5, 1.6)).set_fill("#2E4B3C", 1).set_stroke("#8D6E63", 14)
        tray = Line(board.get_corner(DL) + DOWN * 0.12, board.get_corner(DR) + DOWN * 0.12).set_stroke("#6D4C41", 10)
        chalk = ar("غدوة الاثنين: الاختبار", 52, WHITE, font="Noto Naskh Arabic").set_opacity(0.92).move_to(board.get_center() + UP * 0.35)
        doodle = Text("f(x) = ?    E = mc²", font="DejaVu Sans", font_size=26, color=WHITE).set_opacity(0.7)
        doodle.next_to(chalk, DOWN, buff=0.45)
        clock = VGroup(
            Circle(radius=0.5).set_fill(WHITE, 1).set_stroke("#5D4037", 6),
            Line(ORIGIN, UP * 0.35).set_stroke(BLACK, 4),
            Line(ORIGIN, RIGHT * 0.25).set_stroke(BLACK, 5),
            Dot(radius=0.04, color=BLACK),
        ).move_to(P(4.5, 2.9))
        win = VGroup(
            Rectangle(width=2.2, height=2.4).set_fill("#81D4FA", 1).set_stroke("#8D6E63", 10),
            Line(UP * 1.2, DOWN * 1.2).set_stroke("#8D6E63", 6),
            Line(LEFT * 1.1, RIGHT * 1.1).set_stroke("#8D6E63", 6),
        ).move_to(P(5.7, 0.9))
        flag = dz_flag(0.5).move_to(P(-6.1, 2.5))
        poster_t = Text("π = 3.14", font="DejaVu Sans", font_size=26, color="#3E2723")
        poster = VGroup(Rectangle(width=1.6, height=0.9).set_fill("#FFF59D", 1).set_stroke("#F9A825", 4), poster_t).move_to(P(-6.1, 1.0))

        palette = [(BLUE_D, "short", "#2B1B12"), ("#EC407A", "pony", "#4E342E"), (GREEN_D, "curly", "#1B1B1B"), (TEAL_D, "hijab", "#5C6BC0")]
        studs = VGroup()
        desks = VGroup()
        for i, (shirt, hair, hc) in enumerate(palette):
            s = Student(shirt, hair, hair_color=hc).scale(1.1)
            s.s = 1.1
            s.move_to(P(-5.5 + 2.15 * i, -1.85))
            studs.add(s)
            desk = VGroup(
                Rectangle(width=1.9, height=1.2).set_fill("#A1887F", 1).set_stroke("#5D4037", 4),
                Rectangle(width=2.1, height=0.18).set_fill("#8D6E63", 1).set_stroke("#5D4037", 3),
                Rectangle(width=0.55, height=0.38).set_fill(WHITE, 1).set_stroke(GREY, 2).rotate(8 * DEGREES),
            )
            desk[1].move_to(desk[0].get_top())
            desk[2].move_to(desk[0].get_top() + UP * 0.12 + RIGHT * 0.3)
            desk.move_to(P(-5.5 + 2.15 * i, -3.35))
            desks.add(desk)

        room = VGroup(wall, wains, trim, board, tray, clock, win, flag, poster)
        self.play(FadeIn(room), FadeIn(studs), FadeIn(desks), run_time=0.6)
        self.sfx("bell")
        self.play(Write(chalk), run_time=1.6)
        self.play(FadeIn(doodle), run_time=0.3)
        self.play(*[s.blink() for s in studs])

        ms = Teacher("m", helmet=False, soot=True).scale(1.15)
        fs = Teacher("f", helmet=False, soot=True).scale(1.15)
        ms.s = fs.s = 1.15
        ms.move_to(P(3.75, -1.3))
        fs.move_to(P(5.75, -1.45))
        ms.snap_mouth("smile")
        paper = sujet_paper(0.9, 1.15, burnt=True).rotate(-10 * DEGREES)
        smoke = VGroup(*[
            Particles(lambda t=t: t.head_center.get_center() + UP * 0.55, rate=4, life=2.0, color=GREY_B, r0=0.06, r1=0.3,
                      opacity=0.5, velocity=lambda g: np.array([g.uniform(-0.1, 0.1), g.uniform(0.4, 0.6), 0]), seed=k + 5)
            for k, t in enumerate((ms, fs))
        ])
        self.sfx("whoosh")
        self.play(FadeIn(ms, shift=LEFT * 3), FadeIn(fs, shift=LEFT * 3), run_time=0.7)
        self.add(smoke)
        self.play(ms.raise_arm(side=-1, angle=140 * DEGREES), run_time=0.35)
        hand = ms.arms[0].glove.get_center()
        paper.move_to(hand + UP * 0.5 + LEFT * 0.1)
        self.play(FadeIn(paper, shift=UP * 0.2), *[s.set_mouth("o") for s in studs], run_time=0.3)

        b = self.say(ms, "جبنالكم السوجي... من الفضاء!", tail=RIGHT, size=30, talk=1.3, hold=0.2, end="grin", dx=0.1, extra=0.2)
        # dramatic lightning
        self.mark("sting")
        bolt1 = bolt(3.2).move_to(P(4.6, 1.0)).rotate(10 * DEGREES)
        flash = full_rect(WHITE, 0.0)
        self.add(bolt1, flash)
        self.bring_to_front(ms, fs, paper, b)
        self.add(flash)
        self.sfx("zap")
        self.sfx("sting", offset=0.1)
        self.shake.set_value(0.12)
        self.play(flash.animate.set_fill(opacity=0.9), run_time=0.08)
        self.play(flash.animate.set_fill(opacity=0.0), run_time=0.25)
        self.play(flash.animate.set_fill(opacity=0.7), run_time=0.06)
        self.play(flash.animate.set_fill(opacity=0.0), FadeOut(bolt1), run_time=0.35)
        self.shake.set_value(0.0)

        sweat_targets = [sweat_drop(0.2).move_to(s.sweat) for s in studs]
        for st, s in zip(sweat_targets, studs):
            st.match_points(s.sweat)
        self.play(
            *[s.set_mouth(k) for s, k in zip(studs, ["o", "wavy", "o", "wavy"])],
            *[Transform(s.sweat, st) for s, st in zip(studs, sweat_targets)],
            run_time=0.3,
        )
        # one student faints
        fainter = studs[2]
        self.sfx("faint")
        self.play(Rotate(fainter, -80 * DEGREES, about_point=fainter.get_bottom()), run_time=0.5, rate_func=rush_into)
        self.sfx("thud")
        self.play(fainter.animate.shift(DOWN * 1.2), run_time=0.25)
        self.play(FadeOut(b), run_time=0.15)

        shout = ar("يا ربي سترك!!", 80, YELLOW).set_stroke(BLACK, 8, background=True).move_to(P(-1.6, 0.35))
        self.sfx("boing")
        self.play(FadeIn(shout, scale=2.2), run_time=0.3)
        self.play(Wiggle(shout, scale_value=1.15, rotation_angle=0.05 * TAU), run_time=0.9)
        self.play(FadeOut(shout), run_time=0.25)

        b = self.say(studs[1], "أستاذ... السوجي تاع الفضاء صعيب بزاف!", tail=LEFT, size=27, talk=1.3, hold=0.6, end="frown")
        self.play(FadeOut(b), run_time=0.2)
        b = self.say(fs, "اللي راجع مليح... ما يخافش من حتى سوجي!", tail=RIGHT, size=26, talk=1.6, hold=0.5, end="smile")
        self.sfx("boing")
        self.play(fainter.animate.shift(UP * 1.2), run_time=0.25)
        self.play(Rotate(fainter, 80 * DEGREES, about_point=fainter.get_bottom()), run_time=0.35)
        calm = [s.set_mouth("smile") for s in studs]
        dry = [Transform(s.sweat, s.sweat.copy().set_opacity(0)) for s in studs]
        self.play(*calm, *dry, ms.set_mouth("smile"), run_time=0.3)
        self.play(*[s.blink() for s in studs], fs.blink())
        self.wait(1.0)
        self.sfx("whoosh")
        self.fade_all(0.6)

    # ------------------------------------------------------------ part 7
    def part7_end(self):
        bg = full_rect("#0D1B3E")
        stars = make_stars(200, seed=12)
        t1 = ar("بالتوفيق لجميع التلاميذ في الاختبارات", 50, YELLOW).set_stroke(ORANGE, 2, background=True)
        t2 = ar("راجعوا مليح الليلة... وغدوة إن شاء الله ساهلة!", 32, WHITE)
        t1.shift(UP * 0.5)
        t2.next_to(t1, DOWN, buff=0.5)
        fl = dz_flag(0.55).next_to(t1, UP, buff=0.55)
        self.add(bg)
        self.play(FadeIn(stars), FadeIn(fl), run_time=0.5)
        self.sfx("tada")
        self.play(Write(t1), run_time=1.4)
        self.play(FadeIn(t2, shift=UP * 0.3), run_time=0.6)
        r = Rocket().scale(0.3)
        path = Ellipse(width=12.5, height=6.6).move_to(ORIGIN)
        r.rotate(PI).move_to(path.point_from_proportion(0))
        flame = flame_for(r, 1.4)
        self.add(flame, r)
        theta = ValueTracker(0.0)

        def ride(mm):
            a = theta.get_value()
            p = path.point_from_proportion(a % 1)
            q = path.point_from_proportion((a + 0.002) % 1)
            d = q - p
            ang = np.arctan2(d[1], d[0]) - PI / 2
            cur = mm.axis()[2]
            cur_ang = np.arctan2(-cur[1], -cur[0]) - PI / 2
            mm.rotate(ang - cur_ang)
            mm.move_to(p)

        r.add_updater(ride)
        self.sfx("whoosh")
        self.play(theta.animate.set_value(1.0), run_time=3.2, rate_func=linear)
        self.wait(0.6)
        self.fade_all(1.0)
