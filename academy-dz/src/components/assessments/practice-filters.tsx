import { Search } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect } from "@/components/ui/input";
import type { Curriculum } from "@/lib/data/public";
import { localized } from "@/lib/utils";

/** Search + level + subject filters (plain GET form, works without JavaScript). */
export async function PracticeFilters({
  curriculum,
  q,
  level,
  subject,
  searchLabel,
  withSearch = true,
}: {
  curriculum: Curriculum | null;
  q?: string;
  level?: string;
  subject?: string;
  searchLabel: string;
  withSearch?: boolean;
}) {
  const [t, tc, locale] = await Promise.all([getTranslations("catalog"), getTranslations("cycles"), getLocale()]);
  return (
    <form method="get" role="search" className={`mb-6 grid gap-2 rounded-2xl border bg-card p-3 ${withSearch ? "sm:grid-cols-[1fr_auto_auto_auto]" : "sm:grid-cols-[1fr_1fr_auto]"}`}>
      {withSearch ? <Input name="q" type="search" defaultValue={q} placeholder={searchLabel} aria-label={searchLabel} maxLength={100} /> : null}
      <NativeSelect name="level" defaultValue={level ?? ""} aria-label={t("allLevels")}>
        <option value="">{t("allLevels")}</option>
        {(["middle", "secondary"] as const).map((cycle) => (
          <optgroup key={cycle} label={tc(cycle)}>
            {(curriculum?.levels ?? [])
              .filter((l) => l.cycle === cycle)
              .map((l) => (
                <option key={l.id} value={l.code}>
                  {localized(l, "name", locale)}
                </option>
              ))}
          </optgroup>
        ))}
      </NativeSelect>
      <NativeSelect name="subject" defaultValue={subject ?? ""} aria-label={t("allSubjects")}>
        <option value="">{t("allSubjects")}</option>
        {(curriculum?.subjects ?? []).map((s) => (
          <option key={s.id} value={s.code}>
            {localized(s, "name", locale)}
          </option>
        ))}
      </NativeSelect>
      <Button type="submit" size="lg">
        <Search aria-hidden />
        {t("filter")}
      </Button>
    </form>
  );
}
