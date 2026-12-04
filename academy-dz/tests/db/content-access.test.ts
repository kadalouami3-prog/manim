import { describe, expect, it } from "vitest";
import { admin, anon, createCourse, createLesson, createUser, ids, sql } from "./helpers";

describe("course publishing workflow", () => {
  it("teachers create drafts but cannot self-publish while review is required", async () => {
    const t = await createUser(["teacher"]);
    const { math, l3as } = await ids();
    const { data: course, error } = await t.client
      .from("courses")
      .insert({ teacher_id: t.id, subject_id: math, level_id: l3as, title: "الدوال الأسية" })
      .select("id, status")
      .single();
    expect(error).toBeNull();
    expect(course!.status).toBe("draft");

    const publish = await t.client.from("courses").update({ status: "published" }).eq("id", course!.id);
    expect(publish.error?.message).toMatch(/approval/);

    expect((await t.client.rpc("submit_course_for_review", { _course_id: course!.id })).error).toBeNull();
    const cm = await createUser(["content_manager"]);
    expect((await cm.client.rpc("review_course", { _course_id: course!.id, _approve: true })).error).toBeNull();

    const [row] = await sql<{ status: string; published_at: Date | null }>(
      `select status, published_at from courses where id = $1`,
      [course!.id],
    );
    expect(row.status).toBe("published");
    expect(row.published_at).not.toBeNull();
  });

  it("students cannot create courses and teachers cannot create courses for others", async () => {
    const s = await createUser(["student"]);
    const t = await createUser(["teacher"]);
    const other = await createUser(["teacher"]);
    const { math, l3as } = await ids();
    const bySt = await s.client.from("courses").insert({ teacher_id: s.id, subject_id: math, level_id: l3as, title: "x course" });
    expect(bySt.error).not.toBeNull();
    const forOther = await t.client
      .from("courses")
      .insert({ teacher_id: other.id, subject_id: math, level_id: l3as, title: "y course" });
    expect(forOther.error).not.toBeNull();
  });

  it("a teacher cannot edit another teacher's course or reassign ownership", async () => {
    const owner = await createUser(["teacher"]);
    const intruder = await createUser(["teacher"]);
    const courseId = await createCourse(owner.id, { status: "draft" });
    await intruder.client.from("courses").update({ title: "hacked title" }).eq("id", courseId);
    const [row] = await sql<{ title: string }>(`select title from courses where id = $1`, [courseId]);
    expect(row.title).not.toBe("hacked title");

    const reassign = await owner.client.from("courses").update({ teacher_id: intruder.id }).eq("id", courseId);
    expect(reassign.error?.message).toMatch(/Only managers/);
  });

  it("draft courses are invisible to students and visitors", async () => {
    const t = await createUser(["teacher"]);
    const courseId = await createCourse(t.id, { status: "draft" });
    const s = await createUser(["student"]);
    expect((await s.client.from("courses").select("id").eq("id", courseId)).data).toHaveLength(0);
    expect((await anon().from("courses").select("id").eq("id", courseId)).data).toHaveLength(0);
    expect((await t.client.from("courses").select("id").eq("id", courseId)).data).toHaveLength(1);
  });
});

