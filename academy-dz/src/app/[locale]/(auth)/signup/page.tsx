import { Suspense } from "react";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { AuthHeading, FormSkeleton } from "@/components/auth/auth-heading";
import { SignupForm } from "@/components/auth/signup-form";
import { getCurriculum, getPublicSettings } from "@/lib/data/public";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("auth.signup");
  return { title: t("title") };
}

export default async function SignupPage() {
  const t = await getTranslations("auth.signup");
  const [curriculum, settings] = await Promise.all([getCurriculum(), getPublicSettings()]);
  return (
    <>
      <AuthHeading title={t("title")} subtitle={t("subtitle")} />
      <Suspense fallback={<FormSkeleton fields={4} />}>
        <SignupForm
          curriculum={
            curriculum
              ? { levels: curriculum.levels, streams: curriculum.streams, levelStreams: curriculum.levelStreams }
              : null
          }
          registrationOpen={settings.registrationOpen}
          teacherApplicationsOpen={settings.teacherApplicationsOpen}
        />
      </Suspense>
    </>
  );
}
