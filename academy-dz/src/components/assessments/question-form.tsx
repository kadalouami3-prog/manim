"use client";

import { useDeferredValue, useState, useTransition } from "react";
import { Plus, Trash2, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { RichText } from "@/components/content/rich-text";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input, NativeSelect, Textarea } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { checkExpressionAction, deleteQuestionAction, saveQuestionAction } from "@/features/assessments/actions";
import { DIFFICULTIES, parseDecimal, QUESTION_TYPES, type QuestionInitial, type QuestionType } from "@/features/assessments/schemas";

export type { QuestionInitial };
import { useRouter } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

type Option = { id: string; name: string };

function MathPreview({ source, empty }: { source: string; empty: string }) {
  const value = useDeferredValue(source);
  return (
    <div className="min-h-12 rounded-xl border border-dashed bg-surface px-3 py-2 text-[15px]">
      {value.trim() ? <RichText source={value} /> : <span className="text-sm text-muted-foreground">{empty}</span>}
    </div>
  );
}

export function QuestionForm({
  initial,
  levels,
  subjects,
  returnTo,
}: {
  initial: QuestionInitial;
  levels: Option[];
  subjects: Option[];
  /** Where to go after creating a question (defaults to its edit page). */
  returnTo?: string;
}) {
  const t = useTranslations("questions.form");
  const ta = useTranslations("assess");
  const tc = useTranslations();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [q, setQ] = useState<QuestionInitial>(initial);
  const [tags, setTags] = useState(initial.tags.join("، "));
  const [points, setPoints] = useState(String(initial.points));
  const [numeric, setNumeric] = useState(initial.numericAnswer?.toString() ?? "");
  const [tolerance, setTolerance] = useState(String(initial.numericTolerance));
  const [accepted, setAccepted] = useState(initial.acceptedAnswers.join("\n"));
  const [invalid, setInvalid] = useState<string | undefined>();
  const [exprOk, setExprOk] = useState<boolean | null>(null);
  const set = <K extends keyof QuestionInitial>(key: K, value: QuestionInitial[K]) => setQ((prev) => ({ ...prev, [key]: value }));
  const isChoice = q.type === "single_choice" || q.type === "multiple_choice";

  function setChoice(index: number, patch: Partial<QuestionInitial["choices"][number]>) {
    setQ((prev) => ({
      ...prev,
      choices: prev.choices.map((c, i) => {
        if (i === index) return { ...c, ...patch };
        // A single-choice question has exactly one correct answer.
        if (patch.correct && prev.type === "single_choice") return { ...c, correct: false };
        return c;
      }),
    }));
  }

  function changeType(type: QuestionType) {
    setQ((prev) => {
      let choices = prev.choices;
      if (type === "single_choice" && choices.filter((c) => c.correct).length > 1) {
        const first = choices.findIndex((c) => c.correct);
        choices = choices.map((c, i) => ({ ...c, correct: i === first }));
      }
      return { ...prev, type, choices };
    });
  }

  async function checkExpression() {
    if (!q.expression.trim()) return setExprOk(null);
    setExprOk(await checkExpressionAction(q.expression, q.variables));
  }

  function save() {
    setInvalid(undefined);
    const pts = parseDecimal(points);
    const num = numeric.trim() ? parseDecimal(numeric) : null;
    const tol = parseDecimal(tolerance || "0");
    if (pts === null || pts <= 0) return setInvalid("points");
    if (q.type === "numeric" && (num === null || tol === null || tol < 0)) return setInvalid(num === null ? "numericAnswer" : "numericTolerance");
    startTransition(async () => {
      const result = await saveQuestionAction({
        ...q,
        points: pts,
        tags,
        choices: isChoice ? q.choices.map((c) => ({ ...c, label: c.label.trim() })) : [],
        acceptedAnswers: accepted.split("\n").map((a) => a.trim()).filter(Boolean),
        numericAnswer: num,
        numericTolerance: tol ?? 0,
      });
      if (result.ok) {
        toast.success(t("saved"));
        if (!q.id) router.replace(returnTo ?? `/dashboard/teacher/questions/${result.id}`);
        else router.refresh();
      } else {
        setInvalid(result.field);
        toast.error(
          result.error === "invalidExpression"
            ? t("invalidExpression")
            : result.field === "choices"
              ? t("needCorrect")
              : t("error"),
        );
      }
    });
  }

  function remove() {
    if (!q.id || !window.confirm(t("deleteConfirm"))) return;
    startTransition(async () => {
      const result = await deleteQuestionAction(q.id!);
      if (result.ok) {
        toast.success(t("deleted"));
        router.replace("/dashboard/teacher/questions");
      } else {
        toast.error(result.error === "exam_locked" ? t("inUse") : t("error"));
      }
    });
  }

  const required = tc("validation.required");

  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Field id="type" label={t("type")}>
          {(p) => (
            <NativeSelect {...p} value={q.type} onChange={(e) => changeType(e.target.value as QuestionType)}>
              {QUESTION_TYPES.map((type) => (
                <option key={type} value={type}>
                  {ta(`types.${type}`)}
                </option>
              ))}
            </NativeSelect>
          )}
        </Field>
        <Field id="levelId" label={t("level")}>
          {(p) => (
            <NativeSelect {...p} value={q.levelId} onChange={(e) => set("levelId", e.target.value)}>
              {levels.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </NativeSelect>
          )}
        </Field>
        <Field id="subjectId" label={t("subject")}>
          {(p) => (
            <NativeSelect {...p} value={q.subjectId} onChange={(e) => set("subjectId", e.target.value)}>
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </NativeSelect>
          )}
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field id="points" label={t("points")} error={invalid === "points" ? required : null}>
            {(p) => <Input {...p} value={points} onChange={(e) => setPoints(e.target.value)} inputMode="decimal" dir="ltr" />}
          </Field>
          <Field id="difficulty" label={t("difficulty")}>
            {(p) => (
              <NativeSelect {...p} value={q.difficulty} onChange={(e) => set("difficulty", e.target.value as QuestionInitial["difficulty"])}>
                {DIFFICULTIES.map((d) => (
                  <option key={d} value={d}>
                    {ta(`difficulty.${d}`)}
                  </option>
                ))}
              </NativeSelect>
            )}
          </Field>
        </div>
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        <Field id="prompt" label={t("prompt")} hint={t("promptHint")} error={invalid === "prompt" ? required : null}>
          {(p) => <Textarea {...p} value={q.prompt} onChange={(e) => set("prompt", e.target.value)} maxLength={20000} dir="auto" className="min-h-36" required />}
        </Field>
        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-semibold">{t("preview")}</span>
          <MathPreview source={q.prompt} empty={t("previewEmpty")} />
        </div>
      </div>

      <fieldset className="flex flex-col gap-3 rounded-2xl border p-4" aria-invalid={invalid === "choices" || undefined}>
        <legend className="px-1 text-sm font-semibold">{t("answer")}</legend>

        {isChoice ? (
          <>
            <p className="text-sm text-muted-foreground">{q.type === "single_choice" ? t("correctHintSingle") : t("correctHintMultiple")}</p>
            <ol className="flex flex-col gap-2">
              {q.choices.map((choice, i) => (
                <li key={choice.id ?? `new-${i}`} className="flex flex-col gap-1.5 rounded-xl border bg-surface/50 p-2.5">
                  <div className="flex items-center gap-2">
                    <label className="flex shrink-0 items-center gap-1.5 text-sm font-medium">
                      <input
                        type={q.type === "single_choice" ? "radio" : "checkbox"}
                        name="correct"
                        checked={choice.correct}
                        onChange={(e) => setChoice(i, { correct: e.target.checked })}
                        className="size-5 accent-[var(--success)]"
                      />
                      <span className="sr-only sm:not-sr-only">{t("correct")}</span>
                    </label>
                    <Input
                      aria-label={t("choiceLabel", { n: i + 1 })}
                      value={choice.label}
                      onChange={(e) => setChoice(i, { label: e.target.value })}
                      maxLength={2000}
                      dir="auto"
                      className="h-11"
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={t("removeChoice")}
                      disabled={q.choices.length <= 2}
                      onClick={() => set("choices", q.choices.filter((_, j) => j !== i))}
                    >
                      <X aria-hidden />
                    </Button>
                  </div>
                  {/\$|\\\(/.test(choice.label) ? <MathPreview source={choice.label} empty="" /> : null}
                </li>
              ))}
            </ol>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="self-start"
              disabled={q.choices.length >= 10}
              onClick={() => set("choices", [...q.choices, { id: null, label: "", correct: false }])}
            >
              <Plus aria-hidden />
              {t("addChoice")}
            </Button>
          </>
        ) : null}

        {q.type === "true_false" ? (
          <div role="radiogroup" aria-label={t("trueFalseAnswer")} className="flex gap-3">
            {[true, false].map((v) => (
              <label key={String(v)} className={cn("flex flex-1 items-center justify-center gap-2 rounded-xl border p-3 font-medium", q.correctBoolean === v && "border-success bg-success-soft")}>
                <input type="radio" name="tf" checked={q.correctBoolean === v} onChange={() => set("correctBoolean", v)} className="size-5 accent-[var(--success)]" />
                {v ? ta("true") : ta("false")}
              </label>
            ))}
            {invalid === "correctBoolean" ? <p className="text-sm text-danger">{required}</p> : null}
          </div>
        ) : null}

        {q.type === "short_answer" ? (
          <>
            <Field id="accepted" label={t("acceptedAnswers")} hint={t("acceptedHint")} error={invalid === "acceptedAnswers" ? required : null}>
              {(p) => <Textarea {...p} value={accepted} onChange={(e) => setAccepted(e.target.value)} dir="auto" className="min-h-24" />}
            </Field>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={q.caseSensitive} onChange={(e) => set("caseSensitive", e.target.checked)} className="size-5 accent-[var(--primary)]" />
              {t("caseSensitive")}
            </label>
          </>
        ) : null}

        {q.type === "numeric" ? (
          <div className="grid gap-3 sm:grid-cols-3">
            <Field id="numericAnswer" label={t("numericAnswer")} error={invalid === "numericAnswer" ? required : null}>
              {(p) => <Input {...p} value={numeric} onChange={(e) => setNumeric(e.target.value)} inputMode="decimal" dir="ltr" placeholder="9.81" />}
            </Field>
            <Field id="numericTolerance" label={t("tolerance")} hint={t("toleranceHint")} error={invalid === "numericTolerance" ? required : null}>
              {(p) => <Input {...p} value={tolerance} onChange={(e) => setTolerance(e.target.value)} inputMode="decimal" dir="ltr" />}
            </Field>
            <Field id="unit" label={t("unit")} optionalLabel={tc("common.optional")}>
              {(p) => <Input {...p} value={q.unit} onChange={(e) => set("unit", e.target.value)} maxLength={40} dir="ltr" placeholder="m/s²" />}
            </Field>
            <label className="flex items-center gap-2 text-sm sm:col-span-3">
              <input type="checkbox" checked={q.toleranceRelative} onChange={(e) => set("toleranceRelative", e.target.checked)} className="size-5 accent-[var(--primary)]" />
              {t("toleranceRelative")}
            </label>
          </div>
        ) : null}

        {q.type === "math_expression" ? (
          <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_10rem]">
            <Field
              id="expression"
              label={t("expression")}
              hint={exprOk === false ? undefined : t("expressionHint")}
              error={invalid === "expression" || exprOk === false ? t("invalidExpression") : null}
            >
              {(p) => (
                <Input
                  {...p}
                  value={q.expression}
                  onChange={(e) => {
                    set("expression", e.target.value);
                    setExprOk(null);
                  }}
                  onBlur={checkExpression}
                  maxLength={500}
                  dir="ltr"
                  className="font-mono"
                  placeholder="2x*e^(x^2)"
                />
              )}
            </Field>
            <Field id="variables" label={t("variables")} hint={t("variablesHint")}>
              {(p) => (
                <Input
                  {...p}
                  value={q.variables.join(",")}
                  onChange={(e) =>
                    set(
                      "variables",
                      e.target.value
                        .toLowerCase()
                        .split(/[\s,،]+/)
                        .filter((v) => /^[a-df-z]$/.test(v))
                        .slice(0, 5),
                    )
                  }
                  dir="ltr"
                  className="font-mono"
                />
              )}
            </Field>
            {exprOk ? <p className="text-sm text-success sm:col-span-2">{t("expressionOk")}</p> : null}
          </div>
        ) : null}

        {q.type === "essay" ? <p className="text-sm text-muted-foreground">{t("essayNote")}</p> : null}
      </fieldset>

      <Field id="explanation" label={t("explanation")} hint={t("explanationHint")} optionalLabel={tc("common.optional")}>
        {(p) => <Textarea {...p} value={q.explanation} onChange={(e) => set("explanation", e.target.value)} maxLength={50000} dir="auto" className="min-h-24" />}
      </Field>
      {q.explanation.trim() ? <MathPreview source={q.explanation} empty="" /> : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="tags" label={t("tags")} optionalLabel={tc("common.optional")}>
          {(p) => <Input {...p} value={tags} onChange={(e) => setTags(e.target.value)} maxLength={1000} dir="auto" />}
        </Field>
        <label className="flex items-start gap-2 self-end rounded-xl border p-3">
          <input type="checkbox" checked={q.shared} onChange={(e) => set("shared", e.target.checked)} className="mt-1 size-5 accent-[var(--primary)]" />
          <span>
            <span className="block font-medium">{t("shared")}</span>
            <span className="text-sm text-muted-foreground">{t("sharedHint")}</span>
          </span>
        </label>
      </div>

      <div className="sticky bottom-20 z-10 flex flex-wrap items-center gap-2 rounded-2xl border bg-card/95 p-3 backdrop-blur lg:bottom-4">
        <Button type="submit" size="lg" disabled={pending}>
          {pending ? <Spinner /> : null}
          {pending ? tc("common.saving") : tc("common.save")}
        </Button>
        {q.id ? (
          <Button type="button" variant="ghost" className="ms-auto text-danger" disabled={pending} onClick={remove}>
            <Trash2 aria-hidden />
            {t("delete")}
          </Button>
        ) : null}
      </div>
    </form>
  );
}
