"""Part 2 - a rational function (دالة ناطقة).

g(x) = (x^2 + x + 1) / (x + 1) on R - {-1}:
derivative with the quotient rule, sign of g'(x), direction of variation
and the variation table (no limits: the exercise stops at the table).

Render (1080x1920, 30 fps):
    manim -r 1080,1920 --fps 30 part2_rational_function.py Part2RationalFunction
"""

from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from brand import *  # noqa: E402,F403

RIGHT_EDGE = 3.95
G_TEX = r"g(x)=\frac{x^2+x+1}{x+1}"


class Part2RationalFunction(BrandScene):
    n_steps = 6

    def construct(self):
        self.sol = []  # mobjects inside the solution card

        self.mark("p2_01")
        self.intro_template()
        self.title_card("الجزء الثاني: دالة ناطقة", "المشتقة، إشارتها وجدول التغيّرات")

        for name, part in (
            ("p2_02", self.statement),
            ("p2_03", self.q1_derivative),
            ("p2_04", self.q2_sign),
            ("p2_05", self.q3_direction),
            ("p2_06", self.q4_table),
            ("p2_07", self.ending),
        ):
            self.mark(name)
            part()

    # ------------------------------------------------------------------
    def put(self, mob, y, right=RIGHT_EDGE, max_w=7.9):
        fit(mob, max_w)
        mob.move_to([0, y, 0]).align_to([right, 0, 0], RIGHT)
        self.sol.append(mob)
        return mob

    def put_center(self, mob, y, x=0.0, max_w=7.9):
        fit(mob, max_w)
        mob.move_to([x, y, 0])
        self.sol.append(mob)
        return mob

    def clear_solution(self, *keep, run_time=0.6):
        gone = [m for m in self.sol if m not in keep]
        if gone:
            self.play(*[FadeOut(m) for m in gone], run_time=run_time)
        self.sol = [m for m in self.sol if m in keep]

    def chip(self, n, *title):
        c = number_chip(n, *title)
        self.put(c, 2.08)
        self.play(FadeIn(c, shift=LEFT * 0.3), run_time=0.6)
        return c

    # ------------------------------------------------------------------
    def statement(self):
        self.set_section("نص التمرين")
        st_card = card(8.6, 3.0, [0, 3.0, 0])
        l1 = line(M("g"), "دالة معرّفة على", M(r"\mathbb{R}-\{-1\}"), "بـ:", size=36)
        l1.move_to([0, 3.95, 0]).align_to([RIGHT_EDGE, 0, 0], RIGHT)
        g = tex(G_TEX, size=56, color=INDIGO).move_to([0, 2.5, 0])
        self.play(FadeIn(st_card, shift=UP * 0.2), run_time=0.5)
        self.play(Write(l1), run_time=1.4)
        self.play(Write(g), run_time=1.6)
        self.wait(1)

        q_card = card(8.6, 6.9, [0, -2.3, 0])
        head = ar("المطلوب:", size=38, color=GOLD, bold=True)
        s = 34
        qs = [
            line("احسب", M("g'(x)"), "من أجل كل", M("x"), "من", M(r"\mathbb{R}-\{-1\}"), size=s),
            line("ادرس إشارة", M("g'(x)"), size=s),
            line("استنتج اتجاه تغيّر الدالة", M("g"), size=s),
            line("شكّل جدول تغيّرات الدالة", M("g"), size=s),
        ]
        rows = VGroup(*[VGroup(number_disc(i, radius=0.23), q).arrange(LEFT, buff=0.22)
                        for i, q in enumerate(qs, start=1)])
        col = rtl_column(head, *rows, buff=0.45, right=RIGHT_EDGE, max_w=7.9)
        col.move_to([0, -1.6, 0]).align_to([RIGHT_EDGE, 0, 0], RIGHT)
        self.play(FadeIn(q_card, shift=UP * 0.2), run_time=0.5)
        self.play(Write(head), run_time=0.8)
        for r in rows:
            self.play(FadeIn(r[0], scale=0.5), Write(r[1]), run_time=1.1)
            self.wait(0.7)
        self.wait(2.5)

        # compact reminder of g at the top, large card for the solution
        self.step(1)
        self.set_section("الحل")
        small = card(8.6, 1.75, [0, 3.62, 0])
        g_small = line("من أجل", M(r"x\neq -1"), ":", M(G_TEX), size=34)
        g_small[-1].set_color(INDIGO)
        g_small.move_to(small)
        sol_card = card(8.6, 8.3, [0, -1.55, 0])
        self.play(
            FadeOut(col),
            FadeOut(l1),
            ReplacementTransform(st_card, small),
            ReplacementTransform(q_card, sol_card),
            ReplacementTransform(g, g_small[-1]),
            run_time=1.0,
        )
        self.play(FadeIn(g_small[:-1]), run_time=0.5)

    # ------------------------------------------------------------------
    def q1_derivative(self):
        self.chip(1, "حساب المشتقة")
        l1 = line(M("g"), "من الشكل", M(r"\dfrac{u}{v}"), "حيث:", size=34)
        self.put(l1, 1.32)
        self.play(Write(l1), run_time=1.2)

        u1 = tex(r"u(x)=x^2+x+1", size=38, color=BLUE_C)
        u2 = tex(r"u'(x)=2x+1", size=38, color=BLUE_C)
        v1 = tex(r"v(x)=x+1", size=38, color=ORANGE_C)
        v2 = tex(r"v'(x)=1", size=38, color=ORANGE_C)
        self.put_center(u1, 0.55, x=1.85)
        self.put_center(u2, 0.55, x=-1.95)
        self.put_center(v1, -0.15, x=1.85)
        self.put_center(v2, -0.15, x=-1.95)
        self.play(Write(u1), run_time=0.9)
        self.play(Write(u2), run_time=0.9)
        self.play(Write(v1), run_time=0.8)
        self.play(Write(v2), run_time=0.8)
        self.wait(0.6)

        rule = tex(r"\left(\frac{u}{v}\right)'=\frac{u'v-uv'}{v^2}", size=40, color=PURPLE)
        self.put_center(rule, -1.2)
        rb = highlight_box(rule, PURPLE)
        self.sol.append(rb)
        self.play(Write(rule), Create(rb), run_time=1.4)
        self.wait(1.5)

        c1 = tex(r"g'(x)=\frac{(2x+1)(x+1)-(x^2+x+1)\times 1}{(x+1)^2}", size=38)
        c2 = tex(r"g'(x)=\frac{2x^2+2x+x+1-x^2-x-1}{(x+1)^2}", size=38)
        c3 = tex(r"g'(x)=\frac{x^2+2x}{(x+1)^2}", size=38)
        c4 = tex(r"g'(x)=\frac{x(x+2)}{(x+1)^2}", size=42, color=INDIGO)
        self.put_center(c1, -2.45)
        self.put_center(c2, -3.65)
        row = VGroup(c3, tex("=", size=38), tex(r"\frac{x(x+2)}{(x+1)^2}", size=38, color=INDIGO))
        row.arrange(RIGHT, buff=0.2)
        self.put_center(row, -4.9)
        self.play(Write(c1), run_time=2.2)
        self.wait(1.2)
        self.play(Write(c2), run_time=2.0)
        self.wait(1.2)
        self.play(Write(c3), run_time=1.2)
        self.play(Write(row[1:]), run_time=1.2)
        box = highlight_box(row, GOLD)
        self.sol.append(box)
        self.play(Create(box), run_time=0.6)
        self.wait(3)
        self.g_prime = c4

    def q2_sign(self):
        self.step(2)
        self.clear_solution()
        self.chip(2, "إشارة", M("g'(x)"))
        gp = self.g_prime
        self.put_center(gp, 1.12)
        gb = highlight_box(gp, GOLD)
        self.sol.append(gb)
        self.play(FadeIn(gp, shift=UP * 0.2), Create(gb), run_time=0.8)

        s = 33
        l1 = line("من أجل كل", M(r"x\neq -1"), ":", M(r"(x+1)^2>0"), size=s)
        l2 = line("إذن إشارة", M("g'(x)"), "هي إشارة", M("x(x+2)"), size=s)
        l3 = line(M("x(x+2)=0"), "يعني", M("x=0"), "أو", M("x=-2"), size=s)
        l3[2].set_color(PURPLE)
        l3[4].set_color(PURPLE)
        self.put(l1, 0.05)
        self.put(l2, -0.6)
        self.put(l3, -1.25)
        for ln in (l1, l2, l3):
            self.play(Write(ln), run_time=1.5)
            self.wait(0.7)

        table = MathTable(
            [r"-\infty", "-2", "-1", "0", r"+\infty"],
            [
                {"label": "x(x+2)", "kind": "sign", "items": ["", "+", "0", "-", "", "-", "0", "+", ""]},
                {"label": "(x+1)^2", "kind": "sign", "items": ["", "+", "", "+", "0", "+", "", "+", ""]},
                {"label": "g'(x)", "kind": "sign", "items": ["", "+", "0", "-", "||", "-", "0", "+", ""]},
            ],
            width=7.9, label_w=1.65, row_h=0.64, size=31,
        )
        self.put_center(table, -3.55)
        self.play(Create(table.grid), Write(table.x_label), run_time=1.0)
        self.play(LaggedStart(*[FadeIn(v, shift=DOWN * 0.15) for v in table.x_vals], lag_ratio=0.2), run_time=1.0)
        for k in range(3):
            self.play(Write(table.labels[k]), run_time=0.5)
            self.play(LaggedStart(*[FadeIn(m, scale=0.6) for m in table.contents[k]], lag_ratio=0.3),
                      run_time=1.5)
            self.wait(0.5)
        hb = highlight_box(VGroup(table.labels[2], table.contents[2]), GOLD, buff=0.05)
        self.sol.append(hb)
        self.play(Create(hb), run_time=0.6)
        self.wait(3)

    def q3_direction(self):
        self.step(3)
        self.clear_solution()
        self.chip(3, "اتجاه تغيّر", M("g"))
        s = 33
        l1 = line(M("g"), "متزايدة تماما على", M(r"\mathopen{]}-\infty\,;\,-2]"), "وعلى", M(r"[0\,;\,+\infty\mathclose{[}"), size=s)
        l2 = line(M("g"), "متناقصة تماما على", M(r"[-2\,;\,-1\mathclose{[}"), "وعلى", M(r"\mathopen{]}-1\,;\,0]"), size=s)
        for i in (2, 4):
            l1[i].set_color(GREEN_C)
            l2[i].set_color(RED_C)
        self.put(l1, 1.25)
        self.put(l2, 0.5)
        self.play(Write(l1), run_time=1.8)
        self.wait(0.8)
        self.play(Write(l2), run_time=1.8)
        self.wait(1)

        l3 = line("نحسب صورتي العددين", M("-2"), "و", M("0"), ":", size=s, color=INDIGO, bold=True)
        self.put(l3, -0.4)
        self.play(Write(l3), run_time=1.2)
        c1 = tex(r"g(-2)=\frac{(-2)^2+(-2)+1}{-2+1}=\frac{3}{-1}=-3", size=40)
        c2 = tex(r"g(0)=\frac{0^2+0+1}{0+1}=\frac{1}{1}=1", size=40)
        self.put_center(c1, -1.55)
        self.put_center(c2, -3.05)
        self.play(Write(c1), run_time=2.2)
        b1 = highlight_box(c1[0][-2:], GOLD, buff=0.1)
        self.sol.append(b1)
        self.play(Create(b1), run_time=0.5)
        self.wait(0.8)
        self.play(Write(c2), run_time=1.8)
        b2 = highlight_box(c2[0][-1:], GOLD, buff=0.12)
        self.sol.append(b2)
        self.play(Create(b2), run_time=0.5)
        self.wait(3)

    def q4_table(self):
        self.step(4)
        self.clear_solution()
        self.chip(4, "جدول التغيّرات")
        table = MathTable(
            [r"-\infty", "-2", "-1", "0", r"+\infty"],
            [
                {"label": "g'(x)", "kind": "sign", "items": ["", "+", "0", "-", "||", "-", "0", "+", ""]},
                {"label": "g(x)", "kind": "var",
                 "values": [(None, None), ("-3", "top"), (None, None), ("1", "bot"), (None, None)],
                 "arrows": ["up", "down", "down", "up"], "bars": [2]},
            ],
            width=8.0, label_w=1.4, row_h=0.85, var_h=2.0, size=38,
        )
        self.put_center(table, -1.45)
        self.play(Create(table.grid), Write(table.x_label), run_time=1.0)
        self.play(LaggedStart(*[FadeIn(v, shift=DOWN * 0.15) for v in table.x_vals], lag_ratio=0.2), run_time=1.0)
        self.play(Write(table.labels[0]), run_time=0.5)
        self.play(LaggedStart(*[FadeIn(m, scale=0.6) for m in table.contents[0]], lag_ratio=0.3), run_time=1.6)
        self.wait(0.6)

        var = table.contents[1]
        self.play(Write(table.labels[1]), Create(var.bars), run_time=0.8)
        self.play(GrowArrow(var.arrows[0]), run_time=0.8)
        self.play(FadeIn(var.values[1], scale=0.6), run_time=0.4)
        self.play(GrowArrow(var.arrows[1]), run_time=0.8)
        self.play(GrowArrow(var.arrows[2]), run_time=0.8)
        self.play(FadeIn(var.values[3], scale=0.6), run_time=0.4)
        self.play(GrowArrow(var.arrows[3]), run_time=0.8)
        tb = highlight_box(table, GOLD, buff=0.12)
        self.sol.append(tb)
        self.play(Create(tb), run_time=0.8)
        self.wait(4)

    def ending(self):
        self.step(5)
        self.clear_solution()
        self.section = None
        self.clear_content()
        self.outro("بالتوفيق في دراستكم")
