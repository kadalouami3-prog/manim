import { describe, expect, it } from "vitest";
import { isGuestOnlyPath, isProtectedPath, splitLocale, withLocale } from "@/lib/auth/routes";
import { localeDirection } from "@/i18n/routing";
import { localized, safeNextPath } from "@/lib/utils";

describe("locale-aware routing helpers", () => {
  it("splits the locale prefix (Arabic is unprefixed)", () => {
    expect(splitLocale("/")).toEqual({ locale: "ar", path: "/" });
    expect(splitLocale("/dashboard/student")).toEqual({ locale: "ar", path: "/dashboard/student" });
    expect(splitLocale("/fr")).toEqual({ locale: "fr", path: "/" });
    expect(splitLocale("/en/login/")).toEqual({ locale: "en", path: "/login" });
    expect(splitLocale("/france")).toEqual({ locale: "ar", path: "/france" });
  });

  it("builds prefixed paths only for non-default locales", () => {
    expect(withLocale("ar", "/login")).toBe("/login");
    expect(withLocale("fr", "/login")).toBe("/fr/login");
    expect(withLocale("en", "/")).toBe("/en");
  });

  it("classifies protected and guest-only paths", () => {
    expect(isProtectedPath("/dashboard")).toBe(true);
    expect(isProtectedPath("/dashboard/admin/applications")).toBe(true);
    expect(isProtectedPath("/dashboards")).toBe(false);
    expect(isGuestOnlyPath("/login")).toBe(true);
    expect(isGuestOnlyPath("/reset-password")).toBe(false);
  });

  it("uses right-to-left only for Arabic", () => {
    expect(localeDirection("ar")).toBe("rtl");
    expect(localeDirection("fr")).toBe("ltr");
  });
});

describe("safeNextPath (open-redirect protection)", () => {
  it.each([
    ["/dashboard/profile", "/dashboard/profile"],
    ["https://evil.example", "/dashboard"],
    ["//evil.example", "/dashboard"],
    ["/\\evil.example", "/dashboard"],
    ["/ok\r\nSet-Cookie: x", "/dashboard"],
    [undefined, "/dashboard"],
  ])("%s → %s", (input, expected) => {
    expect(safeNextPath(input)).toBe(expected);
  });
});

describe("localized()", () => {
  it("falls back to Arabic when a translation is missing", () => {
    const row = { name_ar: "رياضيات", name_fr: "Mathématiques", name_en: null };
    expect(localized(row, "name", "fr")).toBe("Mathématiques");
    expect(localized(row, "name", "en")).toBe("رياضيات");
  });
});
