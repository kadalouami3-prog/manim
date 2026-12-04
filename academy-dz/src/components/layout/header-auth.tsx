"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { createClient } from "@/lib/supabase/client";

/**
 * Public pages are cached and identical for everyone, so the signed-in state is
 * detected in the browser. This only changes which buttons are shown; every
 * protected page re-verifies the session on the server.
 */
export function HeaderAuth({ stacked = false }: { stacked?: boolean }) {
  const t = useTranslations("common");
  const [signedIn, setSignedIn] = useState(false);

  useEffect(() => {
    let active = true;
    try {
      const supabase = createClient();
      supabase.auth.getSession().then(({ data }) => {
        if (active) setSignedIn(Boolean(data.session));
      });
    } catch {
      // Supabase not configured: keep the signed-out buttons.
    }
    return () => {
      active = false;
    };
  }, []);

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
