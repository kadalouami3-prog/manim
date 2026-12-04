import { getTranslations } from "next-intl/server";
import { Logo } from "@/components/brand/logo";
import { Link } from "@/i18n/navigation";
import { getPublicSettings } from "@/lib/data/public";
import { CurrentYear } from "./current-year";

export async function SiteFooter() {
  const t = await getTranslations();
  const settings = await getPublicSettings();
  const columns = [
    {
      title: t("footer.platform"),
      links: [
        { href: "/#curriculum", label: t("nav.curriculum") },
        { href: "/#features", label: t("nav.features") },
        { href: "/#pricing", label: t("nav.pricing") },
      ],
    },
    {
      title: t("footer.account"),
      links: [
        { href: "/login", label: t("common.signIn") },
        { href: "/signup", label: t("common.signUp") },
        { href: "/signup?type=teacher", label: t("nav.teachers") },
      ],
    },
  ];
  return (
    <footer className="border-t bg-surface">
      <div className="mx-auto grid max-w-[1240px] gap-10 px-4 py-12 sm:px-6 md:grid-cols-[1.4fr_1fr_1fr_1fr]">
        <div className="flex flex-col gap-3">
          <Logo />
          <p className="max-w-xs text-sm text-muted-foreground">{t("footer.tagline")}</p>
        </div>
        {columns.map((col) => (
          <div key={col.title}>
            <h2 className="mb-3 text-sm font-semibold">{col.title}</h2>
            <ul className="flex flex-col gap-2 text-sm text-muted-foreground">
              {col.links.map((l) => (
                <li key={l.href}>
                  <Link href={l.href} className="hover:text-foreground">
                    {l.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
        <div>
          <h2 className="mb-3 text-sm font-semibold">{t("footer.contact")}</h2>
          <ul className="flex flex-col gap-2 text-sm text-muted-foreground">
            {settings.supportEmail ? (
              <li>
                <a href={`mailto:${settings.supportEmail}`} dir="ltr" className="hover:text-foreground">
                  {settings.supportEmail}
                </a>
              </li>
            ) : null}
            <li>
              <Link href="/legal" className="hover:text-foreground">
                {t("footer.legal")}
              </Link>
            </li>
          </ul>
        </div>
      </div>
      <div className="border-t">
        <p className="mx-auto max-w-[1240px] px-4 py-5 text-xs text-muted-foreground sm:px-6">
          <CurrentYear />
        </p>
      </div>
    </footer>
  );
}
