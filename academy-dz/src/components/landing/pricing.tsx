import { Check } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { getPlans } from "@/lib/data/public";
import { formatNumber, localized } from "@/lib/utils";
import { SectionHeading } from "./section-heading";

export async function PricingSection() {
  const t = await getTranslations();
  const locale = await getLocale();
  const plans = (await getPlans()) ?? [];

  return (
    <section id="pricing" aria-labelledby="pricing-title" className="scroll-mt-20 bg-surface py-16 sm:py-24">
      <div className="mx-auto max-w-[1240px] px-4 sm:px-6">
        <SectionHeading id="pricing-title" title={t("landing.pricing.title")} subtitle={t("landing.pricing.subtitle")} />
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          <article className="flex flex-col rounded-2xl border bg-card p-6">
            <h3 className="text-lg font-bold">{t("landing.pricing.freeName")}</h3>
            <p className="mt-1 text-sm text-muted-foreground">{t("landing.pricing.freeDesc")}</p>
            <p className="mt-5 text-3xl font-bold">{t("landing.pricing.freePrice")}</p>
            <ul className="mt-5 flex flex-col gap-2 text-sm">
              {(["freeF1", "freeF2", "freeF3"] as const).map((k) => (
                <li key={k} className="flex items-start gap-2">
                  <Check aria-hidden className="mt-0.5 size-4 shrink-0 text-success" />
                  {t(`landing.pricing.${k}`)}
                </li>
              ))}
            </ul>
            <div className="mt-auto pt-6">
              <Button asChild variant="outline" className="w-full" size="lg">
                <Link href="/signup">{t("landing.hero.ctaPrimary")}</Link>
              </Button>
            </div>
          </article>

          {plans.map((plan, i) => {
            const description = localized(plan, "description", locale);
            return (
              <article
                key={plan.id}
                className={
                  i === 0
                    ? "flex flex-col rounded-2xl border-2 border-primary bg-card p-6"
                    : "flex flex-col rounded-2xl border bg-card p-6"
                }
              >
                <h3 className="text-lg font-bold">{localized(plan, "name", locale)}</h3>
                {description ? <p className="mt-1 text-sm text-muted-foreground">{description}</p> : null}
                <p className="mt-5 flex items-baseline gap-1.5">
                  <span className="text-3xl font-bold">
                    {t("common.dzd", { amount: formatNumber(locale, plan.price_dzd) })}
                  </span>
                  <span className="text-sm text-muted-foreground">
                    {t("landing.pricing.perPeriod", { days: plan.duration_days })}
                  </span>
                </p>
                <div className="mt-auto pt-6">
                  <Button asChild className="w-full" size="lg" variant={i === 0 ? "primary" : "outline"}>
                    <Link href={`/dashboard/billing/checkout?plan=${encodeURIComponent(plan.code)}`}>{t("landing.pricing.choose")}</Link>
                  </Button>
                </div>
              </article>
            );
          })}
        </div>
        {plans.length === 0 ? (
          <Alert className="mx-auto mt-6 max-w-xl">{t("landing.pricing.plansSoon")}</Alert>
        ) : null}
      </div>
    </section>
  );
}
