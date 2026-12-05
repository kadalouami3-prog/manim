import {
  BarChart3,
  BadgePercent,
  CreditCard,
  Package,
  Receipt,
  BookOpen,
  BookOpenCheck,
  Award,
  ClipboardCheck,
  Target,
  Trophy,
  FileQuestion,
  Library,
  SearchCheck,
  ClipboardList,
  FileCheck2,
  GraduationCap,
  LayoutDashboard,
  ListTree,
  Presentation,
  ScrollText,
  Settings,
  ShieldCheck,
  Activity,
  UserRound,
  Users,
} from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Logo } from "@/components/brand/logo";
import { LanguageSwitcher } from "@/components/layout/language-switcher";
import { Link } from "@/i18n/navigation";
import { areasFor, hasPermission, requireViewer, type DashboardArea } from "@/lib/auth/session";
import { BottomNav, MobileSidebar, SidebarNav, type DashNavGroup, type DashNavItem } from "./nav";
import { NotificationBell } from "./notification-bell";
import { UserMenu } from "./user-menu";

const AREA_ICON: Record<DashboardArea, React.ReactNode> = {
  admin: <ShieldCheck aria-hidden />,
  content: <BookOpenCheck aria-hidden />,
  teacher: <Presentation aria-hidden />,
  student: <GraduationCap aria-hidden />,
};

