import type { Metadata } from "next";
import { CircleCheck, CircleDashed, ExternalLink } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { RefreshButton } from "@/components/admin/refresh-button";
import { PageHeader } from "@/components/dashboard/page-header";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Link } from "@/i18n/navigation";
import { requireArea } from "@/lib/auth/session";
import type { EnvItem } from "@/lib/env-check";
import { getSystemHealth, migrationDate } from "@/lib/system-health";
import { formatDate, formatNumber } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("system");
  return { title: t("title") };
}

const STATE_BADGE = { ok: "success", missing: "outline", warning: "warning", error: "danger" } as const;

/** The super administrator's view of whether the platform is correctly set up and ready to launch. */
export default async function SystemPage() {
  await requireArea("admin");
  const t = await getTranslations();
  const locale = await getLocale();
  const health = await getSystemHealth();
  const { status } = health;
  const n = (v: number) => formatNumber(locale, v);
  const versionLabel = (version: string) => {
    const date = migrationDate(version);
    return date ? `${version} (${formatDate(locale, date)})` : version;
  };

  const counts = status?.counts;
  const settings = status?.settings;
  const cardPayments = health.env.items.some((i) => i.id === "chargily" && i.state === "ok");
  const checklist = status
    ? [
        { key: "curriculum", done: counts!.levels > 0 && counts!.subjects > 0, href: "/dashboard/content/curriculum" },
        { key: "chapters", done: counts!.chapters > 0, href: "/dashboard/content/curriculum", count: counts!.chapters },
        { key: "teachers", done: counts!.teachers > 0, href: "/dashboard/admin/applications", count: counts!.teachers },
        { key: "courses", done: counts!.published_courses > 0, href: "/dashboard/content/reviews", count: counts!.published_courses },
        { key: "plans", done: counts!.active_plans > 0, href: "/dashboard/admin/plans", count: counts!.active_plans },
        { key: "payment", done: settings!.bank_transfer || cardPayments, href: "/dashboard/admin/settings" },
        { key: "support", done: settings!.support_email, href: "/dashboard/admin/settings" },
        { key: "registration", done: settings!.registration_open, href: "/dashboard/admin/settings" },
      ]
    : [];

  const vercelEnv = process.env.VERCEL_ENV;
  const commit = process.env.VERCEL_GIT_COMMIT_SHA;
  const repo =
    process.env.VERCEL_GIT_REPO_OWNER && process.env.VERCEL_GIT_REPO_SLUG
      ? `https://github.com/${process.env.VERCEL_GIT_REPO_OWNER}/${process.env.VERCEL_GIT_REPO_SLUG}`
      : null;

  const envMessage = (item: EnvItem) => t(`system.env.codes.${item.code}`, { name: item.name ?? "" });

  return (
    <>
      <PageHeader
        title={t("system.title")}
        subtitle={t("system.subtitle")}
        actions={<RefreshButton label={t("system.refresh")} />}
      />

      <div className="space-y-2" data-testid="system-summary">
        {health.problems > 0 ? (
          <Alert variant="danger">{t("system.problems", { count: health.problems })}</Alert>
        ) : null}
        {health.warnings > 0 ? (
          <Alert variant="warning">{t("system.warnings", { count: health.warnings })}</Alert>
        ) : null}
        {health.problems === 0 && health.warnings === 0 ? <Alert variant="success">{t("system.allGood")}</Alert> : null}
        <p className="text-xs text-muted-foreground">
          {t("system.checkedAt", { time: formatDate(locale, new Date(), { dateStyle: "medium", timeStyle: "short" }) })}
        </p>
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>{t("system.env.title")}</CardTitle>
            <p className="text-sm text-muted-foreground">{t("system.env.hint")}</p>
          </CardHeader>
          <CardContent>
            <ul className="divide-y" aria-label={t("system.env.title")}>
              {health.env.items.map((item) => (
                <li key={`${item.code}-${item.name ?? ""}`} className="flex flex-col gap-1 py-3" data-state={item.state}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium">{t(`system.env.names.${item.id}`)}</span>
                    <Badge variant={STATE_BADGE[item.state]}>{t(`system.states.${item.state}`)}</Badge>
                  </div>
                  <p className="text-sm text-muted-foreground">{envMessage(item)}</p>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{t("system.db.title")}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {!status ? (
              <Alert variant="danger">{t("system.db.unreachable")}</Alert>
            ) : (
              <>
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium">{t("system.db.schema")}</span>
                    <Badge
                      variant={health.schema === "ok" ? "success" : health.schema === "behind" ? "danger" : "warning"}
                      data-testid="schema-state"
                      data-state={health.schema}
                    >
                      {t(`system.states.${health.schema === "ok" ? "ok" : health.schema === "behind" ? "error" : "warning"}`)}
                    </Badge>
                  </div>
                  <p className="mt-1 text-sm">
                    {health.schema === "ok"
                      ? t("system.db.schemaOk")
                      : health.schema === "behind"
                        ? t("system.db.schemaBehind")
                        : health.schema === "ahead"
                          ? t("system.db.schemaAhead")
                          : t("system.db.schemaUnknown", { version: health.expectedSchema })}
                  </p>
                  <div className="mt-2 space-y-0.5 text-xs text-muted-foreground">
                    {status.last_migration ? <p>{t("system.db.applied", { version: versionLabel(status.last_migration) })}</p> : null}
                    <p>{t("system.db.expected", { version: versionLabel(health.expectedSchema) })}</p>
                  </div>
                </div>
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium">{t("system.db.buckets")}</span>
                    <Badge variant={health.missingBuckets.length ? "danger" : "success"}>
                      {t(`system.states.${health.missingBuckets.length ? "error" : "ok"}`)}
                    </Badge>
                  </div>
                  <p className="mt-1 text-sm">
                    {health.missingBuckets.length
                      ? t("system.db.bucketsMissing", { names: health.missingBuckets.join("، ") })
                      : t("system.db.bucketsOk")}
                  </p>
                </div>
                <dl className="grid grid-cols-2 gap-3 text-sm">
                  <div>
                    <dt className="text-muted-foreground">{t("system.db.server")}</dt>
                    <dd className="font-medium tabular-nums" dir="ltr">
                      {status.server_version}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">{t("system.db.size")}</dt>
                    <dd className="font-medium tabular-nums">
                      {t("system.db.megabytes", { value: n(Math.round((status.database_bytes / 1024 / 1024) * 10) / 10) })}
                    </dd>
                  </div>
                </dl>
              </>
            )}
          </CardContent>
        </Card>

        {status ? (
          <Card>
            <CardHeader>
              <CardTitle>{t("system.launch.title")}</CardTitle>
              <p className="text-sm text-muted-foreground">{t("system.launch.hint")}</p>
            </CardHeader>
            <CardContent>
              <ul className="divide-y" data-testid="launch-checklist">
                {checklist.map((item) => (
                  <li key={item.key} className="flex items-center justify-between gap-3 py-2.5" data-done={item.done}>
                    <span className="flex min-w-0 items-center gap-2">
                      {item.done ? (
                        <CircleCheck aria-hidden className="size-5 shrink-0 text-success" />
                      ) : (
                        <CircleDashed aria-hidden className="size-5 shrink-0 text-warning" />
                      )}
                      <span className="sr-only">{t(item.done ? "system.launch.done" : "system.launch.todo")}: </span>
                      <span>{t(`system.launch.items.${item.key}`, { count: n(item.count ?? 0) })}</span>
                    </span>
                    {item.done ? null : (
                      <Button asChild variant="outline" size="sm">
                        <Link href={item.href}>{t("system.launch.open")}</Link>
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        ) : null}

        <Card>
          <CardHeader>
            <CardTitle>{t("system.monitor.title")}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 text-sm">
            <dl className="grid grid-cols-2 gap-3">
              <div>
                <dt className="text-muted-foreground">{t("system.monitor.environment")}</dt>
                <dd className="font-medium">
                  {vercelEnv === "production"
                    ? t("system.monitor.envProduction")
                    : vercelEnv === "preview"
                      ? t("system.monitor.envPreview")
                      : t("system.monitor.envLocal")}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">{t("system.monitor.version")}</dt>
                <dd className="font-medium tabular-nums" dir="ltr">
                  {commit ? (repo ? <a className="underline" href={`${repo}/commit/${commit}`}>{commit.slice(0, 7)}</a> : commit.slice(0, 7)) : "local"}
                </dd>
              </div>
            </dl>
            <div>
              <a className="inline-flex items-center gap-1 font-medium text-primary underline-offset-4 hover:underline" href="/api/health" target="_blank" rel="noreferrer">
                {t("system.monitor.health")} <span dir="ltr">/api/health</span>
                <ExternalLink aria-hidden className="size-4" />
              </a>
              <p className="mt-1 text-muted-foreground">{t("system.monitor.healthHint")}</p>
            </div>
            {repo ? (
              <>
                <div>
                  <a className="inline-flex items-center gap-1 font-medium text-primary underline-offset-4 hover:underline" href={`${repo}/actions`} target="_blank" rel="noreferrer">
                    {t("system.monitor.actions")}
                    <ExternalLink aria-hidden className="size-4" />
                  </a>
                  <p className="mt-1 text-muted-foreground">{t("system.monitor.actionsHint")}</p>
                </div>
                <a
                  className="inline-flex items-center gap-1 font-medium text-primary underline-offset-4 hover:underline"
                  href={`${repo}/blob/${commit ?? "HEAD"}/academy-dz/docs/ar/maintenance.md`}
                  target="_blank"
                  rel="noreferrer"
                >
                  {t("system.monitor.guide")}
                  <ExternalLink aria-hidden className="size-4" />
                </a>
              </>
            ) : null}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
