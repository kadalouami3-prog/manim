"use server";

import { updateTag } from "next/cache";
import { z } from "zod";
import { getStaff } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

const schema = z.object({ courseId: z.uuid(), approve: z.boolean(), note: z.string().trim().max(2000) });

/** Approve (publish) or send back a submitted course. The database re-checks courses.review and notifies the teacher. */
export async function reviewCourseAction(input: z.input<typeof schema>): Promise<{ ok: true } | { ok: false; error: "noteRequired" | "error" }> {
  if (!(await getStaff("courses.review"))) return { ok: false, error: "error" };
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "error" };
  if (!parsed.data.approve && !parsed.data.note) return { ok: false, error: "noteRequired" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("review_course", {
    _course_id: parsed.data.courseId,
    _approve: parsed.data.approve,
    _note: parsed.data.note || null,
  });
  if (error) return { ok: false, error: "error" };
  updateTag("courses");
  updateTag(`course:${parsed.data.courseId}`);
  return { ok: true };
}
