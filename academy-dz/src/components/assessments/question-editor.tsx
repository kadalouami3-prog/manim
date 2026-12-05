"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { CheckCircle2, ImagePlus, Plus, Trash2, XCircle } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { MarkdownField } from "@/components/content/markdown-field";
import { RichText } from "@/components/content/rich-text";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input, NativeSelect, Textarea } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { checkExpressionAction, deleteQuestionAction, saveQuestionAction } from "@/features/assessments/question-actions";
import {
  DIFFICULTIES,
  MAX_QUESTION_IMAGE_BYTES,
  QUESTION_IMAGE_TYPES,
  QUESTION_TYPES,
  parseVariables,
  type QuestionType,
} from "@/features/assessments/schemas";
import { safeFileName } from "@/features/courses/schemas";
import { useRouter } from "@/i18n/navigation";
import type { Curriculum } from "@/lib/data/public";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { ScopeFields, type ChapterOption, type Scope } from "./scope-fields";

export interface QuestionInitial {
  id: string;
  type: QuestionType;
  levelId: string;
  subjectId: string;
  chapterId: string;
  prompt: string;
  imagePath: string | null;
  imageUrl: string | null;
  points: number;
  difficulty: (typeof DIFFICULTIES)[number];
  shared: boolean;
  tags: string[];
  choices: { id: string; label: string; correct: boolean }[];
  correctBoolean: boolean | null;
  accepted: string[];
  caseSensitive: boolean;
  numericAnswer: number | null;
  tolerance: number;
  relative: boolean;
  unit: string;
  expression: string;
  variables: string[];
  explanation: string;
}

interface ChoiceDraft {
  key: string;
  id?: string;
  label: string;
  correct: boolean;
}

let keySeq = 0;
const newKey = () => `c${++keySeq}`;

