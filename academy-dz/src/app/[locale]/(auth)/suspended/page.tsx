import type { Metadata } from "next";
import { ShieldAlert } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Button } from "@/components/ui/button";
import { signOutAction } from "@/features/auth/actions";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("errors");
  return { title: t("suspendedTitle"), robots: { index: false } };
}

export default async function SuspendedPage() {
  const t = await getTranslations();
  return (
    <div className="flex flex-col items-center gap-4 text-center">
      <span className="grid size-14 place-items-center rounded-2xl bg-danger-soft text-danger">
        <ShieldAlert aria-hidden className="size-7" />
      </span>
      <h1 className="text-2xl font-bold">{t("errors.suspendedTitle")}</h1>
      <p className="text-muted-foreground">{t("errors.suspendedText")}</p>
      <form action={signOutAction} className="w-full">
        <Button type="submit" variant="outline" size="lg" className="w-full">
          {t("common.signOut")}
        </Button>
      </form>
    </div>
  );
}
