import { expect, test } from "@playwright/test";
import { admin, createAccount, login } from "./helpers";

/** A published course with two published lessons, two enrolled students and some progress. */
async function courseWithProgress(teacherId: string, suffix: string) {
  const { data: level } = await admin.from("levels").select("id").eq("code", "3AS").single();
  const { data: subject } = await admin.from("subjects").select("id").eq("code", "math").single();
  const title = `دورة الإحصائيات ${suffix}`;
  const { data: course, error } = await admin
    .from("courses")
    .insert({ teacher_id: teacherId, level_id: level!.id, subject_id: subject!.id, title, status: "published", access_type: "free" })
    .select("id")
    .single();
  if (error) throw error;
  const lessons: string[] = [];
  for (const name of ["الدرس الأول", "الدرس الثاني"]) {
    const { data: lesson, error: e } = await admin
      .from("lessons")
      .insert({ course_id: course.id, title: `${name} ${suffix}`, status: "published" })
      .select("id")
      .single();
    if (e) throw e;
    lessons.push(lesson.id);
  }
  const a = await createAccount(["student"]);
  const b = await createAccount(["student"]);
  for (const s of [a, b]) {
    const { error: e } = await admin.from("enrollments").insert({ course_id: course.id, student_id: s.id, source: "free" });
    if (e) throw e;
  }
  const done = [
    [a.id, lessons[0]],
    [a.id, lessons[1]],
    [b.id, lessons[0]],
  ];
  for (const [studentId, lessonId] of done) {
    const { error: e } = await admin
      .from("lesson_progress")
      .insert({ student_id: studentId, lesson_id: lessonId, course_id: course.id, status: "completed", completed_at: new Date().toISOString() });
    if (e) throw e;
  }
  return { courseId: course.id as string, title };
}

test.describe("phase 8: analytics", () => {
  test("the super admin reads platform figures, switches period and sees revenue", async ({ page }) => {
    const sa = await createAccount(["super_admin"], "المدير");
    await login(page, sa.email);
    await page.goto("/dashboard/admin");
    await page.getByRole("link", { name: "الإحصائيات التفصيلية" }).click();
    await expect(page).toHaveURL(/\/dashboard\/content\/analytics$/);
    await expect(page.getByRole("heading", { level: 1, name: "إحصائيات المنصة" })).toBeVisible();
    await expect(page.getByText("حسابات جديدة")).toBeVisible();
    await expect(page.getByText("المداخيل المؤكدة").first()).toBeVisible();
    await expect(page.getByRole("heading", { name: "التطور اليومي" })).toBeVisible();

    await page.getByRole("link", { name: "آخر 90 يومًا" }).click();
    await expect(page).toHaveURL(/\?days=90$/);
    await expect(page.getByRole("link", { name: "آخر 90 يومًا" })).toHaveAttribute("aria-current", "page");
    await expect(page.getByRole("heading", { name: "التطور الأسبوعي" })).toBeVisible();
    await page.getByText("عرض الأرقام في جدول").click();
    // 13 weekly rows plus the header row.
    await expect(page.locator("details table tr")).toHaveCount(14);
  });

  test("a content manager gets the analytics link but no money figures", async ({ page }) => {
    const cm = await createAccount(["content_manager"]);
    await login(page, cm.email);
    await page.getByRole("navigation").getByRole("link", { name: "الإحصائيات" }).first().click();
    await expect(page).toHaveURL(/\/dashboard\/content\/analytics$/);
    await expect(page.getByText("حسابات جديدة")).toBeVisible();
    await expect(page.getByText("المداخيل المؤكدة")).toHaveCount(0);
  });

  test("a student cannot open the platform analytics", async ({ page }) => {
    const s = await createAccount(["student"]);
    await login(page, s.email);
    await page.goto("/dashboard/content/analytics");
    await expect(page).toHaveURL(/\/dashboard\/student$/);
  });

  test("a teacher sees their courses and the lesson-by-lesson progress", async ({ page }) => {
    const teacher = await createAccount(["teacher"], "الأستاذ كريم");
    const { title } = await courseWithProgress(teacher.id, Date.now().toString(36));
    await login(page, teacher.email);
    await page.getByRole("navigation").getByRole("link", { name: "الإحصائيات" }).first().click();
    await expect(page).toHaveURL(/\/dashboard\/teacher\/analytics$/);
    await expect(page.getByRole("heading", { level: 1, name: "إحصائيات دوراتي" })).toBeVisible();

    const row = page.getByRole("row").filter({ hasText: title });
    // Students, average progress (3 of 4 lessons done = 75%), finished.
    await expect(row.getByRole("cell").nth(1)).toHaveText("2");
    await expect(row.getByRole("cell").nth(2)).toHaveText("75٪");
    await expect(row.getByRole("cell").nth(3)).toHaveText("1");

    await row.getByRole("link", { name: `تفاصيل الدروس: ${title}` }).click();
    await expect(page).toHaveURL(/\?course=/);
    await expect(page.getByText(`التقدم درسًا بدرس: ${title}`).first()).toBeVisible();
    const funnel = page.getByRole("list", { name: `التقدم درسًا بدرس: ${title}` });
    await expect(funnel.getByRole("listitem")).toHaveCount(2);
    await expect(funnel.getByRole("listitem").first()).toContainText("الدرس الأول");
    await expect(funnel.getByRole("listitem").first()).toContainText("2");
  });
});
