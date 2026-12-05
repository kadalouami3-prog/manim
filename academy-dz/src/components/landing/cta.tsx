import { getTranslations } from "next-intl/server";
import { Button } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";

export async function CtaSection() {
  const t = await getTranslations("landing.cta");
  const hero = await getTranslations("landing.hero");
  return (
    <section className="py-16 sm:py-24">
      <div className="mx-auto grid max-w-[1240px] gap-4 px-4 sm:px-6 lg:grid-cols-[1.5fr_1fr]">
        <div className="relative overflow-hidden rounded-3xl bg-ink-700 p-8 text-white sm:p-10 dark:bg-ink-900">
          <div className="absolute inset-y-0 start-8 w-px bg-margin-500/70" aria-hidden />
          <div className="ps-6">
            <h2 className="text-2xl font-bold sm:text-3xl">{t("title")}</h2>
            <p className="mt-2 text-ink-100">{t("subtitle")}</p>
            <Button asChild size="lg" className="mt-6 bg-white text-ink-800 hover:bg-ink-50">
              <Link href="/signup">{hero("ctaPrimary")}</Link>
            </Button>
          </div>
        </div>
        <div className="rounded-3xl border bg-card p-8 sm:p-10">
          <h2 className="text-xl font-bold">{t("teacherTitle")}</h2>
          <p className="mt-2 text-muted-foreground">{t("teacherText")}</p>
          <Button asChild variant="outline" size="lg" className="mt-6">
            <Link href="/signup?type=teacher">{t("teacherButton")}</Link>
          </Button>
        </div>
      </div>
    </section>
  );
}
