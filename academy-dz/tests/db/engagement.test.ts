import { afterEach, describe, expect, it } from "vitest";
import { createCourse, createLesson, createUser, ids, sql } from "./helpers";

async function lessonWithDuration(seconds: number | null, access: "free" | "premium" = "free") {
  const t = await createUser(["teacher"]);
  const courseId = await createCourse(t.id, { access });
  const lessonId = await createLesson(courseId);
  await sql(`update lessons set duration_seconds = $2 where id = $1`, [lessonId, seconds]);
  return { teacher: t, courseId, lessonId };
}

/** Pretends the previous report was `seconds` ago (watched time is capped by real time). */
async function age(studentId: string, lessonId: string, seconds: number) {
  await sql(
    `alter table lesson_progress disable trigger lesson_progress_set_updated_at;
     update lesson_progress set updated_at = now() - make_interval(secs => ${Number(seconds)})
       where student_id = '${studentId}' and lesson_id = '${lessonId}';
     alter table lesson_progress enable trigger lesson_progress_set_updated_at;`,
  );
}

describe("video progress", () => {
  it("stores the resume position and caps watched time by real time", async () => {
    const { lessonId } = await lessonWithDuration(600);
    const s = await createUser(["student"]);

    const first = await s.client.rpc("save_video_progress", { _lesson_id: lessonId, _position: 30, _watched: 30 });
    expect(first.error).toBeNull();
    expect(first.data).toMatchObject({ position: 30, watched: 30, completed: false });

    // Immediately claiming 500 more seconds is capped (only ~5 s of jitter allowed).
    const forged = await s.client.rpc("save_video_progress", { _lesson_id: lessonId, _position: 590, _watched: 500 });
    expect(forged.data.watched).toBeLessThanOrEqual(37);
    expect(forged.data.position).toBe(590);
    expect(forged.data.completed).toBe(false);

    // Direct writes of watched time are refused.
    const direct = await s.client.from("lesson_progress").update({ watched_seconds: 10000 }).eq("lesson_id", lessonId);
    expect(direct.error).not.toBeNull();
    const { data: row } = await s.client.from("lesson_progress").select("position_seconds, watched_seconds, status").eq("lesson_id", lessonId).single();
    expect(row!.position_seconds).toBe(590);
    expect(row!.watched_seconds).toBeLessThanOrEqual(37);
  });

  it("completes the lesson after 90% watched and awards points once", async () => {
    const { lessonId } = await lessonWithDuration(100);
    const s = await createUser(["student"]);
    await s.client.rpc("save_video_progress", { _lesson_id: lessonId, _position: 50, _watched: 50 });
    await age(s.id, lessonId, 60);
    const done = await s.client.rpc("save_video_progress", { _lesson_id: lessonId, _position: 95, _watched: 45 });
    expect(done.error).toBeNull();
    expect(done.data).toMatchObject({ watched: 95, completed: true, newly_completed: true });

    // A later report keeps it completed and does not award again.
    await age(s.id, lessonId, 10);
    const again = await s.client.rpc("save_video_progress", { _lesson_id: lessonId, _position: 10, _watched: 5 });
    expect(again.data).toMatchObject({ completed: true, newly_completed: false, position: 10 });
    const ledger = await sql(`select reason from points_ledger where user_id = $1 and reason = 'lesson_completed'`, [s.id]);
    expect(ledger).toHaveLength(1);
  });

  it("a lesson without a duration is never completed by watching", async () => {
    const { lessonId } = await lessonWithDuration(null);
    const s = await createUser(["student"]);
    await s.client.rpc("save_video_progress", { _lesson_id: lessonId, _position: 60, _watched: 60 });
    await age(s.id, lessonId, 600);
    const r = await s.client.rpc("save_video_progress", { _lesson_id: lessonId, _position: 9000, _watched: 600 });
    expect(r.data.completed).toBe(false);
  });

  it("refuses lessons the student may not view, and anonymous callers", async () => {
    const { lessonId } = await lessonWithDuration(100, "premium");
    const s = await createUser(["student"]);
    const denied = await s.client.rpc("save_video_progress", { _lesson_id: lessonId, _position: 1, _watched: 1 });
    expect(denied.error?.code).toBe("42501");
    const { anon } = await import("./helpers");
    const anonymous = await anon().rpc("save_video_progress", { _lesson_id: lessonId, _position: 1, _watched: 1 });
    expect(anonymous.error).not.toBeNull();
  });
});

describe("achievements", () => {
  it("lists achievements with progress and notifies exactly once", async () => {
    const { courseId, lessonId } = await lessonWithDuration(null);
    const s = await createUser(["student"]);
    const before = await s.client.rpc("get_my_achievements");
    expect(before.error).toBeNull();
    const first = before.data!.find((a: { code: string }) => a.code === "first_lesson");
    expect(first).toMatchObject({ progress: 0, earned_at: null, threshold: 1 });

    await s.client.from("lesson_progress").insert({ lesson_id: lessonId, course_id: courseId, status: "completed" });

    const after = await s.client.rpc("get_my_achievements");
    const earned = after.data!.find((a: { code: string }) => a.code === "first_lesson");
    expect(earned.earned_at).not.toBeNull();
    expect(earned.progress).toBe(1);
    const lessons10 = after.data!.find((a: { code: string }) => a.code === "lessons_10");
    expect(lessons10).toMatchObject({ progress: 1, earned_at: null });

    const notes = await sql(`select kind from notifications where user_id = $1 and kind = 'achievement'`, [s.id]);
    expect(notes).toHaveLength(1);
  });

  it("passing an exam (any activity) earns the matching achievement", async () => {
    const s = await createUser(["student"]);
    const fakeExam = (await sql<{ id: string }>(`select gen_random_uuid() as id`))[0].id;
    await sql(`select private.award_points($1, 30, 'exam_passed', $2)`, [s.id, fakeExam]);
    const rows = await sql(
      `select a.code from user_achievements ua join achievements a on a.id = ua.achievement_id where ua.user_id = $1`,
      [s.id],
    );
    expect(rows.map((r) => r.code)).toContain("exam_passed_1");
  });
});

