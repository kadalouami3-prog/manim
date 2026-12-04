import { describe, expect, it } from "vitest";
import { createCourse, createLesson, createUser, sql } from "./helpers";

describe("messaging", () => {
  it("a student can message the teacher of an enrolled course, not an unrelated teacher", async () => {
    const teacher = await createUser(["teacher"]);
    const stranger = await createUser(["teacher"]);
    const courseId = await createCourse(teacher.id);
    const s = await createUser(["student"]);
    expect((await s.client.rpc("enroll_in_course", { _course_id: courseId })).error).toBeNull();

    const blocked = await s.client.rpc("start_conversation", { _recipient_id: stranger.id, _subject: "سؤال", _body: "مرحبا" });
    expect(blocked.error?.code).toBe("42501");

    const { data: convId, error } = await s.client.rpc("start_conversation", {
      _recipient_id: teacher.id, _subject: "سؤال حول الدرس", _body: "أستاذ، لم أفهم التمرين 3",
    });
    expect(error).toBeNull();
    expect((await teacher.client.from("messages").select("body").eq("conversation_id", convId)).data).toHaveLength(1);
    expect((await stranger.client.from("messages").select("body").eq("conversation_id", convId)).data).toHaveLength(0);

    const reply = await teacher.client.from("messages").insert({ conversation_id: convId, body: "سأشرحه غدًا" });
    expect(reply.error).toBeNull();
    const intrude = await stranger.client.from("messages").insert({ conversation_id: convId, body: "spam" });
    expect(intrude.error).not.toBeNull();

    const { data: notes } = await teacher.client.from("notifications").select("kind, link").eq("kind", "message");
    expect(notes![0].link).toBe(`/dashboard/messages/${convId}`);
  });

  it("messages cannot be sent with a forged sender", async () => {
    const teacher = await createUser(["teacher"]);
    const courseId = await createCourse(teacher.id);
    const s = await createUser(["student"]);
    await s.client.rpc("enroll_in_course", { _course_id: courseId });
    const { data: convId } = await s.client.rpc("start_conversation", { _recipient_id: teacher.id, _subject: "x", _body: "hi" });
    const forged = await s.client.from("messages").insert({ conversation_id: convId, body: "fake", sender_id: teacher.id });
    expect(forged.error).not.toBeNull();
  });
});

