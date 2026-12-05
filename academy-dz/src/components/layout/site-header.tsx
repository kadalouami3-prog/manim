import { getTranslations } from "next-intl/server";
import { Logo } from "@/components/brand/logo";
import { Link } from "@/i18n/navigation";
import { HeaderAuth } from "./header-auth";
import { LanguageSwitcher } from "./language-switcher";
import { MobileNav, type NavItem } from "./mobile-nav";

export async function SiteHeader() {
  const t = await getTranslations("nav");
  const items: NavItem[] = [
    { href: "/courses", label: t("courses") },
    { href: "/exercises", label: t("exercises") },
    { href: "/exams", label: t("exams") },
    { href: "/#curriculum", label: t("curriculum") },
    { href: "/#pricing", label: t("pricing") },
    { href: "/signup?type=teacher", label: t("teachers") },
  ];
  return (
    <header className="sticky top-0 z-40 border-b bg-background/85 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-[1240px] items-center gap-4 px-4 sm:px-6">
        <Link href="/" className="rounded-lg" aria-label="ACADEMY DZ">
          <Logo />
        </Link>
        <nav aria-label={t("mainNavigation")} className="ms-6 hidden items-center gap-1 lg:flex">
          {items.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="rounded-lg px-3 py-2 text-[15px] font-medium text-muted-foreground transition-colors hover:text-foreground"
            >
              {item.label}
            </Link>
          ))}
        </nav>
        <div className="ms-auto hidden items-center gap-1 lg:flex">
          <LanguageSwitcher />
          <HeaderAuth />
        </div>
        <div className="ms-auto lg:hidden">
          <MobileNav items={items} />
        </div>
      </div>
    </header>
  );
}
