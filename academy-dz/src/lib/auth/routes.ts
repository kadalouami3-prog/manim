import { routing } from "@/i18n/routing";

/** Paths that require a signed-in user (checked again on the server for every request). */
export const PROTECTED_PREFIXES = ["/dashboard"] as const;
/** Pages a signed-in user has no reason to see. */
export const GUEST_ONLY_PATHS = ["/login", "/signup", "/forgot-password"] as const;

export type Locale = (typeof routing.locales)[number];

/** Splits "/fr/dashboard" into { locale: "fr", path: "/dashboard" }; Arabic has no prefix. */
export function splitLocale(pathname: string): { locale: Locale; path: string } {
  const segments = pathname.split("/");
  const first = segments[1];
  if (first && (routing.locales as readonly string[]).includes(first)) {
    const rest = "/" + segments.slice(2).join("/");
    return { locale: first as Locale, path: rest === "/" ? "/" : rest.replace(/\/$/, "") };
  }
  return { locale: routing.defaultLocale, path: pathname === "/" ? "/" : pathname.replace(/\/$/, "") };
}

/** Builds a locale-aware path: Arabic stays unprefixed (localePrefix "as-needed"). */
export function withLocale(locale: string, path: string): string {
  if (locale === routing.defaultLocale) return path;
  return path === "/" ? `/${locale}` : `/${locale}${path}`;
}

function matches(path: string, prefix: string) {
  return path === prefix || path.startsWith(`${prefix}/`);
}

export function isProtectedPath(path: string): boolean {
  return PROTECTED_PREFIXES.some((p) => matches(path, p));
}

export function isGuestOnlyPath(path: string): boolean {
  return GUEST_ONLY_PATHS.some((p) => matches(path, p));
}
