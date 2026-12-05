import { getTranslations } from "next-intl/server";
import { SectionHeading } from "./section-heading";

export async function HowItWorks() {
  const t = await getTranslations("landing.how");
  const steps = [1, 2, 3].map((n) => ({ n, title: t(`step${n}t`), text: t(`step${n}d`) }));
  return (
    <section aria-labelledby="how-title" className="py-16 sm:py-24">
      <div className="mx-auto max-w-[1240px] px-4 sm:px-6">
        <SectionHeading id="how-title" title={t("title")} />
        <ol className="grid gap-4 md:grid-cols-3">
          {steps.map((s) => (
            <li key={s.n} className="relative rounded-2xl border bg-card p-6">
              <span className="grid size-10 place-items-center rounded-full bg-primary font-sans text-lg font-bold text-primary-foreground">
                {s.n}
              </span>
              <p className="mt-4 text-lg font-semibold">{s.title}</p>
              <p className="mt-1 text-muted-foreground">{s.text}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
