import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { isSupabaseConfigured } from "@/lib/env";
import { createPublicClient } from "@/lib/supabase/public";

export interface LevelRow {
  id: string;
  code: string;
  cycle: "middle" | "secondary";
  name_ar: string;
  name_fr: string | null;
  name_en: string | null;
  exam_track: "none" | "bem" | "bac";
  sort_order: number;
}
export interface StreamRow {
  id: string;
  code: string;
  name_ar: string;
  name_fr: string | null;
  name_en: string | null;
  sort_order: number;
}
export interface SubjectRow {
  id: string;
  code: string;
  name_ar: string;
  name_fr: string | null;
  name_en: string | null;
  color: string;
}
export interface Curriculum {
  levels: LevelRow[];
  streams: StreamRow[];
  subjects: SubjectRow[];
  levelStreams: { level_id: string; stream_id: string }[];
  levelSubjects: { level_id: string; stream_id: string | null; subject_id: string }[];
}

async function loadCurriculum(): Promise<Curriculum> {
  "use cache";
  cacheLife("hours");
  cacheTag("curriculum");
  const sb = createPublicClient();
  const [levels, streams, subjects, levelStreams, levelSubjects] = await Promise.all([
    sb.from("levels").select("id, code, cycle, name_ar, name_fr, name_en, exam_track, sort_order").eq("is_active", true).order("sort_order"),
    sb.from("streams").select("id, code, name_ar, name_fr, name_en, sort_order").eq("is_active", true).order("sort_order"),
    sb.from("subjects").select("id, code, name_ar, name_fr, name_en, color").eq("is_active", true).order("sort_order"),
    sb.from("level_streams").select("level_id, stream_id"),
    sb.from("level_subjects").select("level_id, stream_id, subject_id"),
  ]);
  const failed = [levels, streams, subjects, levelStreams, levelSubjects].find((r) => r.error);
  // Throwing keeps failures out of the cache; the caller shows an honest error state.
  if (failed?.error) throw new Error(`curriculum: ${failed.error.message}`);
  return {
    levels: levels.data ?? [],
    streams: streams.data ?? [],
    subjects: subjects.data ?? [],
    levelStreams: levelStreams.data ?? [],
    levelSubjects: levelSubjects.data ?? [],
  };
}

/** The curriculum structure (levels, streams, subjects) or null if the database is unreachable. */
export async function getCurriculum(): Promise<Curriculum | null> {
  if (!isSupabaseConfigured()) return null;
  try {
    return await loadCurriculum();
  } catch (error) {
    console.error(error);
    return null;
  }
}

export interface PlanRow {
  id: string;
  code: string;
  name_ar: string;
  name_fr: string | null;
  name_en: string | null;
  description_ar: string | null;
  description_fr: string | null;
  description_en: string | null;
  billing_interval: string;
  duration_days: number;
  price_dzd: number;
  cycle: "middle" | "secondary" | null;
  level_id: string | null;
}

async function loadPlans(): Promise<PlanRow[]> {
  "use cache";
  cacheLife("hours");
  cacheTag("plans");
  const { data, error } = await createPublicClient()
    .from("subscription_plans")
    .select("id, code, name_ar, name_fr, name_en, description_ar, description_fr, description_en, billing_interval, duration_days, price_dzd, cycle, level_id")
    .eq("is_active", true)
    .order("sort_order")
    .order("price_dzd");
  if (error) throw new Error(`plans: ${error.message}`);
  return data ?? [];
}

/** Active subscription plans as configured by the administration (null when unavailable). */
export async function getPlans(): Promise<PlanRow[] | null> {
  if (!isSupabaseConfigured()) return null;
  try {
    return await loadPlans();
  } catch (error) {
    console.error(error);
    return null;
  }
}

async function loadPublicSettings(): Promise<Record<string, unknown>> {
  "use cache";
  cacheLife("minutes");
  cacheTag("settings");
  const { data, error } = await createPublicClient().from("platform_settings").select("key, value").eq("is_public", true);
  if (error) throw new Error(`settings: ${error.message}`);
  return Object.fromEntries((data ?? []).map((row) => [row.key, row.value]));
}

/** A text setting, or null when it is unset (JSON null or an empty text). */
function textSetting(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value : null;
}

/** Public platform settings (registration open, support email…). Defaults apply if unavailable. */
export async function getPublicSettings() {
  let raw: Record<string, unknown> = {};
  if (isSupabaseConfigured()) {
    try {
      raw = await loadPublicSettings();
    } catch (error) {
      console.error(error);
    }
  }
  return {
    registrationOpen: raw["registration.open"] !== false,
    teacherApplicationsOpen: raw["teachers.applications_open"] !== false,
    requireReview: raw["content.require_review"] !== false,
    supportEmail: textSetting(raw["support.contact_email"]),
    bankTransferInstructions: textSetting(raw["payments.bank_transfer_instructions"]),
  };
}

export interface WilayaRow {
  code: number;
  name_ar: string;
  name_fr: string;
}

async function loadWilayas(): Promise<WilayaRow[]> {
  "use cache";
  cacheLife("max");
  cacheTag("wilayas");
  const { data, error } = await createPublicClient().from("wilayas").select("code, name_ar, name_fr").order("code");
  if (error) throw new Error(`wilayas: ${error.message}`);
  return data ?? [];
}

export async function getWilayas(): Promise<WilayaRow[]> {
  if (!isSupabaseConfigured()) return [];
  try {
    return await loadWilayas();
  } catch (error) {
    console.error(error);
    return [];
  }
}
