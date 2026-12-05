"use server";

import { z } from "zod";
import { getViewer, hasPermission } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

export type ActionResult = { ok: true } | { ok: false; error: string; fieldErrors?: Record<string, string> };

const reviewSchema = z.object({
  applicationId: z.uuid(),
  approve: z.boolean(),
  note: z.string().trim().max(1000).optional(),
});

/** Approve or reject a teacher application. The database function re-checks the permission. */
export async function reviewApplicationAction(input: z.input<typeof reviewSchema>): Promise<ActionResult> {
  const viewer = await getViewer();
  if (!viewer || viewer.status !== "active" || !hasPermission(viewer, "teachers.approve")) {
    return { ok: false, error: "forbidden" };
  }
  const parsed = reviewSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid_input" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("review_teacher_application", {
    _application_id: parsed.data.applicationId,
    _approve: parsed.data.approve,
    _note: parsed.data.note || null,
  });
  if (error) return { ok: false, error: "failed" };
  return { ok: true };
}

const detailsSchema = z.object({
  subjectIds: z.array(z.uuid()).max(5),
  yearsExperience: z.coerce.number().int().min(0, "required").max(60, "tooLong").optional(),
  qualifications: z.string().trim().max(3000, "tooLong").optional(),
  motivation: z.string().trim().max(3000, "tooLong").optional(),
});

/** Saves the details of the signed-in user's pending application (RLS: own + pending only). */
export async function saveApplicationAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const viewer = await getViewer();
  if (!viewer || viewer.status !== "active") return { ok: false, error: "forbidden" };
  const years = formData.get("yearsExperience");
  const parsed = detailsSchema.safeParse({
    subjectIds: formData.getAll("subjectIds"),
    yearsExperience: years === "" || years === null ? undefined : years,
    qualifications: formData.get("qualifications") ?? undefined,
    motivation: formData.get("motivation") ?? undefined,
  });
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) fieldErrors[String(issue.path[0])] ??= issue.message;
    return { ok: false, error: "invalid_input", fieldErrors };
  }
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("teacher_applications")
    .update({
      subject_ids: parsed.data.subjectIds,
      years_experience: parsed.data.yearsExperience ?? null,
      qualifications: parsed.data.qualifications || null,
      motivation: parsed.data.motivation || null,
    })
    .eq("user_id", viewer.id)
    .eq("status", "pending")
    .select("id");
  if (error || !data?.length) return { ok: false, error: "failed" };
  return { ok: true };
}

/** Opens a new application (students, or after a rejection). RLS forbids it for teachers. */
export async function startApplicationAction(): Promise<ActionResult> {
  const viewer = await getViewer();
  if (!viewer || viewer.status !== "active") return { ok: false, error: "forbidden" };
  const supabase = await createClient();
  const { error } = await supabase.from("teacher_applications").insert({});
  if (error) return { ok: false, error: "failed" };
  return { ok: true };
}