describe("course discussions & moderation", () => {
  it("only students with course access can comment", async () => {
    const teacher = await createUser(["teacher"]);
    const premium = await createCourse(teacher.id, { access: "premium" });
    const s = await createUser(["student"]);
    const denied = await s.client.from("comments").insert({ course_id: premium, body: "hello" });
    expect(denied.error).not.toBeNull();

    const free = await createCourse(teacher.id, { access: "free" });
    const ok = await s.client.from("comments").insert({ course_id: free, body: "سؤال" });
    expect(ok.error).toBeNull();
  });

  it("authors edit their text but only moderators hide comments", async () => {
    const teacher = await createUser(["teacher"]);
    const courseId = await createCourse(teacher.id);
    const author = await createUser(["student"]);
    const { data: c } = await author.client.from("comments").insert({ course_id: courseId, body: "v1" }).select("id").single();

    expect((await author.client.from("comments").update({ body: "v2" }).eq("id", c!.id)).error).toBeNull();
    const selfHide = await author.client.from("comments").update({ status: "hidden" }).eq("id", c!.id);
    expect(selfHide.error?.message).toMatch(/moderators/);
    expect((await author.client.from("comments").update({ status: "deleted" }).eq("id", c!.id)).error).toBeNull();

    // The course teacher moderates their own course discussions.
    const { data: c2 } = await author.client.from("comments").insert({ course_id: courseId, body: "off-topic" }).select("id").single();
    expect((await teacher.client.from("comments").update({ status: "hidden" }).eq("id", c2!.id)).error).toBeNull();
  });

  it("three reports hide a comment until a moderator reviews it", async () => {
    const teacher = await createUser(["teacher"]);
    const courseId = await createCourse(teacher.id);
    const lessonId = await createLesson(courseId);
    const author = await createUser(["student"]);
    const { data: c } = await author.client
      .from("comments")
      .insert({ course_id: courseId, lesson_id: lessonId, body: "abusive content" })
      .select("id")
      .single();
    for (let i = 0; i < 3; i++) {
      const r = await createUser(["student"]);
      expect((await r.client.from("content_reports").insert({ comment_id: c!.id, reason: "إساءة" })).error).toBeNull();
    }
    const [row] = await sql<{ status: string }>(`select status from comments where id = $1`, [c!.id]);
    expect(row.status).toBe("hidden");

    const cm = await createUser(["content_manager"]);
    const { data: reports } = await cm.client.from("content_reports").select("id").eq("comment_id", c!.id);
    expect((await cm.client.rpc("resolve_report", { _report_id: reports![0].id, _action: "restore" })).error).toBeNull();
    const [after] = await sql<{ status: string; open: string }>(
      `select status, (select count(*) from content_reports where comment_id = $1 and status = 'open') open from comments where id = $1`,
      [c!.id],
    );
    expect(after).toEqual({ status: "visible", open: "0" });
  });

  it("comment flooding is rate limited", async () => {
    const teacher = await createUser(["teacher"]);
    const courseId = await createCourse(teacher.id);
    const s = await createUser(["student"]);
    const errors: (string | undefined)[] = [];
    for (let i = 0; i < 11; i++) {
      const { error } = await s.client.from("comments").insert({ course_id: courseId, body: `msg ${i}` });
      errors.push(error?.message);
    }
    expect(errors.slice(0, 10).every((e) => e === undefined)).toBe(true);
    expect(errors[10]).toMatch(/too quickly/);
  });
});

describe("announcements", () => {
  it("teachers announce to their course; only admins announce platform-wide", async () => {
    const teacher = await createUser(["teacher"]);
    const courseId = await createCourse(teacher.id);
    const ok = await teacher.client.from("announcements").insert({ scope: "course", course_id: courseId, title: "تذكير", body: "اختبار الأحد" });
    expect(ok.error).toBeNull();
    const platform = await teacher.client.from("announcements").insert({ scope: "platform", title: "عام", body: "x" });
    expect(platform.error).not.toBeNull();
    const sa = await createUser(["super_admin"]);
    expect((await sa.client.from("announcements").insert({ scope: "platform", title: "مرحبًا", body: "x" })).error).toBeNull();
  });
});

describe("live classes", () => {
  it("meeting links are revealed only to registered students inside the time window", async () => {
    const teacher = await createUser(["teacher"]);
    const courseId = await createCourse(teacher.id);
    const { data: session, error } = await teacher.client
      .from("live_sessions")
      .insert({ course_id: courseId, title: "حصة مراجعة", starts_at: new Date(Date.now() + 5 * 60_000).toISOString(), provider: "google_meet" })
      .select("id")
      .single();
    expect(error).toBeNull();
    await teacher.client.from("live_session_links").insert({ session_id: session!.id, meeting_url: "https://meet.google.com/abc-defg-hij" });

    const s = await createUser(["student"]);
    expect((await s.client.from("live_session_links").select("*")).data).toHaveLength(0);
    const before = await s.client.rpc("join_live_session", { _session_id: session!.id });
    expect(before.error?.message).toMatch(/Register/);

    expect((await s.client.rpc("register_for_live", { _session_id: session!.id })).error).toBeNull();
    const join = await s.client.rpc("join_live_session", { _session_id: session!.id });
    expect(join.data![0].meeting_url).toBe("https://meet.google.com/abc-defg-hij");
    const [att] = await sql<{ attended_at: Date | null }>(
      `select attended_at from live_attendance where session_id = $1 and student_id = $2`,
      [session!.id, s.id],
    );
    expect(att.attended_at).not.toBeNull();
  });
});
