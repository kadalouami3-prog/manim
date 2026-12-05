"use client";

import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";

export function CheckEmailText() {
  const t = useTranslations("auth.checkEmail");
  const email = (useSearchParams().get("email") ?? "").slice(0, 254);
  // U+2068/U+2069 isolate the (left-to-right) address inside Arabic text.
  return <p className="text-muted-foreground">{t("text", { email: `\u2068${email}\u2069` })}</p>;
}
