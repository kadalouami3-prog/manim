import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/dashboard/page-header";
import { SettingsForm } from "@/components/dashboard/settings-form";
import { Alert } from "@/components/ui/alert";
import { requireArea } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("admin.settings");
  return { title: t("title") };
}

const KEYS = [
  "registration.open",
  "teachers.applications_open",
  "content.require_review",
  "support.contact_email",
  "payments.bank_transfer_instructions",
] as const;

export default async function SettingsPage() {
  await requireArea("admin");
  const t = await getTranslations();
  const supabase = await createClient();
  const { data, error } = await supabase.from("platform_settings").select("key, value").in("key", [...KEYS]);
  const value = (key: (typeof KEYS)[number]) => data?.find((row) => row.key === key)?.value as unknown;
  const text = (v: unknown) => (typeof v === "string" ? v : "");

  return (
    <>
      <PageHeader title={t("admin.settings.title")} subtitle={t("admin.settings.subtitle")} />
      {error || !data ? (
        <Alert variant="danger">{t("errors.genericText")}</Alert>
      ) : (
        <div className="max-w-2xl">
          <SettingsForm
            initial={{
              registrationOpen: value("registration.open") !== false,
              teacherApplicationsOpen: value("teachers.applications_open") !== false,
              requireReview: value("content.require_review") !== false,
              supportEmail: text(value("support.contact_email")),
              bankInstructions: text(value("payments.bank_transfer_instructions")),
            }}
          />
        </div>
      )}
    </>
  );
}
