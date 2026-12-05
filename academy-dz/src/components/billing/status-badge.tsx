import { getTranslations } from "next-intl/server";
import { Badge } from "@/components/ui/badge";

const VARIANT = {
  pending: "outline",
  awaiting_verification: "warning",
  paid: "success",
  failed: "danger",
  cancelled: "outline",
  refunded: "default",
} as const;

export async function PaymentStatusBadge({ status }: { status: string }) {
  const t = await getTranslations("billing.status");
  const variant = VARIANT[status as keyof typeof VARIANT] ?? "outline";
  return <Badge variant={variant}>{t(status as keyof typeof VARIANT)}</Badge>;
}
