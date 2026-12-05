import type { Metadata } from "next";
import { ClipboardList } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { ApplicationForm, StartApplicationButton } from "@/components/dashboard/application-form";
import { PageHeader } from "@/components/dashboard/page-header";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Link } from "@/i18n/navigation";
import { requireViewer } from "@/lib/auth/session";
import { getCurriculum, getPublicSettings } from "@/lib/data/public";
import { createClient } from "@/lib/supabase/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("dashboard.nav");
  return { title: t("application") };
}

export default async function ApplicationPage() {
  const viewer = await requireViewer("/dashboard/application");
  const t = await getTranslations("dashboard.pending");
  const supabase = await createClient();
  const [{ data: application }, curriculum, settings] = await Promise.all([
    supabase
      .from("teacher_applications")
      .select("id, status, subject_ids, years_experience, qualifications, motivation, review_note, created_at")
      .eq("user_id", viewer.id)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    getCurriculum(),
    getPublicSettings(),
  ]);

  if (viewer.roles.includes("teacher")) {
    return (
      <>
        <PageHeader title={t("alreadyTeacher")} />
        <Button asChild>
          <Link href="/dashboard/teacher">{t("goTeacher")}</Link>
        </Button>
      </>
    );
  }

  const canStart = settings.teacherApplicationsOpen && (!application || application.status === "rejected");

  return (
    <>
      <PageHeader
        title={application?.status === "pending" ? t("title") : t("apply")}
        subtitle={application?.status === "pending" ? t("text") : undefined}
        actions={
          application ? (
            <Badge variant={application.status === "rejected" ? "danger" : application.status === "approved" ? "success" : "warning"}>
              {t("status", { status: t(`statuses.${application.status}`) })}
            </Badge>
          ) : undefined
        }
      />

      {application?.status === "rejected" ? (
        <Alert variant="danger" className="mb-5">
          <p>{t("rejected")}</p>
          {application.review_note ? (
            <p className="mt-1">
              <span className="font-semibold">{t("noteLabel")} </span>
              {application.review_note}
            </p>
          ) : null}
        </Alert>
      ) : null}

      {application?.status === "pending" ? (
        <Card>
          <CardHeader>
            <CardTitle>{t("detailsTitle")}</CardTitle>
            <CardDescription>{t("detailsText")}</CardDescription>
          </CardHeader>
          <CardContent>
            <ApplicationForm
              subjects={curriculum?.subjects ?? []}
              initial={{
                subjectIds: (application.subject_ids as string[]) ?? [],
                yearsExperience: application.years_experience,
                qualifications: application.qualifications,
                motivation: application.motivation,
              }}
            />
          </CardContent>
        </Card>
      ) : !application ? (
        <EmptyState
          className="bg-card"
          icon={ClipboardList}
          title={t("noApplication")}
          action={canStart ? <StartApplicationButton label={t("apply")} /> : undefined}
        >
          {settings.teacherApplicationsOpen ? null : t("closed")}
        </EmptyState>
      ) : canStart ? (
        <StartApplicationButton label={t("apply")} />
      ) : null}
    </>
  );
}
