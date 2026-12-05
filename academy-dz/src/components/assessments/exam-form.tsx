"use client";

import { useState, useTransition } from "react";
import { BarChart3, ExternalLink, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input, NativeSelect, Textarea } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { deleteExamAction, saveExamAction } from "@/features/assessments/actions";
import { EXAM_KINDS, REVIEW_MODES } from "@/features/assessments/schemas";
import { Link, useRouter } from "@/i18n/navigation";

export interface ExamInitial {
  id: string | null;
  courseId: string;
  title: string;
  description: string;
  kind: (typeof EXAM_KINDS)[number];
  chapterId: string | null;
  durationMinutes: string;
  opensAt: string;
  closesAt: string;
  maxAttempts: string;
  shuffleQuestions: boolean;
  shuffleChoices: boolean;
  reviewMode: (typeof REVIEW_MODES)[number];
  passingScore: string;
  published: boolean;
}

export function ExamForm({ initial, chapters, questionCount }: { initial: ExamInitial; chapters: { id: string; title: string }[]; questionCount: number }) {
  const t = useTranslations("exams.form");
  const ta = useTranslations("assess");
  const tc = useTranslations();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [e, setE] = useState(initial);
  const [invalid, setInvalid] = useState<string | undefined>();
  const set = <K extends keyof ExamInitial>(key: K, value: ExamInitial[K]) => setE((prev) => ({ ...prev, [key]: value }));
  const base = `/dashboard/teacher/courses/${initial.courseId}`;

  function save() {
    setInvalid(undefined);
    if (e.published && e.id && questionCount === 0) {
      toast.error(t("publishEmpty"));
      return;
    }
    startTransition(async () => {
      const result = await saveExamAction({ ...e, chapterId: e.chapterId ?? "" });
      if (result.ok) {
        toast.success(t("saved"));
        if (!e.id) router.replace(`${base}/exams/${result.id}`);
        else router.refresh();
      } else {
        setInvalid(result.field);
        toast.error(result.field === "closesAt" ? t("closesInvalid") : t("error"));
      }
    });
  }

  function remove() {
    if (!e.id || !window.confirm(t("deleteConfirm"))) return;
    startTransition(async () => {
      const result = await deleteExamAction(initial.courseId, e.id!);
      if (result.ok) {
        toast.success(t("deleted"));
        router.replace(base);
      } else toast.error(t("error"));
    });
  }

  const check = (key: "shuffleQuestions" | "shuffleChoices" | "published", label: string, hint?: string) => (
    <label className="flex items-start gap-2">
      <input type="checkbox" checked={e[key]} onChange={(ev) => set(key, ev.target.checked)} className="mt-1 size-5 accent-[var(--primary)]" />
      <span>
        <span className="block font-medium">{label}</span>
        {hint ? <span className="text-sm text-muted-foreground">{hint}</span> : null}
      </span>
    </label>
  );
  const err = (field: string, message = tc("validation.required")) => (invalid === field ? message : null);

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(ev) => {
        ev.preventDefault();
        save();
      }}
    >
      <Field id="title" label={t("title")} error={err("title")}>
        {(p) => <Input {...p} value={e.title} onChange={(ev) => set("title", ev.target.value)} required minLength={2} maxLength={200} />}
      </Field>
      <Field id="description" label={t("description")} hint={t("descriptionHint")} optionalLabel={tc("common.optional")}>
        {(p) => <Textarea {...p} value={e.description} onChange={(ev) => set("description", ev.target.value)} maxLength={10000} dir="auto" className="min-h-20" />}
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="kind" label={t("kind")}>
          {(p) => (
            <NativeSelect {...p} value={e.kind} onChange={(ev) => set("kind", ev.target.value as ExamInitial["kind"])}>
              {EXAM_KINDS.map((k) => (
                <option key={k} value={k}>
                  {ta(`kinds.${k}`)}
                </option>
              ))}
            </NativeSelect>
          )}
        </Field>
        <Field id="chapterId" label={t("chapter")}>
          {(p) => (
            <NativeSelect {...p} value={e.chapterId ?? ""} onChange={(ev) => set("chapterId", ev.target.value || null)}>
              <option value="">{t("noChapter")}</option>
              {chapters.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
            </NativeSelect>
          )}
        </Field>
        <Field id="durationMinutes" label={t("duration")} hint={t("durationHint")} error={err("durationMinutes", t("rangeError"))}>
          {(p) => <Input {...p} value={e.durationMinutes} onChange={(ev) => set("durationMinutes", ev.target.value)} inputMode="numeric" dir="ltr" />}
        </Field>
        <Field id="maxAttempts" label={t("maxAttempts")} hint={t("maxAttemptsHint")} error={err("maxAttempts", t("rangeError"))}>
          {(p) => <Input {...p} value={e.maxAttempts} onChange={(ev) => set("maxAttempts", ev.target.value)} inputMode="numeric" dir="ltr" />}
        </Field>
        <Field id="opensAt" label={t("opensAt")} hint={t("timezoneHint")} optionalLabel={tc("common.optional")} error={err("opensAt")}>
          {(p) => <Input {...p} type="datetime-local" value={e.opensAt} onChange={(ev) => set("opensAt", ev.target.value)} dir="ltr" />}
        </Field>
        <Field id="closesAt" label={t("closesAt")} optionalLabel={tc("common.optional")} error={err("closesAt", t("closesInvalid"))}>
          {(p) => <Input {...p} type="datetime-local" value={e.closesAt} onChange={(ev) => set("closesAt", ev.target.value)} dir="ltr" />}
        </Field>
        <Field id="reviewMode" label={t("reviewMode")} hint={t(`reviewHints.${e.reviewMode}`)}>
          {(p) => (
            <NativeSelect {...p} value={e.reviewMode} onChange={(ev) => set("reviewMode", ev.target.value as ExamInitial["reviewMode"])}>
              {REVIEW_MODES.map((m) => (
                <option key={m} value={m}>
                  {t(`reviewModes.${m}`)}
                </option>
              ))}
            </NativeSelect>
          )}
        </Field>
        <Field id="passingScore" label={t("passingScore")} hint={t("passingHint")} error={err("passingScore", t("rangeError"))}>
          {(p) => <Input {...p} value={e.passingScore} onChange={(ev) => set("passingScore", ev.target.value)} inputMode="numeric" dir="ltr" placeholder="50" />}
        </Field>
      </div>
      <div className="flex flex-col gap-3 rounded-2xl border p-4">
        {check("shuffleQuestions", t("shuffleQuestions"))}
        {check("shuffleChoices", t("shuffleChoices"))}
        {check("published", t("published"), t("publishedHint"))}
      </div>

      <div className="sticky bottom-20 z-10 flex flex-wrap items-center gap-2 rounded-2xl border bg-card/95 p-3 backdrop-blur lg:bottom-4">
        <Button type="submit" size="lg" disabled={pending}>
          {pending ? <Spinner /> : null}
          {pending ? tc("common.saving") : tc("common.save")}
        </Button>
        {e.id ? (
          <>
            <Button asChild variant="ghost">
              <Link href={`${base}/exams/${e.id}/results`}>
                <BarChart3 aria-hidden />
                {t("results")}
              </Link>
            </Button>
            <Button asChild variant="ghost">
              <Link href={`/courses/${initial.courseId}/exams/${e.id}`}>
                <ExternalLink aria-hidden />
                {t("open")}
              </Link>
            </Button>
            <Button type="button" variant="ghost" className="ms-auto text-danger" disabled={pending} onClick={remove}>
              <Trash2 aria-hidden />
              {t("delete")}
            </Button>
          </>
        ) : null}
      </div>
    </form>
  );
}
