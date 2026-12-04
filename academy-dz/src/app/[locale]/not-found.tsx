import { FileQuestion } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Logo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";

export default async function NotFound() {
  const t = await getTranslations("errors");
  return (
    <main id="main" className="bg-notebook grid min-h-dvh place-items-center px-4">
      <div className="flex max-w-md flex-col items-center gap-4 rounded-3xl border bg-card p-8 text-center">
        <Logo />
        <span className="grid size-14 place-items-center rounded-2xl bg-ink-50 text-ink-700 dark:bg-ink-900 dark:text-ink-200">
          <FileQuestion aria-hidden className="size-7" />
        </span>
        <h1 className="text-2xl font-bold">{t("notFoundTitle")}</h1>
        <p className="text-muted-foreground">{t("notFoundText")}</p>
        <Button asChild size="lg">
          <Link href="/">{t("goHome")}</Link>
        </Button>
      </div>
    </main>
  );
}