/** Authenticated shell: sidebar on large screens, bottom navigation on phones. */
export async function DashboardFrame({ children }: { children: React.ReactNode }) {
  const viewer = await requireViewer("/dashboard");
  const t = await getTranslations();
  const areas = areasFor(viewer);

  const groups: DashNavGroup[] = areas.map((area) => {
    const items: DashNavItem[] = [
      { href: `/dashboard/${area}`, label: t("dashboard.nav.overview"), icon: <LayoutDashboard aria-hidden />, exact: true },
    ];
    if (area === "admin") {
      items.push(
        { href: "/dashboard/admin/users", label: t("dashboard.nav.users"), icon: <Users aria-hidden /> },
        { href: "/dashboard/admin/applications", label: t("dashboard.nav.applications"), icon: <FileCheck2 aria-hidden /> },
        { href: "/dashboard/admin/payments", label: t("dashboard.nav.payments"), icon: <CreditCard aria-hidden /> },
        { href: "/dashboard/admin/plans", label: t("dashboard.nav.plans"), icon: <Package aria-hidden /> },
        { href: "/dashboard/admin/discounts", label: t("dashboard.nav.discounts"), icon: <BadgePercent aria-hidden /> },
        { href: "/dashboard/admin/challenges", label: t("dashboard.nav.challenges"), icon: <Target aria-hidden /> },
        { href: "/dashboard/admin/settings", label: t("dashboard.nav.settings"), icon: <Settings aria-hidden /> },
        { href: "/dashboard/admin/audit", label: t("dashboard.nav.audit"), icon: <ScrollText aria-hidden /> },
        { href: "/dashboard/admin/system", label: t("dashboard.nav.system"), icon: <Activity aria-hidden /> },
      );
    }
    if (area === "content") {
      items.push(
        { href: "/dashboard/content/reviews", label: t("dashboard.nav.reviews"), icon: <SearchCheck aria-hidden /> },
        { href: "/dashboard/content/curriculum", label: t("dashboard.nav.curriculum"), icon: <ListTree aria-hidden /> },
      );
      if (hasPermission(viewer, "analytics.view")) {
        items.push({ href: "/dashboard/content/analytics", label: t("dashboard.nav.analytics"), icon: <BarChart3 aria-hidden /> });
      }
    }
    if (area === "teacher") {
      items.push(
        { href: "/dashboard/teacher/courses", label: t("dashboard.nav.courses"), icon: <BookOpen aria-hidden /> },
        { href: "/dashboard/teacher/questions", label: t("dashboard.nav.questions"), shortLabel: t("dashboard.nav.questionsShort"), icon: <FileQuestion aria-hidden /> },
        { href: "/dashboard/teacher/analytics", label: t("dashboard.nav.analytics"), icon: <BarChart3 aria-hidden /> },
      );
    }
    if (area === "student") {
      items.push(
        { href: "/dashboard/student/courses", label: t("dashboard.nav.courses"), icon: <BookOpen aria-hidden /> },
        { href: "/dashboard/student/attempts", label: t("dashboard.nav.results"), icon: <ClipboardCheck aria-hidden /> },
        { href: "/dashboard/student/achievements", label: t("dashboard.nav.achievements"), shortLabel: t("dashboard.nav.achievementsShort"), icon: <Award aria-hidden /> },
        { href: "/dashboard/student/leaderboard", label: t("dashboard.nav.leaderboard"), shortLabel: t("dashboard.nav.leaderboardShort"), icon: <Trophy aria-hidden /> },
        { href: "/courses", label: t("dashboard.nav.catalog"), icon: <Library aria-hidden /> },
      );
    }
    return { title: t(`dashboard.areas.${area}`), items };
  });

  const canApply = !viewer.roles.includes("teacher") && !viewer.roles.includes("super_admin");
  const accountItems: DashNavItem[] = [
    { href: "/dashboard/profile", label: t("dashboard.nav.profile"), icon: <UserRound aria-hidden /> },
  ];
  if (viewer.roles.includes("student")) {
    accountItems.push({ href: "/dashboard/billing", label: t("dashboard.nav.billing"), icon: <Receipt aria-hidden /> });
  }
  if (canApply) {
    accountItems.push({ href: "/dashboard/application", label: t("dashboard.nav.application"), icon: <ClipboardList aria-hidden /> });
  }
  groups.push({ title: t("dashboard.account"), items: accountItems });

  // Phones: a single-role user gets that area's first pages + profile; several roles get one entry per area.
  const bottomItems: DashNavItem[] = (
    areas.length === 1
      ? [...groups[0].items.slice(0, 4), ...accountItems]
      : [
          ...areas.map((area) => ({
            href: `/dashboard/${area}`,
            label: t(`dashboard.areas.${area}`),
            icon: AREA_ICON[area],
            exact: area !== "admin",
          })),
          ...accountItems,
        ]
  ).slice(0, 5);

  const roleLabel = viewer.roles.length ? viewer.roles.map((r) => t(`roles.${r}`)).join(" · ") : t("dashboard.pending.statuses.pending");
  const navLabel = t("nav.mainNavigation");

  return (
    <div className="min-h-dvh bg-surface print:block print:bg-white lg:grid lg:grid-cols-[17rem_minmax(0,1fr)]">
      <aside className="sticky top-0 hidden h-dvh print:!hidden flex-col gap-6 overflow-y-auto border-e bg-card px-3 py-5 lg:flex">
        <Link href="/" className="mx-3 rounded-lg" aria-label="ACADEMY DZ">
          <Logo />
        </Link>
        <SidebarNav groups={groups} label={navLabel} />
      </aside>

      <div className="flex min-h-dvh min-w-0 flex-col">
        <header className="sticky top-0 z-30 flex h-16 print:hidden items-center gap-2 border-b bg-card/90 px-4 backdrop-blur sm:px-6 lg:px-10">
          <MobileSidebar groups={groups} label={navLabel} openLabel={t("nav.openMenu")} closeLabel={t("nav.closeMenu")} header={<Logo />} />
          <Link href="/" className="rounded-lg lg:hidden" aria-label="ACADEMY DZ">
            <Logo compact />
          </Link>
          <p className="hidden truncate text-sm text-muted-foreground sm:block">
            {t("dashboard.greeting", { name: viewer.fullName || viewer.email })}
          </p>
          <div className="ms-auto flex items-center gap-1">
            <LanguageSwitcher />
            <NotificationBell />
            <UserMenu name={viewer.fullName} email={viewer.email} roleLabel={roleLabel} />
          </div>
        </header>
        <main id="main" className="flex-1 px-4 pt-6 pb-28 sm:px-6 lg:px-10 lg:pb-10">
          <div className="mx-auto max-w-6xl">{children}</div>
        </main>
      </div>

      <BottomNav items={bottomItems} label={navLabel} />
    </div>
  );
}

export function DashboardFrameSkeleton() {
  return (
    <div className="min-h-dvh bg-surface print:block print:bg-white lg:grid lg:grid-cols-[17rem_minmax(0,1fr)]" aria-busy>
      <aside className="hidden border-e bg-card lg:block" />
      <div>
        <div className="h-16 border-b bg-card" />
        <div className="mx-auto max-w-6xl space-y-4 px-4 pt-6 sm:px-6 lg:px-10">
          <div className="h-8 w-56 animate-pulse rounded-lg bg-card" />
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {Array.from({ length: 4 }, (_, i) => (
              <div key={i} className="h-24 animate-pulse rounded-2xl bg-card" />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
