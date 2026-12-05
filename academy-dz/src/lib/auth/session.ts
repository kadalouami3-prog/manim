import "server-only";
import { cache } from "react";
import { getLocale } from "next-intl/server";
import { redirect } from "@/i18n/navigation";
import { createClient } from "@/lib/supabase/server";
import { ROLE_PRIORITY, type AppRole } from "@/lib/supabase/types";

export type DashboardArea = "student" | "teacher" | "content" | "admin";

export interface Viewer {
  id: string;
  email: string;
  fullName: string;
  status: "active" | "suspended";
  preferredLocale: string;
  roles: AppRole[];
  permissions: string[];
}

/**
 * The signed-in user, verified on the server (JWT checked by Supabase) and
 * enriched with roles/permissions straight from the database. Cached per request.
 */
export const getViewer = cache(async (): Promise<Viewer | null> => {
  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  const userId = claimsData?.claims?.sub;
  if (typeof userId !== "string") return null;

  const [profileRes, rolesRes, permsRes] = await Promise.all([
    supabase.from("profiles").select("full_name, email, status, preferred_locale").eq("id", userId).maybeSingle(),
    supabase.from("user_roles").select("role").eq("user_id", userId),
    supabase.rpc("my_permissions"),
  ]);
  if (!profileRes.data) return null;

  const roles = (rolesRes.data ?? [])
    .map((r) => r.role as AppRole)
    .sort((a, b) => ROLE_PRIORITY.indexOf(a) - ROLE_PRIORITY.indexOf(b));

  return {
    id: userId,
    email: profileRes.data.email ?? (typeof claimsData?.claims?.email === "string" ? claimsData.claims.email : ""),
    fullName: profileRes.data.full_name,
    status: profileRes.data.status,
    preferredLocale: profileRes.data.preferred_locale,
    roles,
    permissions: ((permsRes.data as string[] | null) ?? []).slice(),
  };
});

async function redirectTo(href: string): Promise<never> {
  const locale = await getLocale();
  return redirect({ href, locale });
}

/** Signed-in, non-suspended user, or a redirect to the login / suspended page. */
export async function requireViewer(nextPath?: string): Promise<Viewer> {
  const viewer = await getViewer();
  if (!viewer) {
    return redirectTo(nextPath ? `/login?next=${encodeURIComponent(nextPath)}` : "/login");
  }
  if (viewer.status !== "active") return redirectTo("/suspended");
  return viewer;
}

/** Which dashboard areas a user may open, in display order. */
export function areasFor(viewer: Pick<Viewer, "roles">): DashboardArea[] {
  const areas: DashboardArea[] = [];
  if (viewer.roles.includes("super_admin")) areas.push("admin");
  if (viewer.roles.includes("super_admin") || viewer.roles.includes("content_manager")) areas.push("content");
  if (viewer.roles.includes("teacher")) areas.push("teacher");
  if (viewer.roles.includes("student")) areas.push("student");
  return areas;
}

/**
 * Where "/dashboard" leads. Accounts without any role (a teacher whose
 * application is still under review) land on their application page.
 */
export function homePath(viewer: Pick<Viewer, "roles">): string {
  const first = areasFor(viewer)[0];
  return first ? `/dashboard/${first}` : "/dashboard/application";
}

/** Requires access to a dashboard area; otherwise sends the user to their own home. */
export async function requireArea(area: DashboardArea): Promise<Viewer> {
  const viewer = await requireViewer(`/dashboard/${area}`);
  if (!areasFor(viewer).includes(area)) return redirectTo(homePath(viewer));
  return viewer;
}

/** Requires an area and a permission within it; the database checks the permission again. */
export async function requirePermission(area: DashboardArea, permission: string): Promise<Viewer> {
  const viewer = await requireArea(area);
  if (!hasPermission(viewer, permission)) return redirectTo(homePath(viewer));
  return viewer;
}

export function hasPermission(viewer: Viewer, permission: string): boolean {
  return viewer.roles.includes("super_admin") || viewer.permissions.includes(permission);
}

/** For Server Actions: the active viewer when they hold `permission`, otherwise null. The database re-checks. */
export async function getStaff(permission: string): Promise<Viewer | null> {
  const viewer = await getViewer();
  if (!viewer || viewer.status !== "active" || !hasPermission(viewer, permission)) return null;
  return viewer;
}
