import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { formatDate } from "@/lib/utils";

const UPDATED = "2026-12-04";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("legal");
  return { title: t("title") };
}

export default async function LegalPage() {
  const t = await getTranslations("legal");
  const locale = await getLocale();
  return (
    <article className="mx-auto max-w-3xl px-4 py-12 sm:px-6 sm:py-16">
      <h1 className="text-3xl font-bold">{t("title")}</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        {t("updated", { date: formatDate(locale, `${UPDATED}T12:00:00Z`, { dateStyle: "long" }) })}
      </p>
      <p className="mt-6 text-lg text-muted-foreground">{t("intro")}</p>
      <div className="mt-8 flex flex-col gap-6">
        {[1, 2, 3, 4, 5, 6].map((n) => (
          <section key={n}>
            <h2 className="text-xl font-semibold">{t(`s${n}t`)}</h2>
            <p className="mt-2 leading-8">{t(`s${n}d`)}</p>
          </section>
        ))}
      </div>
    </article>
  );
}