describe("protected lesson content", () => {
  it("free course content is readable by visitors", async () => {
    const t = await createUser(["teacher"]);
    const lessonId = await createLesson(await createCourse(t.id, { access: "free" }));
    const { data } = await anon().from("lesson_contents").select("body").eq("lesson_id", lessonId);
    expect(data).toHaveLength(1);
  });

  it("premium content requires a subscription, purchase or free-preview flag", async () => {
    const t = await createUser(["teacher"]);
    const courseId = await createCourse(t.id, { access: "premium", price: 2500 });
    const locked = await createLesson(courseId);
    const preview = await createLesson(courseId, { freePreview: true });
    const s = await createUser(["student"]);

    // Outline is visible, content is not.
    expect((await s.client.from("lessons").select("id").eq("course_id", courseId)).data).toHaveLength(2);
    expect((await s.client.from("lesson_contents").select("lesson_id").eq("lesson_id", locked)).data).toHaveLength(0);
    expect((await s.client.from("lesson_contents").select("lesson_id").eq("lesson_id", preview)).data).toHaveLength(1);

    // Self-enrollment into a premium course is refused.
    const enroll = await s.client.rpc("enroll_in_course", { _course_id: courseId });
    expect(enroll.error?.message).toMatch(/subscription or purchase/);

    // An active subscription unlocks it.
    const [plan] = await sql<{ id: string }>(
      `insert into subscription_plans (code, name_ar, billing_interval, duration_days, price_dzd)
       values ('test-' || substr(md5(random()::text),1,8), 'اشتراك', 'month', 30, 1000) returning id`,
    );
    await sql(
      `insert into subscriptions (user_id, plan_id, status, starts_at, ends_at) values ($1, $2, 'active', now() - interval '1 day', now() + interval '29 days')`,
      [s.id, plan.id],
    );
    expect((await s.client.from("lesson_contents").select("lesson_id").eq("lesson_id", locked)).data).toHaveLength(1);
    expect((await s.client.rpc("enroll_in_course", { _course_id: courseId })).error).toBeNull();
  });

  it("an expired subscription no longer grants access", async () => {
    const t = await createUser(["teacher"]);
    const courseId = await createCourse(t.id, { access: "premium" });
    const lessonId = await createLesson(courseId);
    const s = await createUser(["student"]);
    const [plan] = await sql<{ id: string }>(
      `insert into subscription_plans (code, name_ar, billing_interval, duration_days, price_dzd)
       values ('exp-' || substr(md5(random()::text),1,8), 'اشتراك', 'month', 30, 1000) returning id`,
    );
    await sql(
      `insert into subscriptions (user_id, plan_id, status, starts_at, ends_at) values ($1, $2, 'active', now() - interval '40 days', now() - interval '10 days')`,
      [s.id, plan.id],
    );
    expect((await s.client.from("lesson_contents").select("lesson_id").eq("lesson_id", lessonId)).data).toHaveLength(0);
  });

  it("a plan scoped to middle school does not unlock secondary courses", async () => {
    const t = await createUser(["teacher"]);
    const lessonId = await createLesson(await createCourse(t.id, { access: "premium" })); // 3AS course
    const s = await createUser(["student"]);
    const [plan] = await sql<{ id: string }>(
      `insert into subscription_plans (code, name_ar, billing_interval, duration_days, price_dzd, cycle)
       values ('mid-' || substr(md5(random()::text),1,8), 'متوسط', 'month', 30, 800, 'middle') returning id`,
    );
    await sql(
      `insert into subscriptions (user_id, plan_id, status, starts_at, ends_at) values ($1, $2, 'active', now(), now() + interval '30 days')`,
      [s.id, plan.id],
    );
    expect((await s.client.from("lesson_contents").select("lesson_id").eq("lesson_id", lessonId)).data).toHaveLength(0);
  });

  it("students cannot write lessons or enrollments directly", async () => {
    const t = await createUser(["teacher"]);
    const courseId = await createCourse(t.id, { access: "premium" });
    const s = await createUser(["student"]);
    const w = await s.client.from("lessons").insert({ course_id: courseId, title: "fake" });
    expect(w.error).not.toBeNull();
    const e = await s.client.from("enrollments").insert({ course_id: courseId, student_id: s.id, source: "purchase" });
    expect(e.error).not.toBeNull();
  });
});

