"""Part 1 - graphical reading (القراءة البيانية).

(C_f) is the curve of f(x) = x^3 - 3x on [-2; 2] and (T) its tangent at O.
From the curve the video reads: images, preimages, the sign of f(x),
the variations of f, the sign of f'(x), the derivative numbers f'(1) and
f'(0), and the equation of the tangent (T).

Render (1080x1920, 30 fps):
    manim -r 1080,1920 --fps 30 part1_graphical_reading.py Part1GraphicalReading
"""

from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from brand import *  # noqa: E402,F403

SQ3 = np.sqrt(3)


def f(x: float) -> float:
    return x**3 - 3 * x


# Geometry of the graph (graph units -> frame units)
ORIGIN_PT = np.array([0.0, 1.62, 0.0])
UX, UY = 1.42, 0.76
X_RANGE = (-2.6, 2.6)
Y_RANGE = (-3.45, 3.45)

GRAPH_CARD = dict(width=8.6, height=5.8, center=[0, 1.64, 0])
ANSWER_CARD = dict(width=8.6, height=4.5, center=[0, -3.62, 0])
ANSWER_TOP = -1.62  # y of the first line (chip) inside the answer card
ANSWER_RIGHT = 3.95


def c2p(x: float, y: float) -> np.ndarray:
    return ORIGIN_PT + np.array([x * UX, y * UY, 0])


