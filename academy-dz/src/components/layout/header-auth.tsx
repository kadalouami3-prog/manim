"use client";

import { useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";

/** Supabase keeps the session in `sb-<project>-auth-token` cookies (split into `.0`, `.1`… when long). */
const SESSION_COOKIE = /(?:^|;\s*)sb-[^=;]+-auth-token(?:\.\d+)?=[^;]/;

/**
 * Public pages are cached and identical for everyone, so the signed-in state is
 * detected in the browser. Reading the session cookie is enough to choose which
 * buttons to show, and avoids shipping the Supabase client (and its
 * dependencies) to every visitor. Every protected page re-verifies the session
 * on the server: a stale cookie only means "Dashboard" leads to the login page.
 */
const noSubscription = () => () => {};

export function HeaderAuth({ stacked = false }: { stacked?: boolean }) {
  const t = useTranslations("common");
  // Server render and first paint show the signed-out buttons; the browser then checks the cookie.
  const signedIn = useSyncExternalStore(
    noSubscription,
    () => SESSION_COOKIE.test(document.cookie),
    () => false,
  );

  const size = stacked ? "lg" : "sm";
  if (signedIn) {
    return (
      <Button asChild size={size} className={stacked ? "w-full" : undefined}>
        <Link href="/dashboard">{t("dashboard")}</Link>
      </Button>
    );
  }
  return (
    <div className={stacked ? "flex flex-col gap-2" : "flex items-center gap-2"}>
      <Button asChild variant={stacked ? "outline" : "ghost"} size={size}>
        <Link href="/login">{t("signIn")}</Link>
      </Button>
      <Button asChild size={size}>
        <Link href="/signup">{t("signUp")}</Link>
      </Button>
    </div>
  );
}
