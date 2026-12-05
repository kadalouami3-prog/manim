import type { Metadata } from "next";
import { ShieldCheck } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { CheckoutForm } from "@/components/billing/checkout-form";
import { PageHeader } from "@/components/dashboard/page-header";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { requireViewer } from "@/lib/auth/session";
import { CHARGILY_MIN_DZD } from "@/lib/chargily";
import { onlinePaymentAvailable, planCovers } from "@/lib/data/billing";
import { getCurriculum } from "@/lib/data/public";
import { createClient } from "@/lib/supabase/server";
import { formatNumber, localized } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("billing");
  return { title: t("checkoutTitle") };
}

const UUID = /^[0-9a-f-]{36}$/i;

export default async function CheckoutPage({ searchParams }: PageProps<"/[locale]/dashboard/billing/checkout">) {
  const sp = await searchParams;
  const planCode = typeof sp.plan === "string" ? sp.plan : null;
  const courseId = typeof sp.course === "string" && UUID.test(sp.course) ? sp.course : null;
  const query = planCode ? `plan=${encodeURIComponent(planCode)}` : courseId ? `course=${courseId}` : "";
  const viewer = await requireViewer(`/dashboard/billing/checkout${query ? `?${query}` : ""}`);
  const [t, locale, curriculum] = await Promise.all([getTranslations(), getLocale(), getCurriculum()]);
  const supabase = await createClient();

  let item: { purpose: "subscription" | "course"; id: string; name: string; detail: string; price: number } | null = null;
  let alreadyHasAccess = false;
  let otherLevel = false;
  if (planCode) {
    const { data: plan } = await supabase
      .from("subscription_plans")
      .select("id, name_ar, name_fr, name_en, duration_days, price_dzd, cycle, level_id")
      .eq("code", planCode)
      .eq("is_active", true)
      .maybeSingle();
    if (plan) {
      const level = curriculum?.levels.find((l) => l.id === plan.level_id);
      const scope = level ? localized(level, "name", locale) : plan.cycle ? t(`billing.cycles.${plan.cycle as "middle"}`) : t("billing.allLevels");
      const { data: sp } = await supabase.from("student_profiles").select("level_id").eq("user_id", viewer.id).maybeSingle();
      const mine = curriculum?.levels.find((l) => l.id === sp?.level_id);
      otherLevel = Boolean(mine) && !planCovers(plan, mine);
      item = { purpose: "subscription", id: plan.id, name: localized(plan, "name", locale), detail: `${t("landing.pricing.perPeriod", { days: plan.duration_days })} · ${scope}`, price: plan.price_dzd };
    }
  } else if (courseId) {
    const [{ data: course }, { data: access }] = await Promise.all([
      supabase.from("courses").select("id, title, price_dzd, access_type, status").eq("id", courseId).maybeSingle(),
      supabase.rpc("can_access_course", { _course_id: courseId }),
    ]);
    if (course && course.status === "published" && course.access_type === "premium" && course.price_dzd !== null) {
      item = { purpose: "course", id: course.id, name: course.title, detail: t("billing.lifetimeAccess"), price: course.price_dzd };
      alreadyHasAccess = access === true;
    }
  }

  return (
    <>
      <PageHeader title={t("billing.checkoutTitle")} />
      {!item ? (
        <Alert variant="warning">
          {t("billing.itemUnavailable")}{" "}
          <Link href="/dashboard/billing" className="font-medium underline">
            {t("billing.backToBilling")}
          </Link>
        </Alert>
      ) : alreadyHasAccess ? (
        <Alert variant="success">
          {t("billing.alreadyHasAccess")}{" "}
          <Link href={`/courses/${item.id}`} className="font-medium underline">
            {t("billing.openCourse")}
          </Link>
        </Alert>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
          {otherLevel ? (
            <Alert variant="warning" className="lg:col-span-2">
              {t("billing.otherLevel")}
            </Alert>
          ) : null}
          <section aria-labelledby="pay" className="rounded-2xl border bg-card p-5">
            <h2 id="pay" className="sr-only">
              {t("billing.method")}
            </h2>
            <CheckoutForm purpose={item.purpose} itemId={item.id} price={item.price} onlineAvailable={onlinePaymentAvailable()} onlineMinimum={CHARGILY_MIN_DZD} />
          </section>
          <aside className="order-first flex flex-col gap-3 self-start rounded-2xl border bg-card p-5 lg:order-none">
            <p className="text-sm text-muted-foreground">{item.purpose === "subscription" ? t("billing.purpose.subscription") : t("billing.purpose.course")}</p>
            <p className="text-lg font-bold" data-testid="checkout-item">
              {item.name}
            </p>
            <p className="text-sm text-muted-foreground">{item.detail}</p>
            <p className="text-2xl font-bold">{t("billing.dzd", { amount: formatNumber(locale, item.price) })}</p>
            <p className="flex items-start gap-2 border-t pt-3 text-xs text-muted-foreground">
              <ShieldCheck aria-hidden className="size-4 shrink-0 text-success" />
              {t("billing.trust")}
            </p>
            <Button asChild variant="link" className="justify-start">
              <Link href="/dashboard/billing">{t("billing.backToBilling")}</Link>
            </Button>
          </aside>
        </div>
      )}
    </>
  );
}
