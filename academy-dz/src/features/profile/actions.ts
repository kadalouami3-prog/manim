"use server";

import { getViewer } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { profileSchema, studiesSchema } from "./schema";

export type ProfileState = { ok: boolean; error?: string; fieldErrors?: Record<string, string>; locale?: string } | null;

function collect(issues: { path: PropertyKey[]; message: string }[], into: Record<string, string>) {
  for (const issue of issues) into[String(issue.path[0])] ??= issue.message;
}

/**
 * Updates the signed-in user's own profile. Column-level grants and RLS in the
 * database restrict what can change (status and roles are not writable here).
 */
export async function updateProfileAction(_prev: ProfileState, formData: FormData): Promise<ProfileState> {
  const viewer = await getViewer();
  if (!viewer || viewer.status !== "active") return { ok: false, error: "forbidden" };

  const fieldErrors: Record<string, string> = {};
  const profile = profileSchema.safeParse({
    fullName: formData.get("fullName") ?? "",
    phone: formData.get("phone") ?? "",
    wilayaCode: formData.get("wilayaCode") ?? "",
    preferredLocale: formData.get("preferredLocale") ?? "ar",
  });
  if (!profile.success) collect(profile.error.issues, fieldErrors);

  const isStudent = viewer.roles.includes("student");
  const studies = isStudent
    ? studiesSchema.safeParse({
        levelId: formData.get("levelId") ?? "",
        streamId: formData.get("streamId") ?? "",
        schoolName: formData.get("schoolName") ?? "",
        leaderboardVisibility: formData.get("leaderboardVisibility") ?? "anonymous",
      })
    : null;
  if (studies && !studies.success) collect(studies.error.issues, fieldErrors);
  if (!profile.success || (studies && !studies.success)) return { ok: false, error: "invalid_input", fieldErrors };

  const supabase = await createClient();
  const { error } = await supabase
    .from("profiles")
    .update({
      full_name: profile.data.fullName,
      phone: profile.data.phone,
      wilaya_code: profile.data.wilayaCode,
      preferred_locale: profile.data.preferredLocale,
    })
    .eq("id", viewer.id);
  if (error) return { ok: false, error: "failed" };

  if (studies?.success) {
    const { data: links } = studies.data.levelId
      ? await supabase.from("level_streams").select("stream_id").eq("level_id", studies.data.levelId)
      : { data: [] as { stream_id: string }[] };
    const allowed = (links ?? []).map((l) => l.stream_id);
    if (allowed.length > 0 && !studies.data.streamId) {
      return { ok: false, error: "invalid_input", fieldErrors: { streamId: "required" } };
    }
    if (studies.data.streamId && !allowed.includes(studies.data.streamId)) {
      return { ok: false, error: "invalid_input", fieldErrors: { streamId: "stream" } };
    }
    const { error: studiesError } = await supabase
      .from("student_profiles")
      .update({
        level_id: studies.data.levelId,
        stream_id: studies.data.streamId,
        school_name: studies.data.schoolName,
        leaderboard_visibility: studies.data.leaderboardVisibility,
      })
      .eq("user_id", viewer.id);
    if (studiesError) return { ok: false, error: "failed" };
  }
  return { ok: true, locale: profile.data.preferredLocale };
}
