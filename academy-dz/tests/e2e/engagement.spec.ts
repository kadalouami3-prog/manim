import { expect, test, type Page } from "@playwright/test";
import { admin, createAccount, login } from "./helpers";

const VIDEO_ID = "M7lc1UVf-VE";

/**
 * Stands in for the YouTube player: once the page says "listening", it reports
 * a playing video (half a second every half second) through postMessage,
 * exactly as the real iframe API does.
 */
async function fakeYouTube(page: Page) {
  await page.route("https://www.youtube-nocookie.com/**", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><html><body style="background:#000;color:#fff">fake player<script>
        const start = Number(new URLSearchParams(location.search).get("start") || 0);
        let t = start, started = false;
        addEventListener("message", (e) => {
          if (started || !String(e.data).includes("listening")) return;
          started = true;
          parent.postMessage(JSON.stringify({ event: "initialDelivery", info: { currentTime: t, duration: 600 } }), "*");
          setInterval(() => { t += 0.5; parent.postMessage(JSON.stringify({ event: "infoDelivery", info: { currentTime: t } }), "*"); }, 500);
        });
      </script></body></html>`,
    }),
  );
}

async function courseWithVideoLesson(teacherId: string, suffix: string) {
  const { data: level } = await admin.from("levels").select("id").eq("code", "3AS").single();
  const { data: subject } = await admin.from("subjects").select("id").eq("code", "math").single();
  const { data: course, error } = await admin
    .from("courses")
    .insert({ teacher_id: teacherId, level_id: level!.id, subject_id: subject!.id, title: `فيديو ${suffix}`, status: "published", access_type: "free" })
    .select("id")
    .single();
  if (error) throw error;
  const { data: lesson, error: e2 } = await admin
    .from("lessons")
    .insert({ course_id: course.id, title: `درس الفيديو ${suffix}`, status: "published", has_video: true, duration_seconds: 600 })
    .select("id")
    .single();
  if (e2) throw e2;
  await admin.from("lesson_contents").insert({ lesson_id: lesson.id, body: "شرح الدرس", video_provider: "youtube", video_ref: VIDEO_ID });
  return { courseId: course.id as string, lessonId: lesson.id as string };
}

test.describe("phase 6: video, achievements, leaderboard, notifications, challenges", () => {
  test.describe.configure({ mode: "serial" });
  test.setTimeout(120_000);

  const suffix = Date.now().toString(36);
  const challengeTitle = `تحدي ${suffix}`;
  let student: { id: string; email: string };
  let courseId = "";
  let lessonId = "";

  test.beforeAll(async () => {
    const teacher = await createAccount(["teacher"], "الأستاذة سارة");
    student = await createAccount(["student"], "التلميذ ياسين");
    ({ courseId, lessonId } = await courseWithVideoLesson(teacher.id, suffix));
  });

  test.afterAll(async () => {
    await admin.from("challenges").delete().eq("title", challengeTitle);
  });

  test("the lesson video reports progress and resumes where the student stopped", async ({ page }) => {
    await fakeYouTube(page);
    await login(page, student.email);
    await page.goto(`/courses/${courseId}/lessons/${lessonId}`);
    const frame = page.locator(`iframe[src*="${VIDEO_ID}"]`);
    await expect(frame).toHaveAttribute("src", /enablejsapi=1/);
    await expect(frame).not.toHaveAttribute("src", /start=/);

    // The first report is sent after 15 seconds of playback.
    await expect
      .poll(
        async () => {
          const { data } = await admin.from("lesson_progress").select("position_seconds, watched_seconds").eq("student_id", student.id).eq("lesson_id", lessonId).maybeSingle();
          return data?.position_seconds ?? 0;
        },
        { timeout: 30_000, intervals: [1000] },
      )
      .toBeGreaterThanOrEqual(12);
    const { data: saved } = await admin.from("lesson_progress").select("position_seconds, watched_seconds, status").eq("student_id", student.id).eq("lesson_id", lessonId).single();
    expect(saved!.watched_seconds).toBeGreaterThanOrEqual(10);
    expect(saved!.watched_seconds).toBeLessThanOrEqual(25);
    expect(saved!.status).toBe("in_progress");

    await page.reload();
    await expect(page.locator(`iframe[src*="${VIDEO_ID}"]`)).toHaveAttribute("src", /start=\d+/);
    await expect(page.getByText(/يستأنف الفيديو من \d+:\d\d/)).toBeVisible();
    await page.getByRole("button", { name: "ابدأ من البداية" }).click();
    await expect(page.locator(`iframe[src*="${VIDEO_ID}"]`)).not.toHaveAttribute("src", /start=/);

    // The dashboard offers to continue the lesson.
    await page.goto("/dashboard/student");
    await expect(page.getByText("واصل من حيث توقفت")).toBeVisible();
    await page.getByRole("link", { name: new RegExp(`درس الفيديو ${suffix}`) }).click();
    await expect(page).toHaveURL(new RegExp(`/lessons/${lessonId}$`));
  });

  test("completing the lesson earns an achievement, a notification and a rank", async ({ page }) => {
    await fakeYouTube(page);
    await login(page, student.email);
    await page.goto(`/courses/${courseId}/lessons/${lessonId}`);
    await page.getByRole("button", { name: "أنهيت هذا الدرس" }).click();
    await expect(page.locator("article").getByText("درس منجز")).toBeVisible();

    // Bell with one unread notification (the "first step" achievement).
    await page.goto("/dashboard/student");
    const bell = page.getByRole("link", { name: /الإشعارات: 1 غير مقروءة/ });
    await expect(bell).toBeVisible();
    await expect(page.getByText("نشاطك في آخر 7 أيام")).toBeVisible();
    await bell.click();
    await expect(page.getByRole("heading", { name: "الإشعارات", level: 1 })).toBeVisible();
    await page.getByRole("button", { name: /الخطوة الأولى/ }).click();

    // The notification links to the achievements page and is now read.
    await expect(page).toHaveURL(/\/dashboard\/student\/achievements$/);
    await expect(page.getByText("حصلت على 1 من 7 إنجازات.")).toBeVisible();
    await expect(page.locator('li[data-earned="true"]').getByText("الخطوة الأولى")).toBeVisible();
    await expect(page.getByRole("link", { name: /غير مقروءة/ })).toHaveCount(0);

    await page.goto("/dashboard/student/leaderboard?period=all");
    const me = page.locator('li[aria-current="true"]');
    await expect(me).toContainText("التلميذ ياسين");
    await expect(me).toContainText("20");
  });

  test("an administrator creates a weekly challenge that students see", async ({ page, browser }) => {
    const boss = await createAccount(["super_admin"], "المشرف");
    await login(page, boss.email);
    await page.goto("/dashboard/admin/challenges");
    await page.getByLabel("عنوان التحدي").fill(challengeTitle);
    await page.getByLabel("ما يُحتسب").selectOption({ label: "دروس مكتملة" });
    await page.getByLabel("المستوى").selectOption({ label: "السنة الثالثة ثانوي" });
    await page.getByLabel("الهدف").fill("3");
    await page.getByLabel("المكافأة (نقاط)").fill("40");
    // Starts yesterday so that it is running now.
    const yesterday = new Date(Date.now() - 86400000 + 3600000).toISOString().slice(0, 16);
    await page.getByLabel("يبدأ (بتوقيت الجزائر)").fill(yesterday);
    await page.getByRole("button", { name: "إنشاء التحدي" }).click();
    await expect(page.getByText("تم إنشاء التحدي.")).toBeVisible();
    await expect(page.getByRole("listitem").filter({ hasText: challengeTitle }).getByText("جارٍ")).toBeVisible();

    const ctx = await browser.newContext();
    const sp = await ctx.newPage();
    await login(sp, student.email);
    await sp.goto("/dashboard/student/achievements");
    const card = sp.locator("article").filter({ hasText: challengeTitle });
    await expect(card).toBeVisible();
    await expect(card.getByRole("progressbar")).toHaveAttribute("aria-valuemax", "3");
    await ctx.close();
  });
});
