import { Suspense } from "react";
import type { Metadata } from "next";
import { MailCheck } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { CheckEmailText } from "@/components/auth/check-email";
import { Button } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("auth.checkEmail");
  return { title: t("title"), robots: { index: false } };
}

export default async function CheckEmailPage() {
  const t = await getTranslations("auth.checkEmail");
  return (
    <div className="flex flex-col gap-4 text-center">
      <span className="mx-auto grid size-14 place-items-center rounded-2xl bg-success-soft text-success">
        <MailCheck aria-hidden className="size-7" />
      </span>
      <h1 className="text-2xl font-bold">{t("title")}</h1>
      <Suspense fallback={<p className="h-12 animate-pulse rounded bg-surface" />}>
        <CheckEmailText />
      </Suspense>
      <p className="text-sm text-muted-foreground">{t("hint")}</p>
      <Button asChild variant="outline" size="lg">
        <Link href="/login">{t("back")}</Link>
      </Button>
    </div>
  );
}
