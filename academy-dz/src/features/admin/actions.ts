"use server";

import { updateTag } from "next/cache";
import { z } from "zod";
import { getStaff as staff } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

export type AdminResult = { ok: true } | { ok: false; error: string };

const ROLES = ["super_admin", "content_manager", "teacher", "student"] as const;

function roleError(message: string): string {
  if (/your own super admin/i.test(message)) return "selfRole";
  if (/last super admin/i.test(message)) return "lastAdmin";
  if (/own account/i.test(message)) return "selfStatus";
  return "error";
}

const roleSchema = z.object({ userId: z.uuid(), role: z.enum(ROLES), grant: z.boolean() });

/** Grant or revoke a role (database function re-checks users.manage and the super-admin guards). */
export async function setRoleAction(input: z.input<typeof roleSchema>): Promise<AdminResult> {
  if (!(await staff("users.manage"))) return { ok: false, error: "error" };
  const parsed = roleSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "error" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_set_role", {
    _user_id: parsed.data.userId,
    _role: parsed.data.role,
    _grant: parsed.data.grant,
  });
  return error ? { ok: false, error: roleError(error.message) } : { ok: true };
}

const statusSchema = z.object({
  userId: z.uuid(),
  status: z.enum(["active", "suspended"]),
  reason: z.string().trim().max(500).optional(),
});

/** Suspend or reactivate an account. Suspension removes every role privilege immediately (RLS). */
export async function setStatusAction(input: z.input<typeof statusSchema>): Promise<AdminResult> {
  if (!(await staff("users.manage"))) return { ok: false, error: "error" };
  const parsed = statusSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "error" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_set_user_status", {
    _user_id: parsed.data.userId,
    _status: parsed.data.status,
    _reason: parsed.data.reason || null,
  });
  return error ? { ok: false, error: roleError(error.message) } : { ok: true };
}

const settingsSchema = z.object({
  registrationOpen: z.boolean(),
  teacherApplicationsOpen: z.boolean(),
  requireReview: z.boolean(),
  supportEmail: z.union([z.literal(""), z.email()]),
  bankInstructions: z.string().trim().max(2000),
});

export type SettingsState = { ok: boolean; error?: string; field?: string } | null;

/** Saves platform settings (RLS: settings.manage) and refreshes every cached page that uses them. */
export async function saveSettingsAction(_prev: SettingsState, formData: FormData): Promise<SettingsState> {
  if (!(await staff("settings.manage"))) return { ok: false, error: "error" };
  const parsed = settingsSchema.safeParse({
    registrationOpen: formData.get("registrationOpen") === "on",
    teacherApplicationsOpen: formData.get("teacherApplicationsOpen") === "on",
    requireReview: formData.get("requireReview") === "on",
    supportEmail: String(formData.get("supportEmail") ?? "").trim(),
    bankInstructions: String(formData.get("bankInstructions") ?? ""),
  });
  if (!parsed.success) return { ok: false, error: "invalid", field: String(parsed.error.issues[0]?.path[0] ?? "") };

  const values: Record<string, unknown> = {
    "registration.open": parsed.data.registrationOpen,
    "teachers.applications_open": parsed.data.teacherApplicationsOpen,
    "content.require_review": parsed.data.requireReview,
    // An empty text means "not set". The column is NOT NULL, and the API turns a
    // JSON null into SQL NULL, so clearing a field used to fail with an error.
    "support.contact_email": parsed.data.supportEmail,
    "payments.bank_transfer_instructions": parsed.data.bankInstructions.trim() ? parsed.data.bankInstructions : "",
  };
  const supabase = await createClient();
  for (const [key, value] of Object.entries(values)) {
    const { data, error } = await supabase.from("platform_settings").update({ value }).eq("key", key).select("key");
    if (error || !data?.length) return { ok: false, error: "error" };
  }
  updateTag("settings");
  return { ok: true };
}
