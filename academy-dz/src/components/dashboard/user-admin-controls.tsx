"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { setRoleAction, setStatusAction } from "@/features/admin/actions";
import { useRouter } from "@/i18n/navigation";

const ROLES = ["super_admin", "content_manager", "teacher", "student"] as const;

export function RoleControls({ userId, roles }: { userId: string; roles: string[] }) {
  const t = useTranslations();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [busy, setBusy] = useState<string | null>(null);

  function toggle(role: (typeof ROLES)[number], grant: boolean) {
    setBusy(role);
    startTransition(async () => {
      const result = await setRoleAction({ userId, role, grant });
      if (result.ok) {
        toast.success(t("admin.user.saved"));
        router.refresh();
      } else {
        toast.error(t(`admin.user.${result.error}`));
      }
      setBusy(null);
    });
  }

  return (
    <ul className="divide-y">
      {ROLES.map((role) => {
        const has = roles.includes(role);
        return (
          <li key={role} className="flex items-center justify-between gap-3 py-3">
            <span className="font-medium">{t(`roles.${role}`)}</span>
            <Button
              size="sm"
              variant={has ? "outline" : "secondary"}
              className={has ? "text-danger" : undefined}
              disabled={pending}
              onClick={() => toggle(role, !has)}
              aria-label={`${has ? t("admin.user.revoke") : t("admin.user.grant")}: ${t(`roles.${role}`)}`}
            >
              {busy === role ? <Spinner /> : null}
              {has ? t("admin.user.revoke") : t("admin.user.grant")}
            </Button>
          </li>
        );
      })}
    </ul>
  );
}

export function StatusControls({ userId, status }: { userId: string; status: "active" | "suspended" }) {
  const t = useTranslations();
  const router = useRouter();
  const [reason, setReason] = useState("");
  const [pending, startTransition] = useTransition();

  function apply(next: "active" | "suspended") {
    startTransition(async () => {
      const result = await setStatusAction({ userId, status: next, reason });
      if (result.ok) {
        toast.success(t("admin.user.saved"));
        setReason("");
        router.refresh();
      } else {
        toast.error(t(`admin.user.${result.error}`));
      }
    });
  }

  if (status === "suspended") {
    return (
      <Button onClick={() => apply("active")} disabled={pending}>
        {pending ? <Spinner /> : null}
        {t("admin.user.reactivate")}
      </Button>
    );
  }
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor="suspend-reason" className="text-sm font-semibold">
        {t("admin.user.reason")}
      </label>
      <Textarea id="suspend-reason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} className="min-h-20" />
      <Button variant="danger" onClick={() => apply("suspended")} disabled={pending} className="self-start">
        {pending ? <Spinner /> : null}
        {t("admin.user.suspend")}
      </Button>
    </div>
  );
}
