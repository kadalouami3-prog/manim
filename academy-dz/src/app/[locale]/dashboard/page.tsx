import { getLocale } from "next-intl/server";
import { redirect } from "@/i18n/navigation";
import { homePath, requireViewer } from "@/lib/auth/session";

/** "/dashboard" sends each user to the area that matches their role. */
export default async function DashboardIndex() {
  const viewer = await requireViewer("/dashboard");
  redirect({ href: homePath(viewer), locale: await getLocale() });
}
