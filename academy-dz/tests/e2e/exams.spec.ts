import { expect, test, type Page } from "@playwright/test";
import { admin, createAccount, login } from "./helpers";

/** A published free course owned by the teacher (built through the UI in courses.spec). */
async function createCourse(teacherId: string, title: string) {
  const { data: ids } = await admin.from("levels").select("id").eq("code", "3AS").single();
  const { data: subject } = await admin.from("subjects").select("id").eq("code", "math").single();
  const { data, error } = await admin
    .from("courses")
    .insert({ teacher_id: teacherId, level_id: ids!.id, subject_id: subject!.id, title, status: "published", access_type: "free" })
    .select("id")
    .single();
  if (error) throw error;
  return data.id as string;
}

async function newQuestion(page: Page, examUrl: string, fill: () => Promise<void>) {
  await page.goto(examUrl);
  await page.getByRole("link", { name: "سؤال جديد" }).click();
  await expect(page.getByRole("heading", { name: "سؤال جديد" })).toBeVisible();
  await fill();
  await page.getByRole("button", { name: "حفظ", exact: true }).click();
  // Back on the exam page (returnTo).
  await expect(page).toHaveURL(new RegExp(`${examUrl.replace(/[/]/g, "\\/")}$`));
}

test.describe("exam engine: build, take, grade", () => {
  test.describe.configure({ mode: "serial" });
  test.setTimeout(180_000);

  const suffix = Date.now().toString(36);
  const examTitle = `فرض الدوال ${suffix}`;
  let teacher: { id: string; email: string };
  let student: { id: string; email: string };
  let courseId = "";
  let examUrl = "";

  test.beforeAll(async () => {
    teacher = await createAccount(["teacher"], "الأستاذ كريم");
    student = await createAccount(["student"], "التلميذة أمينة");
    courseId = await createCourse(teacher.id, `تحليل ${suffix}`);
  });

  test("a teacher writes questions, builds an exam and publishes it", async ({ page }) => {
    await login(page, teacher.email);
    await page.goto(`/dashboard/teacher/courses/${courseId}`);
    await page.getByRole("link", { name: "اختبار", exact: true }).click();
    await page.getByLabel("عنوان الاختبار").fill(examTitle);
    await page.getByLabel("المدة (دقائق)").fill("30");
    await page.getByLabel("نسبة النجاح (%)").fill("50");
    await page.getByRole("button", { name: "حفظ", exact: true }).click();
    await expect(page).toHaveURL(/\/exams\/[0-9a-f-]{36}$/);
    examUrl = new URL(page.url()).pathname;

    // 1. Single choice with a formula.
    await newQuestion(page, examUrl, async () => {
      await page.getByLabel("نص السؤال").fill("مشتقة $e^{2x}$ هي:");
      await page.getByLabel("الاقتراح 1").fill("$e^{2x}$");
      await page.getByLabel("الاقتراح 2").fill("$2e^{2x}$");
      await page.getByRole("radio", { name: "صحيحة" }).nth(1).check();
      await page.getByLabel("التصحيح المفصّل").fill("$(e^{u})' = u'e^{u}$");
    });
    // 2. Math expression (any equivalent form is accepted).
    await newQuestion(page, examUrl, async () => {
      await page.getByLabel("نوع السؤال").selectOption({ label: "عبارة رياضية" });
      await page.getByLabel("نص السؤال").fill("انشر $(x+1)^2$");
      await page.getByLabel("العبارة الصحيحة").fill("(x+1)^2");
    });
    // 3. Essay, graded by hand.
    await newQuestion(page, examUrl, async () => {
      await page.getByLabel("نوع السؤال").selectOption({ label: "إجابة مفصّلة (تصحيح يدوي)" });
      await page.getByLabel("نص السؤال").fill("برهن أن الدالة الأسية متزايدة تمامًا.");
    });

    // Add the three questions from the bank.
    for (let i = 0; i < 3; i++) {
      await page.getByRole("button", { name: "إضافة", exact: true }).first().click();
      await expect(page.getByText("تمت إضافة السؤال.").first()).toBeVisible();
    }
    await expect(page.getByText("المجموع: 3 ن")).toBeVisible();

    await page.getByLabel("منشور").check();
    await page.getByRole("button", { name: "حفظ", exact: true }).click();
    await expect(page.getByText("تم حفظ الاختبار.").first()).toBeVisible();
  });

  test("a student takes the timed exam with autosave and sees the corrections", async ({ page }) => {
    await login(page, student.email);
    await page.goto(`/courses/${courseId}`);
    await page.getByRole("link", { name: new RegExp(examTitle) }).click();
    await expect(page.getByRole("heading", { name: examTitle })).toBeVisible();
    await page.getByRole("button", { name: "ابدأ الاختبار" }).click();
    await expect(page).toHaveURL(/\/dashboard\/student\/attempts\/[0-9a-f-]{36}$/);
    const attemptUrl = new URL(page.url()).pathname;
    await expect(page.getByRole("timer")).toBeVisible();

    // The paper never ships the answer key.
    await expect(page.locator("body")).not.toContainText("(e^{u})'");

    for (let i = 0; i < 3; i++) {
      const prompt = await page.locator("#q-title").textContent();
      expect(prompt).toContain(`${i + 1} من 3`);
      const text = (await page.locator("section").first().textContent()) ?? "";
      if (text.includes("مشتقة")) {
        await page.locator('input[type="radio"]').nth(1).check();
      } else if (text.includes("انشر")) {
        await page.locator('input[dir="ltr"].font-mono').fill("x^2 + 2x + 1");
      } else {
        await page.locator("textarea").fill("لأن مشتقتها $e^x > 0$ على $\\mathbb{R}$.");
      }
      await expect(page.getByText("محفوظ", { exact: true })).toBeVisible();
      if (i < 2) await page.getByRole("button", { name: "التالي" }).click();
    }

    // Reloading keeps the answers (they were saved on the server).
    await page.reload();
    await expect(page.getByText("أجبت عن 3 من 3")).toBeVisible();

    await page.getByRole("button", { name: "تسليم" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "تسليم" }).click();
    await expect(page.getByRole("heading", { name: "نتيجتي" })).toBeVisible();
    expect(new URL(page.url()).pathname).toBe(attemptUrl);
    await expect(page.getByText("2 / 3").first()).toBeVisible();
    await expect(page.getByText("سيصحح الأستاذ هذه الإجابة.")).toBeVisible();
    await expect(page.locator(".katex").first()).toBeVisible();
  });

  test("the teacher grades the essay and the student's final score updates", async ({ page, browser }) => {
    await login(page, teacher.email);
    await page.goto(`${examUrl}/results`);
    await expect(page.getByRole("cell", { name: "التلميذة أمينة" })).toBeVisible();
    await page.getByRole("link", { name: "صحّح" }).click();
    await expect(page.getByText("هذه الإجابة تنتظر تصحيحك")).toBeVisible();
    await page.getByRole("button", { name: "كاملة" }).click();
    await page.getByLabel("ملاحظة للتلميذ (اختياري)").fill("برهان سليم");
    await page.getByRole("button", { name: "حفظ العلامة" }).click();
    await expect(page.getByText("تم حفظ العلامة.")).toBeVisible();

    const ctx = await browser.newContext();
    const sp = await ctx.newPage();
    await login(sp, student.email);
    await sp.goto("/dashboard/student/attempts");
    await expect(sp.getByText("3 / 3")).toBeVisible();
    await sp.getByRole("link", { name: new RegExp(examTitle) }).click();
    await expect(sp.getByText("ناجح 🎉")).toBeVisible();
    await expect(sp.getByText("برهان سليم")).toBeVisible();
    await ctx.close();
  });

  test("an exercise unlocks its solution after the student tries it", async ({ page, browser }) => {
    await login(page, teacher.email);
    await page.goto(`/dashboard/teacher/courses/${courseId}`);
    await page.getByRole("link", { name: "تمرين", exact: true }).click();
    await page.getByLabel("عنوان التمرين").fill("نهاية شهيرة");
    await page.getByLabel("نص التمرين").fill("احسب $\\lim_{x \\to 0} \\frac{e^x - 1}{x}$");
    await page.getByLabel("الحل المفصّل خطوة بخطوة").fill("هو العدد المشتق للدالة الأسية عند 0، أي **1**.");
    await page.getByLabel("منشور (ظاهر للتلاميذ في الدورة)").check();
    await page.getByRole("button", { name: "حفظ", exact: true }).click();
    await expect(page).toHaveURL(/\/exercises\/[0-9a-f-]{36}$/);
    const exerciseId = page.url().split("/").pop();

    const ctx = await browser.newContext();
    const sp = await ctx.newPage();
    await login(sp, student.email);
    await sp.goto(`/courses/${courseId}/exercises/${exerciseId}`);
    await expect(sp.getByText("حاول حل التمرين أولًا")).toBeVisible();
    await expect(sp.getByText("العدد المشتق")).toHaveCount(0);
    await sp.getByRole("button", { name: "حاولت حلّه — أرني الحل" }).click();
    await expect(sp.getByText("العدد المشتق")).toBeVisible();
    await sp.getByRole("button", { name: "نجحت في حلّه" }).click();
    await expect(sp.getByText("محلول")).toBeVisible();
    await ctx.close();
  });
});