describe("learning progress & gamification", () => {
  it("completing a lesson awards points once and counts toward achievements", async () => {
    const t = await createUser(["teacher"]);
    const courseId = await createCourse(t.id);
    const lessonId = await createLesson(courseId);
    const s = await createUser(["student"]);

    const first = await s.client
      .from("lesson_progress")
      .insert({ lesson_id: lessonId, course_id: courseId, status: "completed" });
    expect(first.error).toBeNull();
    // Toggle back and complete again: points must not be duplicated.
    await s.client.from("lesson_progress").update({ status: "in_progress" }).eq("lesson_id", lessonId);
    await s.client.from("lesson_progress").update({ status: "completed" }).eq("lesson_id", lessonId);

    const { data: stats } = await s.client.rpc("get_my_stats");
    expect(stats![0].lessons_completed).toBe(1);
    // 10 for the lesson + 10 for the "first_lesson" achievement
    expect(Number(stats![0].total_points)).toBe(20);
    expect(stats![0].current_streak).toBe(1);

    const forged = await s.client.from("points_ledger").insert({ user_id: s.id, points: 9999, reason: "adjustment" });
    expect(forged.error).not.toBeNull();
  });

  it("progress cannot be recorded for content the student cannot access", async () => {
    const t = await createUser(["teacher"]);
    const courseId = await createCourse(t.id, { access: "premium" });
    const lessonId = await createLesson(courseId);
    const s = await createUser(["student"]);
    const { error } = await s.client.from("lesson_progress").insert({ lesson_id: lessonId, course_id: courseId, status: "completed" });
    expect(error).not.toBeNull();
  });

  it("the leaderboard honours privacy settings", async () => {
    const t = await createUser(["teacher"]);
    const courseId = await createCourse(t.id);
    const lessonId = await createLesson(courseId);
    const pub = await createUser(["student"], { full_name: "Visible Student" });
    const hidden = await createUser(["student"], { full_name: "Hidden Student" });
    const anonStudent = await createUser(["student"], { full_name: "Anonymous Student" });
    await pub.client.from("student_profiles").update({ leaderboard_visibility: "public" }).eq("user_id", pub.id);
    await hidden.client.from("student_profiles").update({ leaderboard_visibility: "hidden" }).eq("user_id", hidden.id);
    for (const u of [pub, hidden, anonStudent]) {
      await u.client.from("lesson_progress").insert({ lesson_id: lessonId, course_id: courseId, status: "completed" });
    }
    const viewer = await createUser(["student"]);
    const { data } = await viewer.client.rpc("get_leaderboard", { _period: "all", _limit: 100 });
    const names = (data ?? []).map((r: { display_name: string }) => r.display_name);
    expect(names).toContain("Visible Student");
    expect(names).not.toContain("Hidden Student");
    expect(names).not.toContain("Anonymous Student");
  });
});

describe("curriculum management", () => {
  it("visitors read the structure; only curriculum managers edit it", async () => {
    const { data: levels } = await anon().from("levels").select("code").order("sort_order");
    expect(levels?.map((l) => l.code)).toEqual(["1AM", "2AM", "3AM", "4AM", "1AS", "2AS", "3AS"]);

    const s = await createUser(["student"]);
    const denied = await s.client.from("chapters").insert({
      subject_id: (await ids()).math,
      level_id: (await ids()).l3as,
      title_ar: "المتتاليات العددية",
    });
    expect(denied.error).not.toBeNull();

    const cm = await createUser(["content_manager"]);
    const allowed = await cm.client.from("chapters").insert({
      subject_id: (await ids()).math,
      level_id: (await ids()).l3as,
      title_ar: "المتتاليات العددية",
    });
    expect(allowed.error).toBeNull();
    await admin.from("chapters").delete().eq("title_ar", "المتتاليات العددية");
  });
});

describe("chapter editing safeguards", () => {
  it("reorders a subject's chapters atomically and rejects partial lists", async () => {
    const { physics, l4am } = await ids();
    await admin.from("chapters").delete().eq("level_id", l4am).eq("subject_id", physics);
    const cm = await createUser(["content_manager"]);
    const { data: created, error } = await cm.client
      .from("chapters")
      .insert(["الفصل أ", "الفصل ب", "الفصل ج"].map((title_ar, i) => ({ level_id: l4am, subject_id: physics, title_ar, sort_order: i })))
      .select("id, title_ar");
    expect(error).toBeNull();
    const [a, b, c] = created!.map((r) => r.id);

    const student = await createUser(["student"]);
    const denied = await student.client.rpc("reorder_chapters", { _level_id: l4am, _subject_id: physics, _ids: [c, b, a] });
    expect(denied.error).not.toBeNull();

    const partial = await cm.client.rpc("reorder_chapters", { _level_id: l4am, _subject_id: physics, _ids: [c, a] });
    expect(partial.error).not.toBeNull();
    const duplicated = await cm.client.rpc("reorder_chapters", { _level_id: l4am, _subject_id: physics, _ids: [c, a, a] });
    expect(duplicated.error).not.toBeNull();

    const ok = await cm.client.rpc("reorder_chapters", { _level_id: l4am, _subject_id: physics, _ids: [c, a, b] });
    expect(ok.error).toBeNull();
    const { data: order } = await admin.from("chapters").select("id").eq("level_id", l4am).eq("subject_id", physics).order("sort_order");
    expect(order?.map((r) => r.id)).toEqual([c, a, b]);
    await admin.from("chapters").delete().eq("level_id", l4am).eq("subject_id", physics);
  });

  it("a chapter used by a lesson cannot be deleted, an unused one can", async () => {
    const { physics, l4am } = await ids();
    const cm = await createUser(["content_manager"]);
    const { data: used } = await cm.client
      .from("chapters")
      .insert({ level_id: l4am, subject_id: physics, title_ar: "فصل مرتبط بدرس", sort_order: 90 })
      .select("id")
      .single();
    const { data: unused } = await cm.client
      .from("chapters")
      .insert({ level_id: l4am, subject_id: physics, title_ar: "فصل غير مستعمل", sort_order: 91 })
      .select("id")
      .single();
    const teacher = await createUser(["teacher"]);
    const lessonId = await createLesson(await createCourse(teacher.id));
    await sql(`update lessons set chapter_id = $1 where id = $2`, [used!.id, lessonId]);

    const blocked = await cm.client.from("chapters").delete().eq("id", used!.id);
    expect(blocked.error?.code).toBe("23503");
    const allowed = await cm.client.from("chapters").delete().eq("id", unused!.id).select("id");
    expect(allowed.error).toBeNull();
    expect(allowed.data).toHaveLength(1);

    await sql(`update lessons set chapter_id = null where id = $1`, [lessonId]);
    await admin.from("chapters").delete().eq("id", used!.id);
  });
});

