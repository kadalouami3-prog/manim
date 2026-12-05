import { Logo } from "@/components/brand/logo";
import { LanguageSwitcher } from "@/components/layout/language-switcher";
import { Link } from "@/i18n/navigation";

export default function AuthLayout({ children }: LayoutProps<"/[locale]">) {
  return (
    <div className="bg-notebook flex min-h-dvh flex-col">
      <header className="mx-auto flex w-full max-w-[1240px] items-center justify-between px-4 py-4 sm:px-6">
        <Link href="/" className="rounded-lg" aria-label="ACADEMY DZ">
          <Logo />
        </Link>
        <LanguageSwitcher />
      </header>
      <main id="main" className="flex flex-1 items-start justify-center px-4 pt-4 pb-16 sm:items-center sm:pt-0">
        <div className="w-full max-w-md rounded-3xl border bg-card p-6 shadow-xl shadow-ink-900/5 sm:p-8">{children}</div>
      </main>
    </div>
  );
}
