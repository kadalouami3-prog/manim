import { describe, expect, it } from "vitest";
import { createCourse, createLesson, createUser, sql } from "./helpers";

interface Point {
  start: string;
  signups: number;
  active: number;
  lessons: number;
  exams: number;
  revenue: number | null;
}

async function enrol(courseId: string, studentId: string) {
  await sql(`insert into enrollments (course_id, student_id, source) values ($1, $2, 'free')`, [courseId, studentId]);
}

async function complete(studentId: string, lessonId: string, courseId: string) {
  await sql(
    `insert into lesson_progress (student_id, lesson_id, course_id, status, completed_at, watched_seconds)
     values ($1, $2, $3, 'completed', now(), 600)`,
    [studentId, lessonId, courseId],
  );
}

describe("analytics access", () => {
  it("platform figures are for analytics staff; money only with payments.view", async () => {
    const student = await createUser(["student"]);
    const teacher = await createUser(["teacher"]);
    const cm = await createUser(["content_manager"]);
    const sa = await createUser(["super_admin"]);

    expect((await student.client.rpc("platform_analytics", { _days: 30 })).error?.code).toBe("42501");
    expect((await teacher.client.rpc("platform_analytics", { _days: 30 })).error?.code).toBe("42501");

    const { data: forCm, error } = await cm.client.rpc("platform_analytics", { _days: 30 });
    expect(error).toBeNull();
    expect(forCm.money).toBe(false);
    expect(forCm.totals.revenue).toBeNull();
    expect(forCm.snapshot.active_subscribers).toBeNull();
    expect(forCm.payment_methods).toBeNull();
    expect((forCm.series as Point[]).every((p) => p.revenue === null)).toBe(true);

    const { data: forSa } = await sa.client.rpc("platform_analytics", { _days: 30 });
    expect(forSa.money).toBe(true);
    expect(typeof forSa.totals.revenue).toBe("number");

    expect((await sa.client.rpc("platform_analytics", { _days: 12 })).error?.code).toBe("22023");
    expect((await student.client.rpc("teacher_analytics", { _days: 30 })).error?.code).toBe("42501");
  });
});

describe("platform analytics", () => {
  it("returns one point per day (or per week for 90 days) and consistent totals", async () => {
    const sa = await createUser(["super_admin"]);
    await createUser(["student"]); // at least one sign-up today

    const { data: week } = await sa.client.rpc("platform_analytics", { _days: 7 });
    expect(week.bucket).toBe("day");
    expect(week.series).toHaveLength(7);
    expect(week.series.at(-1).start).toBe(week.to);
    const sum = (key: keyof Point) => (week.series as Point[]).reduce((s, p) => s + Number(p[key] ?? 0), 0);
    expect(sum("signups")).toBe(week.totals.new_users);
    expect(sum("lessons")).toBe(week.totals.lessons);
    expect(sum("exams")).toBe(week.totals.exams);
    expect(sum("revenue")).toBe(week.totals.revenue);
    expect(week.totals.new_users).toBeGreaterThanOrEqual(1);
    expect(week.snapshot.users).toBeGreaterThanOrEqual(week.totals.new_users);
    expect(week.levels.length).toBeGreaterThanOrEqual(7);

    const { data: quarter } = await sa.client.rpc("platform_analytics", { _days: 90 });
    expect(quarter.bucket).toBe("week");
    expect(quarter.series).toHaveLength(13);
  });

  it("counts verified payments in revenue", async () => {
    const sa = await createUser(["super_admin"]);
    const s = await createUser(["student"]);
    const [plan] = await sql<{ id: string }>(
      `insert into subscription_plans (code, name_ar, billing_interval, duration_days, price_dzd, is_active)
       values ('plan-' || substr(md5(random()::text),1,8), 'اشتراك تحليلات', 'month', 30, 2500, false) returning id`,
    );
    await sql(
      `insert into payments (user_id, purpose, plan_id, amount_dzd, total_dzd, method, provider, status, paid_at)
       values ($1, 'subscription', $2, 2500, 2500, 'cib', 'chargily', 'paid', now())`,
      [s.id, plan.id],
    );
    const { data } = await sa.client.rpc("platform_analytics", { _days: 7 });
    expect(data.totals.revenue).toBeGreaterThanOrEqual(2500);
    expect(data.totals.payments).toBeGreaterThanOrEqual(1);
    expect(data.payment_methods.find((m: { method: string }) => m.method === "cib").total).toBeGreaterThanOrEqual(2500);
  });
});

describe("teacher analytics", () => {
  it("summarises the teacher's own courses and the lesson funnel", async () => {
    const teacher = await createUser(["teacher"]);
    const courseId = await createCourse(teacher.id);
    const l1 = await createLesson(courseId);
    const l2 = await createLesson(courseId);
    await createLesson(courseId, { status: "draft" });
    const a = await createUser(["student"]);
    const b = await createUser(["student"]);
    await enrol(courseId, a.id);
    await enrol(courseId, b.id);
    await complete(a.id, l1, courseId);
    await complete(a.id, l2, courseId);
    await complete(b.id, l1, courseId);

    const { data, error } = await teacher.client.rpc("teacher_analytics", { _days: 7 });
    expect(error).toBeNull();
    expect(data.totals).toMatchObject({ students: 2, new_enrollments: 2, lessons: 3, exams: 0, to_grade: 0 });
    expect(data.courses).toHaveLength(1);
    expect(data.courses[0]).toMatchObject({ id: courseId, lessons: 2, students: 2, finished: 1, avg_progress: 75, new_enrollments: 2 });
    expect(data.series).toHaveLength(7);
    expect(data.series.at(-1)).toMatchObject({ enrollments: 2, lessons: 3 });

    const { data: funnel } = await teacher.client.rpc("course_lesson_funnel", { _course_id: courseId });
    expect(funnel).toHaveLength(2);
    expect(funnel.map((r: { started: number; completed: number }) => [r.started, r.completed])).toEqual([
      [2, 2],
      [1, 1],
    ]);

    // Another teacher sees neither the course in their figures nor its funnel.
    const other = await createUser(["teacher"]);
    const { data: theirs } = await other.client.rpc("teacher_analytics", { _days: 7 });
    expect(theirs.courses).toEqual([]);
    expect((await other.client.rpc("course_lesson_funnel", { _course_id: courseId })).error?.code).toBe("42501");
    const cm = await createUser(["content_manager"]);
    expect((await cm.client.rpc("course_lesson_funnel", { _course_id: courseId })).error).toBeNull();
  });

  it("shows no average progress for a course without students or without published lessons", async () => {
    const teacher = await createUser(["teacher"]);
    const empty = await createCourse(teacher.id);
    await createLesson(empty);
    const noLessons = await createCourse(teacher.id);
    await createLesson(noLessons, { status: "draft" });
    const s = await createUser(["student"]);
    await enrol(noLessons, s.id);

    const { data } = await teacher.client.rpc("teacher_analytics", { _days: 30 });
    const byId = new Map((data.courses as { id: string }[]).map((c) => [c.id, c]));
    expect(byId.get(empty)).toMatchObject({ students: 0, finished: 0, avg_progress: null });
    expect(byId.get(noLessons)).toMatchObject({ lessons: 0, students: 1, finished: 0, avg_progress: null });
  });
});
