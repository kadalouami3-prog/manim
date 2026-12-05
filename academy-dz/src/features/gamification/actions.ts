"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { getStaff } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { challengeSchema, type ChallengeInput } from "./schemas";

export type ChallengeResult = { ok: true } | { ok: false; error: "denied" | "invalid" | "error"; field?: string; message?: string };

const uuid = z.uuid();

/** Weekly challenges are managed by administrators (RLS: settings.manage or courses.manage_all). */
export async function createChallengeAction(input: ChallengeInput): Promise<ChallengeResult> {
  if (!(await getStaff("settings.manage"))) return { ok: false, error: "denied" };
  const parsed = challengeSchema.safeParse(input);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return { ok: false, error: "invalid", field: String(issue?.path[0] ?? ""), message: issue?.message };
  }
  const c = parsed.data;
  const supabase = await createClient();
  const { error } = await supabase.from("challenges").insert({
    title: c.title,
    description: c.description || null,
    level_id: c.levelId || null,
    metric: c.metric,
    target: c.target,
    reward_points: c.rewardPoints,
    starts_at: c.startsAt!,
    ends_at: c.endsAt!,
  });
  if (error) return { ok: false, error: error.code === "42501" ? "denied" : "error" };
  refresh();
  return { ok: true };
}

export async function setChallengeActiveAction(id: string, active: boolean): Promise<ChallengeResult> {
  if (!(await getStaff("settings.manage"))) return { ok: false, error: "denied" };
  if (!uuid.safeParse(id).success) return { ok: false, error: "invalid" };
  const supabase = await createClient();
  const { error } = await supabase.from("challenges").update({ is_active: active }).eq("id", id);
  if (error) return { ok: false, error: "error" };
  refresh();
  return { ok: true };
}

export async function deleteChallengeAction(id: string): Promise<ChallengeResult> {
  if (!(await getStaff("settings.manage"))) return { ok: false, error: "denied" };
  if (!uuid.safeParse(id).success) return { ok: false, error: "invalid" };
  const supabase = await createClient();
  const { error } = await supabase.from("challenges").delete().eq("id", id);
  if (error) return { ok: false, error: "error" };
  refresh();
  return { ok: true };
}
