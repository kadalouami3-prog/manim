import type { Metadata } from "next";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { QuestionForm } from "@/components/assessments/question-form";
import { PageHeader } from "@/components/dashboard/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Link } from "@/i18n/navigation";
import { localeDirection } from "@/i18n/routing";
import { requireArea } from "@/lib/auth/session";
import { loadQuestionForEditor } from "@/lib/data/assessments";
import { getCurriculum } from "@/lib/data/public";
import { localized } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("questions.form");
  return { title: t("editTitle") };
}

const UUID = /^[0-9a-f-]{36}$/i;

export default async function EditQuestionPage({ params }: PageProps<"/[locale]/dashboard/teacher/questions/[questionId]">) {
  await requireArea("teacher");
  const { questionId } = await params;
  if (!UUID.test(questionId)) notFound();
  const [question, curriculum, t, locale] = await Promise.all([loadQuestionForEditor(questionId), getCurriculum(), getTranslations(), getLocale()]);
  if (!question) notFound();
  const Back = localeDirection(locale) === "rtl" ? ArrowRight : ArrowLeft;

  return (
    <>
      <Button asChild variant="ghost" size="sm" className="mb-3 -ms-2">
        <Link href="/dashboard/teacher/questions">
          <Back aria-hidden />
          {t("questions.form.back")}
        </Link>
      </Button>
      <PageHeader title={t("questions.form.editTitle")} />
      <Card>
        <CardContent className="pt-5">
          <QuestionForm
            initial={question}
            levels={(curriculum?.levels ?? []).map((l) => ({ id: l.id, name: localized(l, "name", locale) }))}
            subjects={(curriculum?.subjects ?? []).map((s) => ({ id: s.id, name: localized(s, "name", locale) }))}
          />
        </CardContent>
      </Card>
    </>
  );
}
