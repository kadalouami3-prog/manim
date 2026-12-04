import { ArrowLeft, ArrowRight, Check } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { Tex } from "@/components/math/tex";
import { Button } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { localeDirection } from "@/i18n/routing";

export async function Hero() {
  const t = await getTranslations("landing.hero");
  const locale = await getLocale();
  const Arrow = localeDirection(locale) === "rtl" ? ArrowLeft : ArrowRight;

  return (
    <section className="relative overflow-hidden">
      <div className="mx-auto grid max-w-[1240px] items-center gap-12 px-4 pt-10 pb-16 sm:px-6 md:pt-16 lg:grid-cols-[1.05fr_0.95fr] lg:gap-16 lg:pb-24">
        <div>
          <h1 className="text-[2rem] leading-[1.3] font-bold sm:text-5xl sm:leading-[1.25]">{t("title")}</h1>
          <p className="mt-5 max-w-xl text-lg text-muted-foreground">{t("subtitle")}</p>
          <div className="mt-8 flex flex-col gap-3 xs:flex-row">
            <Button asChild size="lg">
              <Link href="/signup">
                {t("ctaPrimary")}
                <Arrow aria-hidden />
              </Link>
            </Button>
            <Button asChild size="lg" variant="outline">
              <Link href="/#curriculum">{t("ctaSecondary")}</Link>
            </Button>
          </div>
          <p className="mt-4 text-sm text-muted-foreground">{t("noCard")}</p>
        </div>

        {/* A page from the student's notebook: real mathematics, rendered with KaTeX */}
        <div className="relative mx-auto w-full max-w-lg lg:max-w-none" aria-hidden>
          <div className="absolute -inset-4 -z-10 rounded-[2rem] bg-ink-50 rotate-2 dark:bg-ink-950" />
          <div className="bg-notebook margin-rule overflow-hidden rounded-2xl border shadow-xl shadow-ink-900/10">
            <div className="flex items-center justify-between gap-3 border-b bg-card/80 py-3 ps-14 pe-5">
              <p className="font-display text-[15px] font-semibold text-ink-800 dark:text-ink-200">{t("notebookTitle")}</p>
              <span className="rounded-full bg-ink-50 px-2.5 py-0.5 text-xs font-semibold text-ink-700 dark:bg-ink-900 dark:text-ink-200">
                {t("notebookLevel")}
              </span>
            </div>
            <div className="space-y-3 py-5 ps-14 pe-5 text-[15px] text-ink-900 dark:text-ink-100">
              <p>
                {t("notebookStep1")} <Tex math="f(x) = x + e^{x}" />
              </p>
              <p>
                {t("notebookStep2")} <Tex math="f'(x) = 1 + e^{x} > 0" />
              </p>
              <p>
                {t("notebookStep3")} <Tex math="\mathbb{R}" />
              </p>
              <div className="rounded-xl border border-dashed border-ink-200 bg-card/70 px-4 py-2 dark:border-ink-800">
                <p className="text-xs font-semibold text-muted-foreground">{t("notebookPhysics")}</p>
                <Tex display math="\sum \vec{F}_{\text{ext}} = m\,\vec{a}_G" />
              </div>
              <p className="inline-flex items-center gap-2 rounded-full bg-success-soft px-3 py-1 text-sm font-semibold text-success">
                <Check aria-hidden className="size-4" />
                {t("notebookCheck")}
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
