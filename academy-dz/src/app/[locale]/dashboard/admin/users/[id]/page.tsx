import type { Metadata } from "next";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/dashboard/page-header";
import { RoleControls, StatusControls } from "@/components/dashboard/user-admin-controls";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Link } from "@/i18n/navigation";
import { localeDirection } from "@/i18n/routing";
import { requireArea } from "@/lib/auth/session";
import { getWilayas } from "@/lib/data/public";
import { createClient } from "@/lib/supabase/server";
import { formatDate, localized } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("admin.users");
  return { title: t("title") };
}

export default async function UserDetailPage({ params }: PageProps<"/[locale]/dashboard/admin/users/[id]">) {
  const viewer = await requireArea("admin");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const t = await getTranslations();
  const locale = await getLocale();
  const supabase = await createClient();

  const [{ data: profile }, { data: roles }, { data: student }, wilayas] = await Promise.all([
    supabase.from("profiles").select("id, full_name, email, phone, wilaya_code, status, status_reason, status_changed_at, created_at").eq("id", id).maybeSingle(),
    supabase.from("user_roles").select("role").eq("user_id", id),
    supabase.from("student_profiles").select("school_name, level:levels(name_ar, name_fr, name_en), stream:streams(name_ar, name_fr, name_en)").eq("user_id", id).maybeSingle(),
    getWilayas(),
  ]);
  if (!profile) notFound();

  const roleList = (roles ?? []).map((r) => r.role as string);
  const level = student?.level as unknown as Record<string, string> | null;
  const stream = student?.stream as unknown as Record<string, string> | null;
  const wilaya = wilayas.find((w) => w.code === profile.wilaya_code);
  const isSelf = viewer.id === profile.id;
  const Back = localeDirection(locale) === "rtl" ? ArrowRight : ArrowLeft;

  const info: [string, string | null][] = [
    [t("profile.email"), profile.email],
    [t("profile.phone"), profile.phone],
    [t("profile.wilaya"), wilaya ? (locale === "ar" ? wilaya.name_ar : wilaya.name_fr) : null],
    [t("admin.user.level"), level ? [localized(level, "name", locale), stream ? localized(stream, "name", locale) : null].filter(Boolean).join(" — ") : null],
    [t("profile.school"), student?.school_name ?? null],
    [t("admin.user.joined"), formatDate(locale, profile.created_at)],
  ];

  return (
    <>
      <Button asChild variant="ghost" size="sm" className="mb-3 -ms-2">
        <Link href="/dashboard/admin/users">
          <Back aria-hidden />
          {t("admin.user.back")}
        </Link>
      </Button>
      <PageHeader
        title={profile.full_name || profile.email || "—"}
        actions={
          profile.status === "suspended" ? <Badge variant="danger">{t("admin.users.suspended")}</Badge> : <Badge variant="success">{t("admin.users.active")}</Badge>
        }
      />
      {isSelf ? <Alert className="mb-4">{t("admin.user.self")}</Alert> : null}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>{t("admin.user.info")}</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid gap-3 text-sm">
              {info.map(([label, value]) => (
                <div key={label} className="flex flex-wrap justify-between gap-2 border-b pb-2 last:border-0">
                  <dt className="text-muted-foreground">{label}</dt>
                  <dd className="font-medium" dir={label === t("profile.email") || label === t("profile.phone") ? "ltr" : undefined}>
                    {value || "—"}
                  </dd>
                </div>
              ))}
            </dl>
          </CardContent>
        </Card>
        <div className="flex flex-col gap-4">
          <Card>
            <CardHeader>
              <CardTitle>{t("admin.user.roles")}</CardTitle>
              <CardDescription>{t("admin.user.rolesHint")}</CardDescription>
            </CardHeader>
            <CardContent className="pt-2">
              <RoleControls userId={profile.id} roles={roleList} />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>{t("admin.user.status")}</CardTitle>
              {profile.status === "suspended" && profile.status_changed_at ? (
                <CardDescription>
                  {t("admin.user.suspendedSince", { date: formatDate(locale, profile.status_changed_at) })}
                  {profile.status_reason ? ` — ${profile.status_reason}` : ""}
                </CardDescription>
              ) : null}
            </CardHeader>
            <CardContent>
              {isSelf ? (
                <p className="text-sm text-muted-foreground">{t("admin.user.selfStatus")}</p>
              ) : (
                <StatusControls userId={profile.id} status={profile.status} />
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </>
  );
}