export function QuestionEditor({
  curriculum,
  chapters,
  viewerId,
  initial,
  examId,
  defaultScope,
  backHref,
}: {
  curriculum: Curriculum;
  chapters: ChapterOption[];
  viewerId: string;
  initial?: QuestionInitial;
  /** When set, a new question is also added to this exam. */
  examId?: string;
  /** Level, subject and chapter suggested for a new question (e.g. the exam's). */
  defaultScope?: Scope;
  backHref: string;
}) {
  const t = useTranslations("assess.question");
  const tc = useTranslations();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [type, setType] = useState<QuestionType>(initial?.type ?? "single_choice");
  const [scope, setScope] = useState<Scope>({
    levelId: initial?.levelId ?? defaultScope?.levelId ?? "",
    subjectId: initial?.subjectId ?? defaultScope?.subjectId ?? "",
    chapterId: initial?.chapterId ?? defaultScope?.chapterId ?? "",
  });
  const [prompt, setPrompt] = useState(initial?.prompt ?? "");
  const [explanation, setExplanation] = useState(initial?.explanation ?? "");
  const [choices, setChoices] = useState<ChoiceDraft[]>(
    initial?.choices.length
      ? initial.choices.map((c) => ({ ...c, key: newKey() }))
      : [
          { key: newKey(), label: "", correct: true },
          { key: newKey(), label: "", correct: false },
        ],
  );
  const [correctBoolean, setCorrectBoolean] = useState<boolean | null>(initial?.correctBoolean ?? null);
  const [expression, setExpression] = useState(initial?.expression ?? "");
  const [variables, setVariables] = useState(initial?.variables.join(", ") ?? "x");
  const [relative, setRelative] = useState(initial?.relative ?? false);
  const [imagePath, setImagePath] = useState<string | null>(initial?.imagePath ?? null);
  const [imageUrl, setImageUrl] = useState<string | null>(initial?.imageUrl ?? null);
  const [uploading, setUploading] = useState(false);
  const [invalid, setInvalid] = useState<{ field?: string; error: string } | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  // Live validity check of the expected expression (computed by the database).
  const signature = `${expression}\u0000${variables}`;
  const [checked, setChecked] = useState<{ signature: string; ok: boolean } | null>(null);
  const parsedVariables = parseVariables(variables);
  const expressionOk =
    type !== "math_expression" || !expression.trim() ? null : !parsedVariables ? false : checked?.signature === signature ? checked.ok : null;
  useEffect(() => {
    const vars = parseVariables(variables);
    if (type !== "math_expression" || !expression.trim() || !vars) return;
    const timer = setTimeout(() => {
      void checkExpressionAction(expression, vars).then((ok) => setChecked({ signature: `${expression}\u0000${variables}`, ok }));
    }, 500);
    return () => clearTimeout(timer);
  }, [type, expression, variables]);

  const usesChoices = type === "single_choice" || type === "multiple_choice";

  function setCorrect(key: string, value: boolean) {
    setChoices((list) => list.map((c) => (type === "single_choice" ? { ...c, correct: c.key === key } : c.key === key ? { ...c, correct: value } : c)));
  }

  async function uploadImage(file: File) {
    if (!(QUESTION_IMAGE_TYPES as readonly string[]).includes(file.type)) return toast.error(t("imageType"));
    if (file.size > MAX_QUESTION_IMAGE_BYTES) return toast.error(t("imageTooLarge"));
    setUploading(true);
    try {
      const supabase = createClient();
      const path = `${viewerId}/${crypto.randomUUID()}-${safeFileName(file.name)}`;
      const { error } = await supabase.storage.from("question-images").upload(path, file, { contentType: file.type, upsert: false });
      if (error) throw error;
      const { data } = await supabase.storage.from("question-images").createSignedUrl(path, 3600);
      setImagePath(path);
      setImageUrl(data?.signedUrl ?? null);
    } catch {
      toast.error(t("error"));
    } finally {
      setUploading(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  }

  function submit(form: HTMLFormElement) {
    const fd = new FormData(form);
    setInvalid(null);
    startTransition(async () => {
      const result = await saveQuestionAction(
        {
          id: initial?.id,
          type,
          subjectId: scope.subjectId,
          levelId: scope.levelId,
          chapterId: scope.chapterId,
          prompt,
          imagePath,
          points: Number(String(fd.get("points") ?? "1").replace(",", ".")),
          difficulty: String(fd.get("difficulty") ?? "medium") as QuestionInitial["difficulty"],
          shared: fd.get("shared") === "on",
          tags: String(fd.get("tags") ?? ""),
          choices: usesChoices ? choices.map((c) => ({ id: c.id, label: c.label, correct: c.correct })) : [],
          correctBoolean,
          accepted: String(fd.get("accepted") ?? ""),
          caseSensitive: fd.get("caseSensitive") === "on",
          numericAnswer: String(fd.get("numericAnswer") ?? ""),
          tolerance: String(fd.get("tolerance") ?? ""),
          relative,
          unit: String(fd.get("unit") ?? ""),
          expression,
          variables,
          explanation,
        },
        initial ? undefined : examId,
      );
      if (result.ok) {
        toast.success(t("saved"));
        if (examId && !initial) router.replace(`/dashboard/teacher/exams/${examId}`);
        else if (!initial) router.replace(`/dashboard/teacher/questions/${result.id}`);
        else router.refresh();
      } else {
        setInvalid({ field: result.field, error: result.error });
        const known = ["choicesMin", "singleCorrect", "multiCorrect", "notTaught", "invalid_expression", "invalid_variables", "exam_has_attempts"];
        toast.error(known.includes(result.error) ? t(`errors.${result.error}`) : t("error"));
      }
    });
  }

  function remove() {
    if (!initial || !window.confirm(t("deleteConfirm"))) return;
    startTransition(async () => {
      const result = await deleteQuestionAction(initial.id);
      if (result.ok) {
        toast.success(t("deleted"));
        router.replace("/dashboard/teacher/questions");
      } else {
        toast.error(result.error === "inUse" ? t("inUse") : t("error"));
      }
    });
  }

  const fieldError = (field: string) => (invalid?.field === field ? (invalid.error in ERROR_KEYS ? t(`errors.${invalid.error}`) : tc("validation.required")) : null);

  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        submit(e.currentTarget);
      }}
    >
      <Field id="type" label={t("type")}>
        {(p) => (
          <NativeSelect {...p} value={type} onChange={(e) => setType(e.target.value as QuestionType)}>
            {QUESTION_TYPES.map((qt) => (
              <option key={qt} value={qt}>
                {t(`types.${qt}`)}
              </option>
            ))}
          </NativeSelect>
        )}
      </Field>
      <p className="-mt-3 text-sm text-muted-foreground">{t(`typeHints.${type}`)}</p>

      <ScopeFields curriculum={curriculum} chapters={chapters} value={scope} onChange={setScope} errorField={invalid?.field} errorText={invalid?.error === "notTaught" ? t("errors.notTaught") : undefined} />

      <MarkdownField id="prompt" label={t("prompt")} hint={t("promptHint")} value={prompt} onChange={setPrompt} maxLength={20000} required error={fieldError("prompt")} />

      <div className="flex flex-col gap-2">
        <span className="text-sm font-semibold">{t("image")}</span>
        {imageUrl ? (
          <div className="flex flex-wrap items-start gap-3">
            {/* Signed, short-lived URL of a private image. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={imageUrl} alt={t("image")} className="max-h-48 rounded-xl border bg-white object-contain" />
            <Button type="button" variant="ghost" className="text-danger" onClick={() => { setImagePath(null); setImageUrl(null); }}>
              <Trash2 aria-hidden />
              {t("removeImage")}
            </Button>
          </div>
        ) : null}
        <input
          ref={fileInput}
          type="file"
          accept={QUESTION_IMAGE_TYPES.join(",")}
          className="sr-only"
          aria-label={t("addImage")}
          data-testid="question-image"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void uploadImage(file);
          }}
        />
        <div>
          <Button type="button" variant="outline" disabled={uploading} onClick={() => fileInput.current?.click()}>
            {uploading ? <Spinner /> : <ImagePlus aria-hidden />}
            {imageUrl ? t("replaceImage") : t("addImage")}
          </Button>
        </div>
        <p className="text-sm text-muted-foreground">{t("imageHint")}</p>
      </div>

      <section aria-labelledby="answer-heading" className="flex flex-col gap-4 rounded-2xl border bg-surface/50 p-4">
        <h2 id="answer-heading" className="font-semibold">
          {t("answer")}
        </h2>

        {usesChoices ? (
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1 text-sm text-muted-foreground">{type === "single_choice" ? t("choicesHintSingle") : t("choicesHintMulti")}</legend>
            <ol className="flex flex-col gap-2">
              {choices.map((c, index) => (
                <li key={c.key} className={cn("rounded-xl border bg-card p-2", c.correct && "border-success")}>
                  <div className="flex items-center gap-2">
                    <label className="flex shrink-0 items-center gap-1.5 px-1 text-sm">
                      <input
                        type={type === "single_choice" ? "radio" : "checkbox"}
                        name="correctChoice"
                        checked={c.correct}
                        onChange={(e) => setCorrect(c.key, e.target.checked)}
                        className="size-5 accent-[var(--success)]"
                        aria-label={`${t("correct")}: ${t("choice", { n: index + 1 })}`}
                      />
                      <span className="sr-only sm:not-sr-only">{t("correct")}</span>
                    </label>
                    <Input
                      value={c.label}
                      onChange={(e) => setChoices((list) => list.map((x) => (x.key === c.key ? { ...x, label: e.target.value } : x)))}
                      placeholder={t("choice", { n: index + 1 })}
                      aria-label={t("choice", { n: index + 1 })}
                      maxLength={2000}
                      dir="auto"
                      className="h-11"
                    />
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="size-10 text-danger"
                      disabled={choices.length <= 2}
                      onClick={() => setChoices((list) => list.filter((x) => x.key !== c.key))}
                      aria-label={`${t("removeChoice")}: ${t("choice", { n: index + 1 })}`}
                    >
                      <Trash2 aria-hidden />
                    </Button>
                  </div>
                  {c.label.includes("$") || c.label.includes("\\(") ? (
                    <div className="px-2 pt-1 text-sm">
                      <RichText source={c.label} />
                    </div>
                  ) : null}
                </li>
              ))}
            </ol>
            {fieldError("choices") ? <p className="text-sm text-danger">{fieldError("choices")}</p> : null}
            <div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={choices.length >= 10}
                onClick={() => setChoices((list) => [...list, { key: newKey(), label: "", correct: false }])}
              >
                <Plus aria-hidden />
                {t("addChoice")}
              </Button>
            </div>
          </fieldset>
        ) : null}

        {type === "true_false" ? (
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1 text-sm text-muted-foreground">{t("trueFalseHint")}</legend>
            <div className="grid grid-cols-2 gap-2">
              {([true, false] as const).map((v) => (
                <label key={String(v)} className="flex items-center gap-2 rounded-xl border bg-card px-3 py-3 has-[:checked]:border-success">
                  <input type="radio" name="correctBoolean" checked={correctBoolean === v} onChange={() => setCorrectBoolean(v)} className="size-5 accent-[var(--success)]" />
                  <span className="font-medium">{v ? t("true") : t("false")}</span>
                </label>
              ))}
            </div>
            {fieldError("correctBoolean") ? <p className="text-sm text-danger">{fieldError("correctBoolean")}</p> : null}
          </fieldset>
        ) : null}

        {type === "short_answer" ? (
          <>
            <Field id="accepted" label={t("accepted")} hint={t("acceptedHint")} error={fieldError("accepted")}>
              {(p) => <Textarea {...p} name="accepted" maxLength={10000} dir="auto" className="min-h-24" defaultValue={initial?.accepted.join("\n") ?? ""} />}
            </Field>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="caseSensitive" defaultChecked={initial?.caseSensitive} className="size-5 accent-[var(--primary)]" />
              {t("caseSensitive")}
            </label>
          </>
        ) : null}

        {type === "numeric" ? (
          <div className="grid gap-4 sm:grid-cols-3">
            <Field id="numericAnswer" label={t("numericAnswer")} error={fieldError("numericAnswer")}>
              {(p) => <Input {...p} name="numericAnswer" inputMode="decimal" dir="ltr" defaultValue={initial?.numericAnswer?.toString() ?? ""} />}
            </Field>
            <Field id="tolerance" label={relative ? t("tolerancePercent") : t("tolerance")} hint={t("toleranceHint")} error={fieldError("tolerance")}>
              {(p) => (
                <Input
                  {...p}
                  name="tolerance"
                  inputMode="decimal"
                  dir="ltr"
                  defaultValue={initial ? String(initial.relative ? Math.round(initial.tolerance * 100000) / 1000 : initial.tolerance) : "0"}
                />
              )}
            </Field>
            <Field id="unit" label={t("unit")} optionalLabel={tc("common.optional")}>
              {(p) => <Input {...p} name="unit" maxLength={40} dir="ltr" placeholder="m/s²" defaultValue={initial?.unit ?? ""} />}
            </Field>
            <label className="flex items-center gap-2 text-sm sm:col-span-3">
              <input type="checkbox" checked={relative} onChange={(e) => setRelative(e.target.checked)} className="size-5 accent-[var(--primary)]" />
              {t("relative")}
            </label>
          </div>
        ) : null}

        {type === "math_expression" ? (
          <div className="grid gap-4 sm:grid-cols-[1fr_10rem]">
            <Field id="expression" label={t("expression")} hint={t("expressionHint")} error={fieldError("expression")}>
              {(p) => <Input {...p} value={expression} onChange={(e) => setExpression(e.target.value)} maxLength={500} dir="ltr" placeholder="2*x*exp(x^2)" className="font-mono" />}
            </Field>
            <Field id="variables" label={t("variables")} hint={t("variablesHint")} error={fieldError("variables")}>
              {(p) => <Input {...p} value={variables} onChange={(e) => setVariables(e.target.value)} maxLength={40} dir="ltr" className="font-mono" />}
            </Field>
            {expressionOk !== null ? (
              <p className={cn("flex items-center gap-1.5 text-sm sm:col-span-2", expressionOk ? "text-success" : "text-danger")} role="status">
                {expressionOk ? <CheckCircle2 aria-hidden className="size-4" /> : <XCircle aria-hidden className="size-4" />}
                {expressionOk ? t("expressionValid") : t("expressionInvalid")}
              </p>
            ) : null}
          </div>
        ) : null}

        {type === "essay" ? <p className="text-sm">{t("essayNote")}</p> : null}
      </section>

      <MarkdownField
        id="explanation"
        label={t("explanation")}
        hint={t("explanationHint")}
        value={explanation}
        onChange={setExplanation}
        maxLength={50000}
        optionalLabel={tc("common.optional")}
        minHeight="min-h-28"
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <Field id="points" label={t("points")} hint={t("pointsHint")}>
          {(p) => <Input {...p} name="points" inputMode="decimal" dir="ltr" required defaultValue={initial?.points?.toString() ?? "1"} />}
        </Field>
        <Field id="difficulty" label={t("difficulty")}>
          {(p) => (
            <NativeSelect {...p} name="difficulty" defaultValue={initial?.difficulty ?? "medium"}>
              {DIFFICULTIES.map((d) => (
                <option key={d} value={d}>
                  {tc(`assess.difficulty.${d}`)}
                </option>
              ))}
            </NativeSelect>
          )}
        </Field>
        <Field id="tags" label={t("tags")} optionalLabel={tc("common.optional")}>
          {(p) => <Input {...p} name="tags" maxLength={1000} defaultValue={initial?.tags.join("، ") ?? ""} />}
        </Field>
      </div>
      <label className="flex items-start gap-2">
        <input type="checkbox" name="shared" defaultChecked={initial?.shared} className="mt-1 size-5 accent-[var(--primary)]" />
        <span>
          <span className="block font-medium">{t("shared")}</span>
          <span className="text-sm text-muted-foreground">{t("sharedHint")}</span>
        </span>
      </label>

      <div className="sticky bottom-20 z-10 flex flex-wrap items-center gap-2 rounded-2xl border bg-card/95 p-3 backdrop-blur lg:bottom-4">
        <Button type="submit" size="lg" disabled={pending || uploading}>
          {pending ? <Spinner /> : null}
          {pending ? tc("common.saving") : examId && !initial ? t("saveAndAdd") : tc("common.save")}
        </Button>
        <Button type="button" variant="ghost" onClick={() => router.push(backHref)}>
          {tc("common.back")}
        </Button>
        {initial ? (
          <Button type="button" variant="ghost" className="ms-auto text-danger" disabled={pending} onClick={remove}>
            <Trash2 aria-hidden />
            {t("delete")}
          </Button>
        ) : null}
      </div>
    </form>
  );
}

const ERROR_KEYS = {
  choicesMin: true,
  singleCorrect: true,
  multiCorrect: true,
  notTaught: true,
  invalid_expression: true,
  invalid_variables: true,
  variables: true,
  number: true,
} as const;