describe("course outline editing", () => {
  it("teachers reorder their own sections and lessons atomically; others cannot", async () => {
    const t = await createUser(["teacher"]);
    const courseId = await createCourse(t.id, { status: "draft" });
    const { data: sections } = await t.client
      .from("course_sections")
      .insert([0, 1, 2].map((i) => ({ course_id: courseId, title: `قسم ${i}`, sort_order: i })))
      .select("id");
    const [s1, s2, s3] = sections!.map((s) => s.id);

    const other = await createUser(["teacher"]);
    expect((await other.client.rpc("reorder_course_sections", { _course_id: courseId, _ids: [s3, s2, s1] })).error).not.toBeNull();
    expect((await t.client.rpc("reorder_course_sections", { _course_id: courseId, _ids: [s3, s1] })).error).not.toBeNull();
    expect((await t.client.rpc("reorder_course_sections", { _course_id: courseId, _ids: [s3, s1, s2] })).error).toBeNull();
    const { data: order } = await admin.from("course_sections").select("id").eq("course_id", courseId).order("sort_order");
    expect(order?.map((r) => r.id)).toEqual([s3, s1, s2]);

    const { data: lessons } = await t.client
      .from("lessons")
      .insert([0, 1].map((i) => ({ course_id: courseId, section_id: s1, title: `درس ${i}`, sort_order: i })))
      .select("id");
    const [l1, l2] = lessons!.map((l) => l.id);
    // A lesson list from another section is rejected.
    expect((await t.client.rpc("reorder_course_lessons", { _course_id: courseId, _section_id: s2, _ids: [l2, l1] })).error).not.toBeNull();
    expect((await t.client.rpc("reorder_course_lessons", { _course_id: courseId, _section_id: s1, _ids: [l2, l1] })).error).toBeNull();
    const { data: lessonOrder } = await admin.from("lessons").select("id").eq("section_id", s1).order("sort_order");
    expect(lessonOrder?.map((r) => r.id)).toEqual([l2, l1]);
  });

  it("a review decision notifies the teacher with the reviewer's note", async () => {
    const t = await createUser(["teacher"]);
    const courseId = await createCourse(t.id, { status: "draft" });
    expect((await t.client.rpc("submit_course_for_review", { _course_id: courseId, _message: "جاهزة" })).error).toBeNull();
    const cm = await createUser(["content_manager"]);
    expect((await cm.client.rpc("review_course", { _course_id: courseId, _approve: false, _note: "أضف تمارين محلولة" })).error).toBeNull();

    const { data: notes } = await t.client.from("notifications").select("kind, body, link").eq("user_id", t.id);
    expect(notes).toContainEqual({ kind: "course_rejected", body: "أضف تمارين محلولة", link: `/dashboard/teacher/courses/${courseId}` });
    const { data: request } = await t.client.from("review_requests").select("status, reviewer_note").eq("course_id", courseId).single();
    expect(request).toEqual({ status: "rejected", reviewer_note: "أضف تمارين محلولة" });
  });
});
