import { defineRouting } from "next-intl/routing";

export const locales = ["ar", "fr", "en"] as const;
export type AppLocale = (typeof locales)[number];

export const routing = defineRouting({
  locales,
  defaultLocale: "ar",
  // Arabic URLs have no prefix (/courses); French and English use /fr, /en.
  localePrefix: "as-needed",
  localeCookie: { maxAge: 60 * 60 * 24 * 365 },
});

export const rtlLocales: readonly AppLocale[] = ["ar"];

export function localeDirection(locale: string): "rtl" | "ltr" {
  return rtlLocales.includes(locale as AppLocale) ? "rtl" : "ltr";
}
