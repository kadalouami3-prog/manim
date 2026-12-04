import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/dashboard/page-header";
import { ProfileForm } from "@/components/dashboard/profile-form";
import { requireViewer } from "@/lib/auth/session";
import { getCurriculum, getWilayas } from "@/lib/data/public";
import { createClient } from "@/lib/supabase/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("profile");
  return { title: t("title") };
}

export default async function ProfilePage() {
  const viewer = await requireViewer("/dashboard/profile");
  const t = await getTranslations("profile");
  const supabase = await createClient();
  const isStudent = viewer.roles.includes("student");

  const [{ data: profile }, studentRes, wilayas, curriculum] = await Promise.all([
    supabase.from("profiles").select("full_name, phone, wilaya_code, preferred_locale").eq("id", viewer.id).single(),
    isStudent
      ? supabase.from("student_profiles").select("level_id, stream_id, school_name, leaderboard_visibility").eq("user_id", viewer.id).maybeSingle()
      : Promise.resolve({ data: null }),
    getWilayas(),
    getCurriculum(),
  ]);
  const student = studentRes.data;

  return (
    <>
      <PageHeader title={t("title")} subtitle={t("subtitle")} />
      <ProfileForm
        wilayas={wilayas}
        curriculum={curriculum ? { levels: curriculum.levels, streams: curriculum.streams, levelStreams: curriculum.levelStreams } : null}
        initial={{
          email: viewer.email,
          fullName: profile?.full_name ?? viewer.fullName,
          phone: profile?.phone ?? null,
          wilayaCode: profile?.wilaya_code ?? null,
          preferredLocale: profile?.preferred_locale ?? "ar",
          student: isStudent
            ? {
                levelId: student?.level_id ?? null,
                streamId: student?.stream_id ?? null,
                schoolName: student?.school_name ?? null,
                leaderboardVisibility: student?.leaderboard_visibility ?? "anonymous",
              }
            : null,
        }}
      />
    </>
  );
}
