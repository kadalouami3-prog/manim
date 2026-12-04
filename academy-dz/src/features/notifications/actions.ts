"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { getViewer } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

export type NotificationResult = { ok: true } | { ok: false; error: "auth" | "error" };

const uuid = z.uuid();

/** RLS limits every statement to the caller's own notifications. */
async function client() {
  const viewer = await getViewer();
  if (!viewer) return null;
  return { viewer, supabase: await createClient() };
}

export async function markNotificationReadAction(id: string): Promise<NotificationResult> {
  const c = await client();
  if (!c) return { ok: false, error: "auth" };
  if (!uuid.safeParse(id).success) return { ok: false, error: "error" };
  const { error } = await c.supabase.from("notifications").update({ read_at: new Date().toISOString() }).eq("id", id).is("read_at", null);
  if (error) return { ok: false, error: "error" };
  refresh();
  return { ok: true };
}

export async function markAllNotificationsReadAction(): Promise<NotificationResult> {
  const c = await client();
  if (!c) return { ok: false, error: "auth" };
  const { error } = await c.supabase
    .from("notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("user_id", c.viewer.id)
    .is("read_at", null);
  if (error) return { ok: false, error: "error" };
  refresh();
  return { ok: true };
}

export async function deleteNotificationAction(id: string): Promise<NotificationResult> {
  const c = await client();
  if (!c) return { ok: false, error: "auth" };
  if (!uuid.safeParse(id).success) return { ok: false, error: "error" };
  const { error } = await c.supabase.from("notifications").delete().eq("id", id);
  if (error) return { ok: false, error: "error" };
  refresh();
  return { ok: true };
}
