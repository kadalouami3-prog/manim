"use client";

import { useState, useTransition } from "react";
import { Plus, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input, NativeSelect, Textarea } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { createChallengeAction, deleteChallengeAction, setChallengeActiveAction } from "@/features/gamification/actions";
import { CHALLENGE_METRICS } from "@/features/gamification/schemas";
import { useRouter } from "@/i18n/navigation";

type Metric = (typeof CHALLENGE_METRICS)[number];

export function ChallengeForm({ levels, defaults }: { levels: { id: string; name: string }[]; defaults: { startsAt: string; endsAt: string } }) {
  const t = useTranslations("adminChallenges");
  const router = useRouter();
  const [pending, start] = useTransition();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [form, setForm] = useState({
    title: "",
    description: "",
    levelId: "",
    metric: "lessons_completed" as Metric,
    target: "5",
    rewardPoints: "50",
    startsAt: defaults.startsAt,
    endsAt: defaults.endsAt,
  });
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    start(async () => {
      const r = await createChallengeAction({
        ...form,
        target: Number(form.target),
        rewardPoints: Number(form.rewardPoints),
      });
      if (r.ok) {
        toast.success(t("created"));
        setErrors({});
        setForm((f) => ({ ...f, title: "", description: "" }));
        router.refresh();
      } else if (r.error === "invalid" && r.field) {
        setErrors({ [r.field]: t(`errors.${r.message === "order" ? "order" : "invalid"}`) });
      } else {
        toast.error(t("errors.save"));
      }
    });
  };

  return (
    <form onSubmit={submit} className="grid gap-4 rounded-2xl border bg-card p-4 sm:grid-cols-2" noValidate>
      <Field id="ch-title" label={t("fields.title")} error={errors.title} className="sm:col-span-2">
        {(p) => <Input {...p} value={form.title} onChange={set("title")} maxLength={200} required />}
      </Field>
      <Field id="ch-description" label={t("fields.description")} optionalLabel={t("optional")} className="sm:col-span-2">
        {(p) => <Textarea {...p} value={form.description} onChange={set("description")} maxLength={2000} rows={2} />}
      </Field>
      <Field id="ch-metric" label={t("fields.metric")}>
        {(p) => (
          <NativeSelect {...p} value={form.metric} onChange={set("metric")}>
            {CHALLENGE_METRICS.map((m) => (
              <option key={m} value={m}>
                {t(`metrics.${m}`)}
              </option>
            ))}
          </NativeSelect>
        )}
      </Field>
      <Field id="ch-level" label={t("fields.level")}>
        {(p) => (
          <NativeSelect {...p} value={form.levelId} onChange={set("levelId")}>
            <option value="">{t("allLevels")}</option>
            {levels.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </NativeSelect>
        )}
      </Field>
      <Field id="ch-target" label={t("fields.target")} error={errors.target}>
        {(p) => <Input {...p} type="number" min={1} max={10000} value={form.target} onChange={set("target")} dir="ltr" />}
      </Field>
      <Field id="ch-reward" label={t("fields.reward")} error={errors.rewardPoints}>
        {(p) => <Input {...p} type="number" min={0} max={10000} value={form.rewardPoints} onChange={set("rewardPoints")} dir="ltr" />}
      </Field>
      <Field id="ch-start" label={t("fields.startsAt")} error={errors.startsAt}>
        {(p) => <Input {...p} type="datetime-local" value={form.startsAt} onChange={set("startsAt")} dir="ltr" />}
      </Field>
      <Field id="ch-end" label={t("fields.endsAt")} error={errors.endsAt}>
        {(p) => <Input {...p} type="datetime-local" value={form.endsAt} onChange={set("endsAt")} dir="ltr" />}
      </Field>
      <div className="sm:col-span-2">
        <Button type="submit" disabled={pending}>
          {pending ? <Spinner /> : <Plus aria-hidden />}
          {t("create")}
        </Button>
      </div>
    </form>
  );
}

export function ChallengeRowActions({ id, active, title }: { id: string; active: boolean; title: string }) {
  const t = useTranslations("adminChallenges");
  const router = useRouter();
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<{ ok: boolean }>) =>
    start(async () => {
      const r = await fn();
      if (!r.ok) toast.error(t("errors.save"));
      router.refresh();
    });
  return (
    <div className="flex items-center gap-2">
      <label className="inline-flex items-center gap-2 text-sm">
        <input type="checkbox" checked={active} disabled={pending} onChange={(e) => run(() => setChallengeActiveAction(id, e.target.checked))} className="size-4 accent-primary" />
        {t("active")}
      </label>
      <Button
        variant="ghost"
        size="icon"
        disabled={pending}
        aria-label={t("delete", { title })}
        title={t("delete", { title })}
        onClick={() => {
          if (window.confirm(t("confirmDelete"))) run(() => deleteChallengeAction(id));
        }}
      >
        <Trash2 aria-hidden />
      </Button>
    </div>
  );
}
