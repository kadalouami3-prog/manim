import type { Metadata } from "next";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/dashboard/page-header";
import { GrantSubscriptionForm, RevokeSubscriptionButton } from "@/components/billing/grant-subscription";
import { RoleControls, StatusControls } from "@/components/dashboard/user-admin-controls";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Link } from "@/i18n/navigation";
import { localeDirection } from "@/i18n/routing";
import { hasPermission, requireArea } from "@/lib/auth/session";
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

  const [{ data: profile }, { data: roles }, { data: student }, wilayas, { data: subs }, { data: plans }] = await Promise.all([
    supabase.from("profiles").select("id, full_name, email, phone, wilaya_code, status, status_reason, status_changed_at, created_at").eq("id", id).maybeSingle(),
    supabase.from("user_roles").select("role").eq("user_id", id),
    supabase.from("student_profiles").select("school_name, level:levels(name_ar, name_fr, name_en), stream:streams(name_ar, name_fr, name_en)").eq("user_id", id).maybeSingle(),
    getWilayas(),
    supabase
      .from("subscriptions")
      .select("id, status, starts_at, ends_at, granted_by, payment_id, subscription_plans(name_ar, name_fr, name_en)")
      .eq("user_id", id)
      .order("ends_at", { ascending: false })
      .limit(20),
    supabase.from("subscription_plans").select("id, name_ar, name_fr, name_en, duration_days, is_active").order("sort_order"),
  ]);
  if (!profile) notFound();

  const roleList = (roles ?? []).map((r) => r.role as string);
  const level = student?.level as unknown as Record<string, string> | null;
  const stream = student?.stream as unknown as Record<string, string> | null;
  const wilaya = wilayas.find((w) => w.code === profile.wilaya_code);
  const isSelf = viewer.id === profile.id;
  const canBill = hasPermission(viewer, "billing.manage");
  const nowMs = currentTime();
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
      {roleList.includes("student") ? (
        <Card className="mt-4">
          <CardHeader>
            <CardTitle>{t("adminSubscriptions.title")}</CardTitle>
            <CardDescription>{t("adminSubscriptions.hint")}</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            {(subs ?? []).length === 0 ? <p className="text-sm text-muted-foreground">{t("adminSubscriptions.none")}</p> : null}
            <ul className="flex flex-col divide-y text-sm">
              {(subs ?? []).map((s) => {
                const plan = s.subscription_plans as unknown as Record<string, string> | null;
                const name = plan ? localized(plan, "name", locale) : "—";
                const live = s.status === "active" && new Date(s.ends_at).getTime() > nowMs;
                return (
                  <li key={s.id} className="flex flex-wrap items-center gap-2 py-2">
                    <span className="font-medium">{name}</span>
                    <span className="text-muted-foreground">
                      {formatDate(locale, s.starts_at)} → {formatDate(locale, s.ends_at)}
                    </span>
                    <Badge variant={live ? "success" : "outline"}>{t(`adminSubscriptions.states.${live ? "active" : s.status === "cancelled" ? "cancelled" : "expired"}`)}</Badge>
                    <span className="text-xs text-muted-foreground">{s.payment_id ? t("adminSubscriptions.paid") : s.granted_by ? t("adminSubscriptions.manual") : ""}</span>
                    {live && canBill ? (
                      <span className="ms-auto">
                        <RevokeSubscriptionButton id={s.id} name={name} />
                      </span>
                    ) : null}
                  </li>
                );
              })}
            </ul>
            {canBill && profile.status === "active" ? (
              <GrantSubscriptionForm
                userId={profile.id}
                plans={(plans ?? []).map((p) => ({ id: p.id as string, name: localized(p, "name", locale) + (p.is_active ? "" : ` (${t("adminPlans.hidden")})`), days: p.duration_days as number }))}
              />
            ) : null}
          </CardContent>
        </Card>
      ) : null}
    </>
  );
}

function currentTime() {
  return Date.now();
}