class Part1GraphicalReading(BrandScene):
    n_steps = 9
    voice_manifest = str(Path(__file__).resolve().parent / "voice" / "clips" / "part1" / "manifest.json")

    # ------------------------------------------------------------------
    # Graph
    # ------------------------------------------------------------------
    def build_graph(self):
        grid = VGroup()
        for x in range(-2, 3):
            grid.add(Line(c2p(x, Y_RANGE[0]), c2p(x, Y_RANGE[1])))
        for y in range(-3, 4):
            grid.add(Line(c2p(X_RANGE[0], y), c2p(X_RANGE[1], y)))
        grid.set_stroke(GRID, 1.6)

        axis_kw = dict(buff=0, stroke_width=2.6, tip_length=0.2, color=INK,
                       max_tip_length_to_length_ratio=0.1)
        x_axis = Arrow(c2p(X_RANGE[0], 0), c2p(X_RANGE[1], 0), **axis_kw)
        y_axis = Arrow(c2p(0, Y_RANGE[0]), c2p(0, Y_RANGE[1]), **axis_kw)

        ticks = VGroup()
        labels = VGroup()
        self.x_labels = {}
        self.y_labels = {}
        for x in (-2, -1, 1, 2):
            ticks.add(Line(c2p(x, 0) + UP * 0.07, c2p(x, 0) + DOWN * 0.07))
            lab = tex(str(x), size=26).move_to(c2p(x, 0) + DOWN * 0.3)
            if x < 0:
                lab.shift(LEFT * 0.07)
            lab.add_background_rectangle(color=WHITE, opacity=1, buff=0.03)
            lab.set_z_index(2)
            labels.add(lab)
            self.x_labels[x] = lab
        for y in (-3, -2, -1, 1, 2, 3):
            ticks.add(Line(c2p(0, y) + LEFT * 0.07, c2p(0, y) + RIGHT * 0.07))
            side = RIGHT if y > 0 else LEFT
            lab = tex(str(y), size=26).move_to(c2p(0, y) + side * 0.3)
            lab.add_background_rectangle(color=WHITE, opacity=1, buff=0.03)
            lab.set_z_index(2)
            labels.add(lab)
            self.y_labels[y] = lab
        ticks.set_stroke(INK, 2.2)
        o = tex("O", size=26).move_to(c2p(0, 0) + np.array([-0.22, -0.27, 0]))
        labels.add(o)

        curve = ParametricFunction(lambda t: c2p(t, f(t)), t_range=[-2, 2, 0.01])
        curve.set_stroke(BLUE_C, 6)
        ends = VGroup(Dot(c2p(-2, -2), radius=0.075), Dot(c2p(2, 2), radius=0.075))
        ends.set_color(BLUE_C)
        tangent = Line(c2p(-1.13, 3.39), c2p(1.13, -3.39)).set_stroke(GOLD, 4.5)

        cf = tex(r"(\mathcal{C}_f)", size=32, color=BLUE_C).move_to(c2p(1.45, 2.7))
        tl = tex(r"(T)", size=32, color=GOLD).move_to(c2p(-0.55, 3.05))

        self.graph_card = card(**GRAPH_CARD)
        self.grid, self.axes = grid, VGroup(x_axis, y_axis, ticks, labels)
        self.curve, self.ends, self.tangent = curve, ends, tangent
        self.cf_label, self.t_label = cf, tl

    def show_graph(self, cue_tangent: str | None = None):
        self.play(FadeIn(self.graph_card, scale=0.97), run_time=0.6)
        self.play(Create(self.grid), GrowArrow(self.axes[0]), GrowArrow(self.axes[1]), run_time=1.0)
        self.play(FadeIn(self.axes[2]), FadeIn(self.axes[3]), run_time=0.6)
        self.play(Create(self.curve), run_time=2.2, rate_func=smooth)
        self.play(FadeIn(self.ends, scale=0.5), Write(self.cf_label), run_time=0.7)
        if cue_tangent:
            self.say(cue_tangent)
        self.play(Create(self.tangent), Write(self.t_label), run_time=1.0)

    def curve_part(self, a: float, b: float, color, width: float = 9) -> ParametricFunction:
        return ParametricFunction(lambda t: c2p(t, f(t)), t_range=[a, b, 0.01]).set_stroke(color, width)

    @staticmethod
    def dot(x, y, color=ORANGE_C, r=0.085):
        return Dot(c2p(x, y), radius=r, color=color).set_z_index(3)

    @staticmethod
    def dashed(p, q, color=PURPLE, width=3):
        return DashedLine(p, q, dash_length=0.1, dashed_ratio=0.55).set_stroke(color, width)

    # ------------------------------------------------------------------
    # Answer area
    # ------------------------------------------------------------------
    def new_answer(self, n, *title):
        """Clear the answer card content and show the numbered title."""
        self.clear_answer()
        chip = number_chip(n, *title)
        chip.move_to([0, ANSWER_TOP, 0]).align_to([ANSWER_RIGHT, 0, 0], RIGHT)
        self.play(FadeIn(chip, shift=LEFT * 0.3), run_time=0.6)
        self.answer_mobs.append(chip)
        return chip

    def clear_answer(self, run_time=0.6):
        if self.answer_mobs:
            self.voice_sync()
            self.play(*[FadeOut(m) for m in self.answer_mobs], run_time=run_time)
        self.answer_mobs = []

    def put(self, mob, y, right=ANSWER_RIGHT, max_w=7.9):
        fit(mob, max_w)
        mob.move_to([0, y, 0]).align_to([right, 0, 0], RIGHT)
        self.answer_mobs.append(mob)
        return mob

    def put_center(self, mob, y, max_w=7.9):
        fit(mob, max_w)
        mob.move_to([0, y, 0])
        self.answer_mobs.append(mob)
        return mob

    def clear_marks(self, *extra, run_time=0.6):
        mobs = [*self.marks, *extra]
        if mobs:
            self.voice_sync()
            self.play(*[FadeOut(m) for m in mobs], run_time=run_time)
        self.marks = []

    # ------------------------------------------------------------------
    def construct(self):
        self.answer_mobs = []
        self.marks = []
        self.build_graph()

        self.mark("p1_01")
        self.say("p1_01")
        self.intro_template()
        self.title_card("الجزء الأول: القراءة البيانية", "صور، سوابق، إشارة، تغيّرات، مماس")

        for name, part in (
            ("p1_02", self.statement),
            ("p1_03", self.questions),
            ("p1_04", self.q1_images),
            ("p1_05", self.q2_preimages),
            ("p1_06", self.q3_sign),
            ("p1_07", self.q4_variations),
            ("p1_08", self.q5_derivative_sign),
            ("p1_09", self.q6_derivative_numbers),
            ("p1_10", self.q7_tangent),
            ("p1_11", self.ending),
        ):
            self.mark(name)
            part()

    # ------------------------------------------------------------------
    def statement(self):
        self.say("p1_02")
        self.set_section("نص التمرين")
        self.show_graph(cue_tangent="p1_02b")

        self.answer_card = card(**ANSWER_CARD)
        self.play(FadeIn(self.answer_card, shift=UP * 0.2), run_time=0.5)
        s = 31
        l1 = line("الشكل المقابل يمثّل", M(r"(\mathcal{C}_f)"), "المنحنى الممثّل لدالة", M("f"), size=s)
        l2 = line("معرّفة على المجال", M(r"[-2\,;\,2]"), "، و", M("(T)"), "مماس", M(r"(\mathcal{C}_f)"),
                  "عند المبدأ", M("O"), size=s)
        l3 = line(M(r"(\mathcal{C}_f)"), "يقطع محور الفواصل في النقط ذات الفواصل:", size=s)
        l4 = tex(r"-\sqrt{3}\quad ;\quad 0\quad ;\quad \sqrt{3}", size=40, color=PURPLE)
        col = rtl_column(l1, l2, l3, buff=0.32, right=ANSWER_RIGHT, max_w=7.9)
        col.move_to([0, -2.55, 0]).align_to([ANSWER_RIGHT, 0, 0], RIGHT)
        l4.next_to(col, DOWN, buff=0.38)
        self.play(Write(l1), run_time=1.6)
        self.play(Write(l2), run_time=1.6)
        self.say("p1_02c")
        self.play(Write(l3), run_time=1.6)
        self.play(Write(l4), run_time=1.0)
        self.answer_mobs += [col, l4]

        # point at the three roots on the curve
        roots = VGroup(*[self.dot(x, 0, PURPLE) for x in (-SQ3, 0, SQ3)])
        self.play(LaggedStart(*[GrowFromCenter(d) for d in roots], lag_ratio=0.3), run_time=1.0)
        self.hold(2.5, 0.8)
        self.play(FadeOut(roots), run_time=0.4)

    def questions(self):
        self.clear_answer()
        head = ar("بقراءة بيانية:", size=34, color=GOLD, bold=True)
        s = 29
        qs = [
            line("عيّن صور الأعداد:", M(r"-2\,;\,-1\,;\,0\,;\,1\,;\,2"), size=s),
            line("عيّن سوابق العدد", M("2"), "ثم سوابق العدد", M("-2"), size=s),
            line("عيّن إشارة", M("f(x)"), "على المجال", M(r"[-2\,;\,2]"), size=s),
            line("ادرس اتجاه تغيّر الدالة", M("f"), "ثم شكّل جدول تغيّراتها", size=s),
            line("استنتج إشارة", M("f'(x)"), size=s),
            line("عيّن العددين المشتقين", M("f'(1)"), "و", M("f'(0)"), size=s),
            line("اكتب معادلة المماس", M("(T)"), size=s),
        ]
        rows = VGroup()
        for i, q in enumerate(qs, start=1):
            rows.add(VGroup(number_disc(i, radius=0.19), q).arrange(LEFT, buff=0.18))
        col = rtl_column(head, *rows, buff=0.13, right=ANSWER_RIGHT, max_w=7.9)
        fit(col, 7.9, 4.2)
        col.move_to([0, ANSWER_CARD["center"][1], 0]).align_to([ANSWER_RIGHT, 0, 0], RIGHT)
        self.say("p1_03")
        self.play(Write(head), run_time=0.8)
        cues = {1: "p1_03b", 4: "p1_03e", 5: "p1_03f", 6: "p1_03g"}
        for i, r in enumerate(rows):
            if i in cues:
                self.say(cues[i])
            self.play(FadeIn(r[0], scale=0.5), Write(r[1]), run_time=1.0)
            self.wait(0.6)
        self.answer_mobs.append(col)
        self.hold(2.5, 1.0)

    # ------------------------------------------------------------------
    def q1_images(self):
        self.step(1)
        self.clear_answer()
        self.say("p1_04")
        self.set_section("الحل")
        self.new_answer(1, "صور الأعداد")
        rule = line("صورة العدد", M("a"), "هي ترتيب النقطة من", M(r"(\mathcal{C}_f)"), "التي فاصلتها", M("a"), size=31)
        self.put(rule, ANSWER_TOP - 0.68)
        self.say("p1_04b")
        self.play(Write(rule), run_time=1.6)
        self.hold(0.8)

        pts = [(-2, -2), (-1, 2), (0, 0), (1, -2), (2, 2)]
        results = [tex(rf"f({x})={y}", size=38) for x, y in pts]
        row1 = VGroup(*results[:3]).arrange(LEFT, buff=0.75)
        row2 = VGroup(*results[3:]).arrange(LEFT, buff=0.75)
        grid = VGroup(row1, row2).arrange(DOWN, buff=0.4)
        self.put_center(grid, -4.25)
        for (x, y), res, cue in zip(pts, results, ("p1_04c", "p1_04d", "p1_04e", "p1_04f", "p1_04g")):
            self.say(cue)
            d = self.dot(x, y)
            anims = []
            if x != 0:
                v = self.dashed(c2p(x, 0), c2p(x, y))
                h = self.dashed(c2p(x, y), c2p(0, y))
                self.play(Create(v), Indicate(self.x_labels[x][1:], color=PURPLE), run_time=0.7)
                self.play(GrowFromCenter(d), run_time=0.35)
                self.play(Create(h), Indicate(self.y_labels[y][1:], color=ORANGE_C), run_time=0.7)
                self.marks += [v, h, d]
            else:
                self.play(GrowFromCenter(d), Flash(c2p(0, 0), color=ORANGE_C), run_time=0.7)
                self.marks.append(d)
            self.play(Write(res), run_time=0.8)
            self.wait(0.6)
        self.hold(2, 1.0)
        self.clear_marks()

    def q2_preimages(self):
        self.step(2)
        self.clear_answer()
        self.say("p1_05")
        self.new_answer(2, "السوابق")
        rule = line("نرسم المستقيم الذي معادلته", M("y=k"), "ونقرأ فواصل نقط تقاطعه مع", M(r"(\mathcal{C}_f)"), size=30)
        self.put(rule, ANSWER_TOP - 0.68)
        self.play(Write(rule), run_time=1.8)
        self.hold(0.8)

        for k, xs, color, y_text, cue_line, cue_res in (
            (2, (-1, 2), PURPLE, -3.25, "p1_05b", "p1_05c"),
            (-2, (-2, 1), ORANGE_C, -4.55, "p1_05d", "p1_05e"),
        ):
            self.say(cue_line)
            hl = self.dashed(c2p(X_RANGE[0] + 0.1, k), c2p(X_RANGE[1] - 0.1, k), color, 3.5)
            lab = tex(rf"y={k}", size=28, color=color)
            lab.next_to(c2p(X_RANGE[0] + 0.1, k), UP, buff=0.08).shift(RIGHT * 0.35)
            self.play(Create(hl), FadeIn(lab), run_time=0.9)
            ds, vs, circles = [], [], []
            for x in xs:
                d = self.dot(x, k, color)
                v = self.dashed(c2p(x, k), c2p(x, 0), color, 3)
                ds.append(d)
                vs.append(v)
                circles.append(Circle(radius=0.24).set_stroke(color, 3).move_to(self.x_labels[x]))
            self.play(*[GrowFromCenter(d) for d in ds], run_time=0.5)
            self.play(*[Create(v) for v in vs], run_time=0.7)
            self.play(*[Create(c) for c in circles], run_time=0.5)
            res = line("سوابق العدد", M(str(k)), "هي:", M(str(xs[0])), "و", M(str(xs[1])), size=33)
            res[3].set_color(color)
            res[5].set_color(color)
            self.put(res, y_text)
            box = highlight_box(res, color)
            self.answer_mobs.append(box)
            self.say(cue_res)
            self.play(Write(res), run_time=1.4)
            self.play(Create(box), run_time=0.5)
            self.marks += [hl, lab, *ds, *vs, *circles]
            self.hold(2, 0.5)
        self.clear_marks()

    def q3_sign(self):
        self.step(3)
        self.clear_answer()
        self.say("p1_06")
        self.new_answer(3, "إشارة", M("f(x)"))
        l1 = line(M(r"(\mathcal{C}_f)"), "فوق محور الفواصل يعني", M("f(x)>0"), size=31)
        l2 = line(M(r"(\mathcal{C}_f)"), "تحت محور الفواصل يعني", M("f(x)<0"), size=31)
        l1[-1].set_color(GREEN_C)
        l2[-1].set_color(RED_C)
        self.put(l1, ANSWER_TOP - 0.66)
        self.put(l2, ANSWER_TOP - 1.26)

        parts = [
            self.curve_part(-2, -SQ3, RED_C),
            self.curve_part(-SQ3, 0, GREEN_C),
            self.curve_part(0, SQ3, RED_C),
            self.curve_part(SQ3, 2, GREEN_C),
        ]
        roots = VGroup(*[self.dot(x, 0, PURPLE) for x in (-SQ3, 0, SQ3)])
        rl = VGroup(
            tex(r"-\sqrt{3}", size=26, color=PURPLE).move_to(c2p(-2.02, 0.45)),
            tex(r"\sqrt{3}", size=26, color=PURPLE).move_to(c2p(1.5, 0.45)),
        )
        self.say("p1_06b")
        self.play(Write(l1), Create(parts[1]), Create(parts[3]), run_time=1.6)
        self.wait(0.6)
        self.say("p1_06c")
        self.play(Write(l2), Create(parts[0]), Create(parts[2]), run_time=1.6)
        self.say("p1_06d")
        self.play(LaggedStart(*[GrowFromCenter(d) for d in roots], lag_ratio=0.25), FadeIn(rl), run_time=0.9)
        self.marks += [*parts, roots, rl]
        self.hold(1.2)

        table = MathTable(
            ["-2", r"-\sqrt{3}", "0", r"\sqrt{3}", "2"],
            [{"label": "f(x)", "kind": "sign", "items": ["", "-", "0", "+", "0", "-", "0", "+", ""]}],
            width=7.9, label_w=1.35, row_h=0.7, size=32,
        )
        self.put_center(table, -4.45)
        self.say("p1_06e")
        self.play(Create(table.grid), Write(table.x_label), Write(table.labels), run_time=1.0)
        self.say("p1_06f")
        self.play(LaggedStart(*[FadeIn(v, shift=DOWN * 0.15) for v in table.x_vals], lag_ratio=0.2), run_time=1.0)
        signs = table.contents[0]
        self.say("p1_06g")
        self.play(LaggedStart(*[FadeIn(s, scale=0.6) for s in signs], lag_ratio=0.35), run_time=2.4)
        self.hold(3, 1.0)
        self.clear_marks()

    def q4_variations(self):
        self.step(4)
        self.clear_answer()
        self.say("p1_07")
        self.new_answer(4, "اتجاه التغيّر")
        l1 = line(M("f"), "متزايدة تماما على المجالين", M(r"[-2\,;\,-1]"), "و", M(r"[1\,;\,2]"), size=31)
        l2 = line(M("f"), "متناقصة تماما على المجال", M(r"[-1\,;\,1]"), size=31)
        for i in (2, 4):
            l1[i].set_color(GREEN_C)
        l2[2].set_color(RED_C)
        self.put(l1, ANSWER_TOP - 0.7)
        self.put(l2, ANSWER_TOP - 1.35)
        hint = line("المنحنى طالع يعني", M("f"), "متزايدة، والمنحنى هابط يعني", M("f"), "متناقصة", size=29)
        hint[2].set_color(GREEN_C)
        hint[4].set_color(RED_C)
        self.put(hint, ANSWER_TOP - 2.25)
        self.play(Write(hint), run_time=2.0)
        self.hold(0.8)

        up1 = self.curve_part(-2, -1, GREEN_C)
        down = self.curve_part(-1, 1, RED_C)
        up2 = self.curve_part(1, 2, GREEN_C)
        rider = Dot(c2p(-2, -2), radius=0.11, color=ORANGE_C).set_z_index(4)
        self.say("p1_07b")
        self.add(rider)
        self.play(Create(up1), MoveAlongPath(rider, up1.copy()), run_time=1.1, rate_func=linear)
        self.play(Write(l1[:3]), run_time=0.9)
        self.say("p1_07c")
        self.play(Create(down), MoveAlongPath(rider, down.copy()), run_time=1.6, rate_func=linear)
        self.play(Write(l2), run_time=1.2)
        self.say("p1_07d")
        self.play(Create(up2), MoveAlongPath(rider, up2.copy()), run_time=1.1, rate_func=linear)
        self.play(Write(l1[3:]), run_time=0.8)
        self.marks += [up1, down, up2]
        self.play(FadeOut(rider), run_time=0.3)
        self.hold(1.7)

        # variation table (the f'(x) row is filled in question 5)
        self.say("p1_07e")
        self.play(FadeOut(l1), FadeOut(l2), FadeOut(hint), run_time=0.5)
        self.answer_mobs = [m for m in self.answer_mobs if m not in (l1, l2, hint)]
        table = MathTable(
            ["-2", "-1", "1", "2"],
            [
                {"label": "f'(x)", "kind": "sign", "items": ["", "+", "0", "-", "0", "+", ""]},
                {"label": "f(x)", "kind": "var",
                 "values": [("-2", "bot"), ("2", "top"), ("-2", "bot"), ("2", "top")],
                 "arrows": ["up", "down", "up"]},
            ],
            width=7.9, label_w=1.35, row_h=0.64, var_h=1.3, size=32,
        )
        self.put_center(table, -3.95)
        self.table = table
        var = table.contents[1]
        self.play(Create(table.grid), Write(table.x_label), Write(table.labels[1]), run_time=1.0)
        self.play(LaggedStart(*[FadeIn(v, shift=DOWN * 0.15) for v in table.x_vals], lag_ratio=0.2), run_time=0.9)
        self.play(FadeIn(var.values[0], scale=0.6), run_time=0.4)
        self.say("p1_07f")
        for j in range(3):
            self.play(GrowArrow(var.arrows[j]), run_time=0.7)
            self.play(FadeIn(var.values[j + 1], scale=0.6), run_time=0.4)
        self.hold(2.5, 1.0)

    def q5_derivative_sign(self):
        self.step(5)
        self.say("p1_08")
        # keep the table, change the title
        old_chip = self.answer_mobs[0]
        chip = number_chip(5, "إشارة", M("f'(x)"))
        chip.move_to([0, ANSWER_TOP, 0]).align_to([ANSWER_RIGHT, 0, 0], RIGHT)
        self.play(FadeOut(old_chip, shift=UP * 0.2), FadeIn(chip, shift=UP * 0.2), run_time=0.6)
        self.answer_mobs[0] = chip

        r1 = line(M("f"), "متزايدة يعني", M(r"f'(x)\geq 0"), "،", M("f"), "متناقصة يعني", M(r"f'(x)\leq 0"), size=29)
        r1[2].set_color(GREEN_C)
        r1[6].set_color(RED_C)
        self.put(r1, ANSWER_TOP - 0.62)
        self.say("p1_08b")
        self.play(Write(r1), run_time=2.0)
        self.hold(0.8)

        # horizontal tangents at the extrema -> f'(-1) = f'(1) = 0
        hts = VGroup(
            Line(c2p(-1.6, 2), c2p(-0.4, 2)),
            Line(c2p(0.4, -2), c2p(1.6, -2)),
        ).set_stroke(PURPLE, 4.5)
        zl = VGroup(
            tex(r"f'(-1)=0", size=26, color=PURPLE).move_to(c2p(-1.55, 2.6)),
            tex(r"f'(1)=0", size=26, color=PURPLE).move_to(c2p(1.75, -2.6)),
        )
        exts = VGroup(self.dot(-1, 2, PURPLE), self.dot(1, -2, PURPLE))
        self.say("p1_08c")
        self.play(Create(hts), FadeIn(exts, scale=0.5), run_time=0.9)
        self.play(Write(zl), run_time=0.9)
        self.marks += [hts, zl, exts]

        t = self.table
        sign = t.contents[0]
        self.say("p1_08d")
        self.play(Write(t.labels[0]), run_time=0.5)
        self.play(LaggedStart(*[FadeIn(s, scale=0.6) for s in sign], lag_ratio=0.35), run_time=2.0)
        row_box = highlight_box(VGroup(t.labels[0], sign), PURPLE, buff=0.06)
        self.answer_mobs.append(row_box)
        self.play(Create(row_box), run_time=0.6)
        self.hold(3, 1.0)
        self.clear_marks()

    def q6_derivative_numbers(self):
        self.step(6)
        self.clear_answer()
        self.say("p1_09")
        self.new_answer(6, "العددان المشتقان")
        s = 30
        # f'(1)
        a_line = line("عند النقطة", M(r"A(1\,;\,-2)"), "المماس يوازي محور الفواصل", size=s)
        self.put(a_line, ANSWER_TOP - 0.64)
        ht = Line(c2p(0.35, -2), c2p(1.65, -2)).set_stroke(PURPLE, 4.5)
        a_dot = self.dot(1, -2, PURPLE)
        a_lab = tex(r"A", size=28, color=PURPLE).move_to(c2p(1.22, -2.42))
        self.play(GrowFromCenter(a_dot), Create(ht), FadeIn(a_lab), run_time=0.9)
        self.play(Write(a_line), run_time=1.6)
        r1 = tex(r"f'(1)=0", size=42, color=PURPLE)
        self.put_center(r1, ANSWER_TOP - 1.27)
        b1 = highlight_box(r1, PURPLE)
        self.answer_mobs.append(b1)
        self.say("p1_09b")
        self.play(Write(r1), Create(b1), run_time=1.0)
        self.marks += [ht, a_dot, a_lab]
        self.hold(1.5)

        # f'(0) = slope of (T) through O(0;0) and B(1;-3)
        b_line = VGroup(
            line(M("f'(0)"), "هو معامل توجيه المماس", M("(T)"), size=s),
            line("المار بالنقطتين", M(r"O(0\,;\,0)"), "و", M(r"B(1\,;\,-3)"), size=s),
        )
        self.put(b_line[0], ANSWER_TOP - 1.98)
        self.put(b_line[1], ANSWER_TOP - 2.55)
        glow = self.tangent.copy().set_stroke(GOLD, 9, opacity=0.5)
        b_dot = self.dot(1, -3, GOLD)
        b_lab = tex(r"B", size=28, color=GOLD).next_to(c2p(1, -3), RIGHT, buff=0.14)
        o_dot = self.dot(0, 0, GOLD)
        self.say("p1_09c")
        self.play(Create(glow), GrowFromCenter(o_dot), GrowFromCenter(b_dot), FadeIn(b_lab), run_time=1.0)
        self.play(Write(b_line[0]), run_time=1.3)
        self.play(Write(b_line[1]), run_time=1.3)

        run = Arrow(c2p(0, 0), c2p(1, 0), buff=0, stroke_width=5, color=GREEN_C,
                    max_tip_length_to_length_ratio=0.2, tip_length=0.18)
        rise = Arrow(c2p(1, 0), c2p(1, -3), buff=0, stroke_width=5, color=RED_C,
                     max_tip_length_to_length_ratio=0.12, tip_length=0.18)
        run_l = tex("+1", size=28, color=GREEN_C).next_to(run, UP, buff=0.08)
        rise_l = tex("-3", size=28, color=RED_C).next_to(rise, RIGHT, buff=0.1).shift(UP * 0.5)
        self.say("p1_09d")
        self.play(GrowArrow(run), FadeIn(run_l), run_time=0.7)
        self.play(GrowArrow(rise), FadeIn(rise_l), run_time=0.8)
        self.marks += [glow, b_dot, b_lab, o_dot, run, rise, run_l, rise_l]

        calc = tex(r"f'(0)=\frac{y_B-y_O}{x_B-x_O}=\frac{-3-0}{1-0}=-3", size=40)
        calc[0][-2:].set_color(GOLD)
        self.put_center(calc, ANSWER_TOP - 3.42)
        self.say("p1_09e")
        self.play(Write(calc), run_time=2.2)
        b2 = highlight_box(calc, GOLD, buff=0.12)
        self.answer_mobs.append(b2)
        self.say("p1_09f")
        self.play(Create(b2), run_time=0.6)
        self.hold(3, 1.0)
        self.clear_marks()

    def q7_tangent(self):
        self.step(7)
        self.clear_answer()
        self.say("p1_10")
        self.new_answer(7, "معادلة المماس")
        s = 31
        l1 = line("معادلة المماس عند النقطة ذات الفاصلة", M("a"), "هي:", size=s)
        self.put(l1, ANSWER_TOP - 0.66)
        formula = tex(r"y=f'(a)(x-a)+f(a)", size=42, color=INDIGO)
        self.put_center(formula, ANSWER_TOP - 1.32)
        fb = highlight_box(formula, PURPLE)
        self.answer_mobs.append(fb)
        self.play(Write(l1), run_time=1.6)
        self.say("p1_10b")
        self.play(Write(formula), Create(fb), run_time=1.4)
        self.hold(1)

        l2 = line("من أجل", M("a=0"), ":", M(r"y=f'(0)(x-0)+f(0)"), size=s)
        self.put(l2, ANSWER_TOP - 2.05)
        self.say("p1_10c")
        self.play(Write(l2), run_time=1.6)
        l3 = tex(r"y=-3(x-0)+0", size=40)
        self.put_center(l3, ANSWER_TOP - 2.72)
        self.say("p1_10d")
        self.play(Write(l3), run_time=1.2)
        final = tex(r"(T):\ y=-3x", size=46, color=GOLD)
        self.put_center(final, ANSWER_TOP - 3.5)
        b = highlight_box(final, GOLD)
        self.answer_mobs.append(b)
        glow = self.tangent.copy().set_stroke(GOLD, 10, opacity=0.5)
        eq_on_graph = tex(r"y=-3x", size=28, color=GOLD).next_to(self.t_label, RIGHT, buff=0.15)
        self.say("p1_10e")
        self.play(Write(final), Create(b), Create(glow), FadeIn(eq_on_graph), run_time=1.4)
        self.marks += [glow, eq_on_graph]
        self.hold(3.5, 1.0)
        self.clear_marks()

    def ending(self):
        self.step(8)
        self.clear_answer()
        self.say("p1_11")
        self.section = None
        self.clear_content()
        self.outro("يتبع: الجزء الثاني ـ دالة ناطقة")