describe("weekly challenges", () => {
  // Challenges apply to every student of a level: never leave test ones active.
  afterEach(async () => {
    await sql(`delete from challenges where title like 'تحدي الأسبوع %'`);
  });

  async function challenge(target: number, metric = "lessons_completed", levelId: string | null = null, reward = 25) {
    const [row] = await sql<{ id: string }>(
      `insert into challenges (title, metric, target, reward_points, starts_at, ends_at, level_id)
       values ('تحدي الأسبوع ' || substr(md5(random()::text), 1, 5), $1, $2, $3, now() - interval '1 day', now() + interval '6 days', $4)
       returning id`,
      [metric, target, reward, levelId],
    );
    return row.id;
  }

  it("tracks progress and rewards the student once when the target is reached", async () => {
    const { l3as } = await ids();
    const s = await createUser(["student"]);
    await sql(`update student_profiles set level_id = $2 where user_id = $1`, [s.id, l3as]);
    const id = await challenge(2, "lessons_completed", l3as);

    const t = await createUser(["teacher"]);
    const courseId = await createCourse(t.id);
    const l1 = await createLesson(courseId);
    const l2 = await createLesson(courseId);

    await s.client.from("lesson_progress").insert({ lesson_id: l1, course_id: courseId, status: "completed" });
    let mine = (await s.client.rpc("get_my_challenges")).data!.find((c: { id: string }) => c.id === id);
    expect(mine).toMatchObject({ progress: 1, completed: false, target: 2 });

    await s.client.from("lesson_progress").insert({ lesson_id: l2, course_id: courseId, status: "completed" });
    mine = (await s.client.rpc("get_my_challenges")).data!.find((c: { id: string }) => c.id === id);
    expect(mine).toMatchObject({ progress: 2, completed: true });

    const ledger = await sql(`select points from points_ledger where user_id = $1 and reason = 'challenge_completed' and source_id = $2`, [s.id, id]);
    expect(ledger).toEqual([{ points: 25 }]);
    const notes = await sql(`select link from notifications where user_id = $1 and kind = 'challenge' and data->>'challenge_id' = $2`, [s.id, id]);
    expect(notes).toEqual([{ link: "/dashboard/student/achievements" }]);
  });

  it("only shows challenges of the student's level and hides inactive ones", async () => {
    const { l3as, l4am } = await ids();
    const s = await createUser(["student"]);
    await sql(`update student_profiles set level_id = $2 where user_id = $1`, [s.id, l3as]);
    const other = await challenge(1, "points_earned", l4am);
    const general = await challenge(1, "points_earned", null);
    const inactive = await challenge(1, "points_earned", null);
    await sql(`update challenges set is_active = false where id = $1`, [inactive]);

    const ids_ = ((await s.client.rpc("get_my_challenges")).data ?? []).map((c: { id: string }) => c.id);
    expect(ids_).toContain(general);
    expect(ids_).not.toContain(other);
    expect(ids_).not.toContain(inactive);
  });

  it("students cannot create challenges or completions", async () => {
    const s = await createUser(["student"]);
    const c = await s.client.from("challenges").insert({
      title: "Free points",
      metric: "points_earned",
      target: 1,
      reward_points: 9999,
      starts_at: new Date(Date.now() - 1000).toISOString(),
      ends_at: new Date(Date.now() + 86400000).toISOString(),
    });
    expect(c.error).not.toBeNull();
    const id = await challenge(100);
    const forged = await s.client.from("challenge_completions").insert({ challenge_id: id, user_id: s.id });
    expect(forged.error).not.toBeNull();
  });
});

describe("notifications", () => {
  it("users read and mark only their own notifications", async () => {
    const a = await createUser(["student"]);
    const b = await createUser(["student"]);
    await sql(`insert into notifications (user_id, kind, title, link) values ($1, 'system', 'مرحبا', '/dashboard'), ($2, 'system', 'other', '/dashboard')`, [a.id, b.id]);

    const mine = await a.client.from("notifications").select("id, title").is("read_at", null);
    expect(mine.data!.map((n) => n.title)).toEqual(["مرحبا"]);

    // Marking "all" read only touches the caller's rows.
    const upd = await a.client.from("notifications").update({ read_at: new Date().toISOString() }).is("read_at", null).select("id");
    expect(upd.error).toBeNull();
    expect(upd.data).toHaveLength(1);
    const [bRow] = await sql<{ read_at: string | null }>(`select read_at from notifications where user_id = $1`, [b.id]);
    expect(bRow.read_at).toBeNull();

    // Other columns stay read-only.
    const forged = await a.client.from("notifications").update({ title: "hacked" }).eq("id", mine.data![0].id);
    expect(forged.error).not.toBeNull();
  });
});
