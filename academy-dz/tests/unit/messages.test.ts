import { describe, expect, it } from "vitest";
import ar from "@/messages/ar.json";
import en from "@/messages/en.json";
import fr from "@/messages/fr.json";

function flatten(obj: Record<string, unknown>, prefix = ""): Record<string, string> {
  return Object.entries(obj).reduce<Record<string, string>>((acc, [key, value]) => {
    const path = prefix ? `${prefix}.${key}` : key;
    if (value && typeof value === "object") Object.assign(acc, flatten(value as Record<string, unknown>, path));
    else acc[path] = String(value);
    return acc;
  }, {});
}

const placeholders = (text: string) =>
  [...text.matchAll(/\{(\w+)[,}]/g)].map((m) => m[1]).sort().join(",");

/** next-intl reads a dot as nesting, so a key such as "chargily.test" would never be found. */
function dottedKeys(obj: Record<string, unknown>, prefix = ""): string[] {
  return Object.entries(obj).flatMap(([key, value]) => [
    ...(key.includes(".") ? [`${prefix}${key}`] : []),
    ...(value && typeof value === "object" ? dottedKeys(value as Record<string, unknown>, `${prefix}${key}/`) : []),
  ]);
}

describe("translations", () => {
  const base = flatten(ar);
  it("no key contains a dot", () => {
    for (const messages of [ar, fr, en]) expect(dottedKeys(messages)).toEqual([]);
  });
  for (const [name, messages] of Object.entries({ fr, en })) {
    const other = flatten(messages);
    it(`${name} has exactly the same keys as Arabic`, () => {
      expect(Object.keys(other).sort()).toEqual(Object.keys(base).sort());
    });
    it(`${name} uses the same placeholders as Arabic`, () => {
      for (const key of Object.keys(base)) {
        expect(placeholders(other[key] ?? ""), key).toBe(placeholders(base[key]));
      }
    });
  }
  it("has no empty strings", () => {
    for (const messages of [ar, fr, en]) {
      for (const [key, value] of Object.entries(flatten(messages))) expect(value.trim(), key).not.toBe("");
    }
  });
});
