import { Suspense } from "react";
import type { Metadata } from "next";
import { DashboardFrame, DashboardFrameSkeleton } from "@/components/dashboard/dashboard-frame";

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default function DashboardLayout({ children }: LayoutProps<"/[locale]/dashboard">) {
  return (
    <Suspense fallback={<DashboardFrameSkeleton />}>
      <DashboardFrame>{children}</DashboardFrame>
    </Suspense>
  );
}
