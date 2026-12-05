import { GraduationCap } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { getCurriculum, type Curriculum } from "@/lib/data/public";
import { localized } from "@/lib/utils";
import { SectionHeading } from "./section-heading";

function subjectsFor(c: Curriculum, levelId: string) {
  const ids = new Set(c.levelSubjects.filter((ls) => ls.level_id === levelId).map((ls) => ls.subject_id));
  return c.subjects.filter((s) => ids.has(s.id));
}

function streamsFor(c: Curriculum, levelId: string) {
  const ids = new Set(c.levelStreams.filter((ls) => ls.level_id === levelId).map((ls) => ls.stream_id));
  return c.streams.filter((s) => ids.has(s.id));
}

export async function CurriculumSection() {
  const t = await getTranslations();
  const locale = await getLocale();
  const curriculum = await getCurriculum();

  return (
    <section id="curriculum" aria-labelledby="curriculum-title" className="scroll-mt-20 bg-surface py-16 sm:py-24">
      <div className="mx-auto max-w-[1240px] px-4 sm:px-6">
        <SectionHeading id="curriculum-title" title={t("landing.curriculum.title")} subtitle={t("landing.curriculum.subtitle")} />
        {!curriculum ? (
          <Alert variant="warning" className="mx-auto max-w-xl">
            {t("landing.curriculum.unavailable")}
          </Alert>
        ) : (
          <div className="grid gap-6 lg:grid-cols-2">
            {(["middle", "secondary"] as const).map((cycle) => {
              const levels = curriculum.levels.filter((l) => l.cycle === cycle);
              return (
                <div key={cycle} className="rounded-2xl border bg-card p-5 sm:p-6">
                  <h3 className="flex items-center gap-2 text-lg font-bold">
                    <GraduationCap aria-hidden className="size-5 text-primary" />
                    {t(`cycles.${cycle}`)}
                  </h3>
                  <ol className="mt-5 flex flex-col gap-3">
                    {levels.map((level) => {
                      const streams = streamsFor(curriculum, level.id);
                      const subjects = subjectsFor(curriculum, level.id);
                      return (
                        <li key={level.id} className="rounded-xl border bg-background p-4">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold">{localized(level, "name", locale)}</span>
                            {level.exam_track === "bem" ? <Badge variant="danger">{t("landing.curriculum.bem")}</Badge> : null}
                            {level.exam_track === "bac" ? <Badge variant="danger">{t("landing.curriculum.bac")}</Badge> : null}
                          </div>
                          {subjects.length ? (
                            <div className="mt-2 flex flex-wrap gap-1.5">
                              {subjects.map((s) => (
                                <span
                                  key={s.id}
                                  className="rounded-md px-2 py-0.5 text-xs font-semibold text-white"
                                  style={{ backgroundColor: s.color }}
                                >
                                  {localized(s, "name", locale)}
                                </span>
                              ))}
                            </div>
                          ) : null}
                          {streams.length ? (
                            <p className="mt-2 text-sm text-muted-foreground">
                              <span className="font-medium text-foreground">{t("landing.curriculum.streams")}: </span>
                              {streams.map((s) => localized(s, "name", locale)).join(" · ")}
                            </p>
                          ) : null}
                        </li>
                      );
                    })}
                  </ol>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
