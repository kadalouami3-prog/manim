import type { Metadata } from "next";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { QuestionForm } from "@/components/assessments/question-form";
import { emptyQuestion } from "@/features/assessments/schemas";
import { PageHeader } from "@/components/dashboard/page-header";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Link } from "@/i18n/navigation";
import { localeDirection } from "@/i18n/routing";
import { requireArea } from "@/lib/auth/session";
import { getCurriculum } from "@/lib/data/public";
import { localized, safeNextPath } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("questions.form");
  return { title: t("newTitle") };
}

const UUID = /^[0-9a-f-]{36}$/i;

export default async function NewQuestionPage({ searchParams }: PageProps<"/[locale]/dashboard/teacher/questions/new">) {
  await requireArea("teacher");
  const sp = await searchParams;
  const t = await getTranslations();
  const locale = await getLocale();
  const curriculum = await getCurriculum();
  const Back = localeDirection(locale) === "rtl" ? ArrowRight : ArrowLeft;
  // Opened from an exam: come back to it after saving.
  const returnTo = typeof sp.returnTo === "string" ? safeNextPath(sp.returnTo, "") || undefined : undefined;
  const levels = (curriculum?.levels ?? []).map((l) => ({ id: l.id, name: localized(l, "name", locale) }));
  const subjects = (curriculum?.subjects ?? []).map((s) => ({ id: s.id, name: localized(s, "name", locale) }));
  const level = typeof sp.level === "string" && UUID.test(sp.level) ? sp.level : levels[0]?.id;
  const subject = typeof sp.subject === "string" && UUID.test(sp.subject) ? sp.subject : subjects[0]?.id;

  return (
    <>
      <Button asChild variant="ghost" size="sm" className="mb-3 -ms-2">
        <Link href={returnTo ?? "/dashboard/teacher/questions"}>
          <Back aria-hidden />
          {t("questions.form.back")}
        </Link>
      </Button>
      <PageHeader title={t("questions.form.newTitle")} />
      <Card>
        <CardContent className="pt-5">
          {level && subject ? (
            <QuestionForm initial={emptyQuestion(subject, level)} levels={levels} subjects={subjects} returnTo={returnTo} />
          ) : (
            <Alert variant="danger">{t("errors.genericText")}</Alert>
          )}
        </CardContent>
      </Card>
    </>
  );
}
