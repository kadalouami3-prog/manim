import { getTranslations } from "next-intl/server";
import { Tex } from "@/components/math/tex";
import { SectionHeading } from "./section-heading";

/** Standard textbook formulas, used only to demonstrate how mathematics is displayed. */
const FORMULAS = [
  { key: "limits", subject: "math", tex: String.raw`\lim_{x \to +\infty} \left(1 + \frac{1}{x}\right)^{x} = e` },
  { key: "derivatives", subject: "math", tex: String.raw`\left(u^{n}\right)' = n\,u'\,u^{n-1}` },
  { key: "sequences", subject: "math", tex: String.raw`u_{n+1} = q\,u_n \;\Rightarrow\; u_n = u_0\,q^{n}` },
  { key: "probability", subject: "math", tex: String.raw`P(A \cap B) = P(A)\,P_A(B)` },
  { key: "mechanics", subject: "physics", tex: String.raw`\vec{v} = \frac{d\overrightarrow{OM}}{dt}` },
  { key: "electricity", subject: "physics", tex: String.raw`u_C(t) = E\left(1 - e^{-t/\tau}\right),\ \tau = RC` },
  { key: "nuclear", subject: "physics", tex: String.raw`N(t) = N_0\,e^{-\lambda t}` },
  { key: "waves", subject: "physics", tex: String.raw`v = \lambda\,f` },
] as const;

export async function MathShowcase() {
  const t = await getTranslations("landing.math");
  return (
    <section id="math" aria-labelledby="math-title" className="scroll-mt-20 bg-surface py-16 sm:py-24">
      <div className="mx-auto max-w-[1240px] px-4 sm:px-6">
        <SectionHeading id="math-title" title={t("title")} subtitle={t("subtitle")} />
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {FORMULAS.map((f) => (
            <li key={f.key} className="bg-notebook flex flex-col rounded-2xl border p-5">
              <span
                className={
                  f.subject === "math"
                    ? "self-start rounded-md bg-ink-50 px-2 py-0.5 text-xs font-bold text-ink-800 dark:bg-ink-900 dark:text-ink-100"
                    : "self-start rounded-md bg-flag-50 px-2 py-0.5 text-xs font-bold text-flag-700 dark:bg-flag-700/30 dark:text-flag-100"
                }
              >
                {t(f.key)}
              </span>
              <div className="mt-3 text-ink-900 dark:text-ink-100">
                <Tex display math={f.tex} />
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
