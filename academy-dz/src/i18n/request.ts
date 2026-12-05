import { hasLocale } from "next-intl";
import { getRequestConfig } from "next-intl/server";
import { locale as rootLocale } from "next/root-params";
import { routing } from "./routing";

export default getRequestConfig(async ({ locale: explicit, requestLocale }) => {
  let candidate = explicit;
  if (!candidate) {
    try {
      candidate = await rootLocale();
    } catch {
      // next/root-params is unavailable in Server Actions and Route Handlers.
      candidate = await requestLocale;
    }
  }
  const locale = hasLocale(routing.locales, candidate) ? candidate : routing.defaultLocale;
  return {
    locale,
    timeZone: "Africa/Algiers",
    messages: (await import(`../messages/${locale}.json`)).default,
  };
});
