import type { Metadata } from "next";
import { Inbox } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { ApplicationReview } from "@/components/dashboard/application-review";
import { PageHeader } from "@/components/dashboard/page-header";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { getViewer, hasPermission, requireArea } from "@/lib/auth/session";
import { getCurriculum } from "@/lib/data/public";
import { createClient } from "@/lib/supabase/server";
import { formatDate, localized } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("dashboard.applications");
  return { title: t("title") };
}

export default async function ApplicationsPage() {
  await requireArea("admin");
  const viewer = await getViewer();
  const t = await getTranslations();
  const locale = await getLocale();
  const supabase = await createClient();

  const { data: applications } = await supabase
    .from("teacher_applications")
    .select("id, user_id, subject_ids, qualifications, motivation, years_experience, created_at")
    .eq("status", "pending")
    .order("created_at", { ascending: true })
    .limit(50);
  const list = applications ?? [];
  const ids = list.map((a) => a.user_id);
  const [{ data: people }, curriculum] = await Promise.all([
    ids.length ? supabase.from("profiles").select("id, full_name, email").in("id", ids) : Promise.resolve({ data: [] }),
    getCurriculum(),
  ]);
  const byId = new Map((people ?? []).map((p) => [p.id, p]));
  const canReview = viewer ? hasPermission(viewer, "teachers.approve") : false;

  return (
    <>
      <PageHeader title={t("dashboard.applications.title")} subtitle={t("dashboard.applications.subtitle")} />
      {list.length === 0 ? (
        <EmptyState className="bg-card" icon={Inbox} title={t("dashboard.applications.empty")}>
          {t("dashboard.applications.emptyText")}
        </EmptyState>
      ) : (
        <ul className="flex flex-col gap-4">
          {list.map((app) => {
            const person = byId.get(app.user_id);
            const subjects = (curriculum?.subjects ?? []).filter((s) => (app.subject_ids as string[]).includes(s.id));
            const hasDetails = Boolean(app.qualifications || app.motivation || subjects.length || app.years_experience !== null);
            return (
              <li key={app.id}>
                <Card>
                  <CardContent className="grid gap-5 md:grid-cols-[1.4fr_1fr]">
                    <div className="min-w-0">
                      <p className="text-lg font-semibold">{person?.full_name || "—"}</p>
                      <p className="text-sm text-muted-foreground" dir="ltr">
                        {person?.email}
                      </p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {t("dashboard.applications.submitted", { date: formatDate(locale, app.created_at) })}
                      </p>
                      <div className="mt-3 flex flex-wrap gap-1.5">
                        {subjects.map((s) => (
                          <Badge key={s.id}>{localized(s, "name", locale)}</Badge>
                        ))}
                        {app.years_experience !== null ? (
                          <Badge variant="outline">{t("dashboard.applications.years", { years: app.years_experience })}</Badge>
                        ) : null}
                      </div>
                      {app.qualifications ? (
                        <div className="mt-3">
                          <p className="text-sm font-semibold">{t("dashboard.pending.qualifications")}</p>
                          <p className="mt-1 text-sm whitespace-pre-line text-muted-foreground">{app.qualifications}</p>
                        </div>
                      ) : null}
                      {app.motivation ? (
                        <div className="mt-3">
                          <p className="text-sm font-semibold">{t("dashboard.pending.motivation")}</p>
                          <p className="mt-1 text-sm whitespace-pre-line text-muted-foreground">{app.motivation}</p>
                        </div>
                      ) : null}
                      {!hasDetails ? <p className="mt-3 text-sm text-muted-foreground">{t("dashboard.applications.noDetails")}</p> : null}
                    </div>
                    {canReview ? <ApplicationReview applicationId={app.id} /> : null}
                  </CardContent>
                </Card>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
