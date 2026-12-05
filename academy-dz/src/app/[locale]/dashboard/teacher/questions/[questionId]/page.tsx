import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { QuestionEditor, type QuestionInitial } from "@/components/assessments/question-editor";
import { PageHeader } from "@/components/dashboard/page-header";
import { Alert } from "@/components/ui/alert";
import { Link } from "@/i18n/navigation";
import { requireArea } from "@/lib/auth/session";
import { getAuthoringContext, signQuestionImages } from "@/lib/data/assessments";
import { createClient } from "@/lib/supabase/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("assess.question");
  return { title: t("editTitle") };
}

const UUID = /^[0-9a-f-]{36}$/i;

export default async function EditQuestionPage({ params }: PageProps<"/[locale]/dashboard/teacher/questions/[questionId]">) {
  const viewer = await requireArea("teacher");
  const { questionId } = await params;
  if (!UUID.test(questionId)) notFound();
  const t = await getTranslations();
  const locale = await getLocale();
  const supabase = await createClient();
  const [{ data: q }, { data: choices }, { data: key }, { data: usage }, ctx] = await Promise.all([
    supabase
      .from("questions")
      .select("id, author_id, type, level_id, subject_id, chapter_id, prompt, image_path, default_points, difficulty, is_shared, tags")
      .eq("id", questionId)
      .maybeSingle(),
    supabase.from("question_choices").select("id, label, sort_order").eq("question_id", questionId).order("sort_order"),
    supabase.from("question_answer_keys").select("*").eq("question_id", questionId).maybeSingle(),
    supabase.from("exam_questions").select("exam_id, exams(id, title)").eq("question_id", questionId),
    getAuthoringContext(viewer, locale),
  ]);
  if (!q) notFound();
  const editable = q.author_id === viewer.id || viewer.permissions.includes("exams.manage_all") || viewer.roles.includes("super_admin");
  const images = await signQuestionImages([q.image_path]);
  const correct = new Set<string>((key?.correct_choice_ids as string[] | undefined) ?? []);

  const initial: QuestionInitial = {
    id: q.id,
    type: q.type,
    levelId: q.level_id ?? "",
    subjectId: q.subject_id,
    chapterId: q.chapter_id ?? "",
    prompt: q.prompt,
    imagePath: q.image_path,
    imageUrl: q.image_path ? (images.get(q.image_path) ?? null) : null,
    points: Number(q.default_points),
    difficulty: q.difficulty,
    shared: q.is_shared,
    tags: q.tags ?? [],
    choices: (choices ?? []).map((c) => ({ id: c.id, label: c.label, correct: correct.has(c.id) })),
    correctBoolean: key?.correct_boolean ?? null,
    accepted: key?.accepted_answers ?? [],
    caseSensitive: key?.case_sensitive ?? false,
    numericAnswer: key?.numeric_answer === null || key?.numeric_answer === undefined ? null : Number(key.numeric_answer),
    tolerance: Number(key?.numeric_tolerance ?? 0),
    relative: key?.tolerance_is_relative ?? false,
    unit: key?.unit ?? "",
    expression: key?.expression_answer ?? "",
    variables: key?.expression_variables ?? ["x"],
    explanation: key?.explanation ?? "",
  };
  const exams = (usage ?? [])
    .map((u) => u.exams as unknown as { id: string; title: string } | null)
    .filter((e): e is { id: string; title: string } => Boolean(e));

  return (
    <>
      <PageHeader title={t("assess.question.editTitle")} />
      {exams.length ? (
        <Alert className="mb-4">
          {t("assess.question.usedIn")}{" "}
          {exams.map((e, i) => (
            <span key={e.id}>
              {i > 0 ? "، " : ""}
              <Link href={`/dashboard/teacher/exams/${e.id}`} className="font-medium underline">
                {e.title}
              </Link>
            </span>
          ))}
        </Alert>
      ) : null}
      {!editable ? <Alert className="mb-4">{t("assess.question.readOnly")}</Alert> : null}
      {ctx.curriculum ? (
        <QuestionEditor curriculum={ctx.curriculum} chapters={ctx.chapters} viewerId={viewer.id} initial={initial} backHref="/dashboard/teacher/questions" />
      ) : (
        <Alert variant="danger">{t("errors.genericText")}</Alert>
      )}
    </>
  );
}
