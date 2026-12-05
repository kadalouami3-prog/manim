"use client";

import { useEffect } from "react";
import { TriangleAlert } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";

export default function ErrorPage({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  const t = useTranslations();
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <main id="main" className="grid min-h-[60dvh] place-items-center px-4 py-12">
      <div className="flex max-w-md flex-col items-center gap-4 text-center">
        <span className="grid size-14 place-items-center rounded-2xl bg-danger-soft text-danger">
          <TriangleAlert aria-hidden className="size-7" />
        </span>
        <h1 className="text-2xl font-bold">{t("errors.genericTitle")}</h1>
        <p className="text-muted-foreground">{t("errors.genericText")}</p>
        {error.digest ? <p className="font-mono text-xs text-muted-foreground" dir="ltr">ref: {error.digest}</p> : null}
        <div className="flex flex-wrap justify-center gap-2">
          <Button onClick={() => retry()}>{t("common.retry")}</Button>
          <Button asChild variant="outline">
            <Link href="/">{t("errors.goHome")}</Link>
          </Button>
        </div>
      </div>
    </main>
  );
}
