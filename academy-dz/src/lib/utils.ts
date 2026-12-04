import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** Picks the localised name column (name_ar / name_fr / name_en) with Arabic fallback. */
export function localized(row: object, field: string, locale: string): string {
  const record = row as Record<string, unknown>;
  const value = record[`${field}_${locale}`] || record[`${field}_ar`];
  return typeof value === "string" ? value : "";
}

/** Only allow same-site relative redirects (prevents open-redirects via ?next=). */
export function safeNextPath(next: unknown, fallback = "/dashboard"): string {
  if (typeof next !== "string") return fallback;
  if (!next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return fallback;
  if (next.includes("\n") || next.includes("\r")) return fallback;
  return next;
}

/** Algerian conventions: Arabic UI uses ar-DZ (Latin digits, Maghreb month names). */
export function intlLocale(locale: string): string {
  return locale === "ar" ? "ar-DZ" : locale === "fr" ? "fr-DZ" : "en-GB";
}

export function formatNumber(locale: string, value: number): string {
  return new Intl.NumberFormat(intlLocale(locale)).format(value);
}

export function formatDate(locale: string, value: string | Date, options?: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat(intlLocale(locale), {
    timeZone: "Africa/Algiers",
    dateStyle: "medium",
    ...options,
  }).format(typeof value === "string" ? new Date(value) : value);
}
