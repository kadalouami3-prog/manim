import { expect, test, type Page } from "@playwright/test";
import { admin, createAccount, login } from "./helpers";

/** The fieldset of a question on the exam paper, found by its text. */
const paperQuestion = (page: Page, text: string) => page.locator("fieldset", { hasText: text });

async function addQuestion(page: Page, examId: string, fill: () => Promise<void>) {
  await page.goto(`/dashboard/teacher/exams/${examId}`);
  await page.getByRole("link", { name: "سؤال جديد" }).click();
  await expect(page).toHaveURL(/\/dashboard\/teacher\/questions\/new\?exam=/);
  await fill();
  await page.getByRole("button", { name: "حفظ وإضافة إلى الامتحان" }).click();
  await expect(page).toHaveURL(new RegExp(`/dashboard/teacher/exams/${examId}$`));
}

test.describe("exams: build, take, grade", () => {
  test.describe.configure({ mode: "serial" });
  test.setTimeout(180_000);

  const tag = Date.now().toString(36);
  const title = `فرض الفصل الأول ${tag}`;
  let teacher = { id: "", email: "" };
  let student = { id: "", email: "" };
  let examId = "";
  let attemptUrl = "";

  test("a teacher builds an exam with four kinds of questions and publishes it", async ({ page }) => {
    teacher = await createAccount(["teacher"], "الأستاذ كريم");
    await login(page, teacher.email);
    await page.goto("/dashboard/teacher/exams");
    await page.getByRole("link", { name: "امتحان جديد" }).first().click();

    await page.getByLabel("عنوان الامتحان").fill(title);
    await page.getByLabel("المستوى").selectOption({ label: "السنة الثالثة ثانوي" });
    await page.getByLabel("المادة").selectOption({ label: "الرياضيات" });
    await page.getByLabel("المدة (بالدقائق)").fill("30");
    await page.getByLabel("عندما أنشر النتائج").check();
    await page.getByRole("button", { name: "إنشاء الامتحان" }).click();
    await expect(page).toHaveURL(/\/dashboard\/teacher\/exams\/[0-9a-f-]{36}$/);
    examId = page.url().split("/").pop()!;

    // Publishing an empty exam is refused with a clear message.
    await page.getByRole("button", { name: "نشر الامتحان" }).click();
    await expect(page.getByText("أضف سؤالًا واحدًا على الأقل قبل النشر.")).toBeVisible();

    // 1. Multiple choice (level and subject come from the exam).
    await addQuestion(page, examId, async () => {
      await expect(page.getByLabel("المستوى")).toHaveValue(/[0-9a-f-]{36}/);
      await page.locator("#prompt").fill("ما هي مشتقة الدالة $e^x$؟");
      await page.getByLabel("الاقتراح 1", { exact: true }).fill("$e^x$");
      await page.getByLabel("الاقتراح 2", { exact: true }).fill("$x e^{x-1}$");
      await page.getByLabel("العلامة الافتراضية").fill("2");
    });

    // 2. Numeric answer with a margin of error (physics style).
    await addQuestion(page, examId, async () => {
      await page.getByLabel("نوع السؤال").selectOption("numeric");
      await page.locator("#prompt").fill("أعط قيمة تسارع الجاذبية الأرضية $g$.");
      await page.getByLabel("القيمة الصحيحة").fill("9,81");
      await page.getByLabel("هامش الخطأ المقبول").fill("0,1");
      await page.locator("#unit").fill("m/s²");
      await page.getByLabel("العلامة الافتراضية").fill("3");
    });

    // 3. Math expression: an invalid key is flagged live, any equivalent form is accepted later.
    await addQuestion(page, examId, async () => {
      await page.getByLabel("نوع السؤال").selectOption("math_expression");
      await page.locator("#prompt").fill("بسّط العبارة $2(x+1)$.");
      await page.getByLabel("العبارة الصحيحة").fill("2x+(");
      await expect(page.getByText("تعذّر فهم العبارة. تحقق من الأقواس والرموز.")).toBeVisible();
      await page.getByLabel("العبارة الصحيحة").fill("2*x+2");
      await expect(page.getByText("العبارة مفهومة.")).toBeVisible();
      await page.getByLabel("العلامة الافتراضية").fill("3");
    });

    // 4. Written answer graded by the teacher.
    await addQuestion(page, examId, async () => {
      await page.getByLabel("نوع السؤال").selectOption("essay");
      await page.locator("#prompt").fill("ادرس تغيرات الدالة $f(x)=x^2-2x$.");
      await page.getByLabel("العلامة الافتراضية").fill("4");
    });

    await expect(page.getByText("المجموع: 12 ن · 4 أسئلة")).toBeVisible();
    await page.getByRole("button", { name: "نشر الامتحان" }).click();
    await expect(page.getByText("تم نشر الامتحان.")).toBeVisible();
    await expect(page.getByRole("link", { name: "عرض صفحة الامتحان" })).toBeVisible();
  });

  test("a student takes the exam; answers survive a reload", async ({ page }) => {
    student = await createAccount(["student"], "التلميذة مريم");
    await login(page, student.email);
    await page.goto("/exams");
    await page.getByRole("link", { name: title }).click();
    await expect(page.getByRole("heading", { name: title })).toBeVisible();
    await page.getByRole("button", { name: "ابدأ الامتحان" }).click();
    await expect(page).toHaveURL(new RegExp(`/exams/${examId}/take$`));
    await expect(page.getByRole("timer")).toBeVisible();

    // Answer keys never reach the browser.
    const html = await page.content();
    expect(html).not.toContain("9.81");
    expect(html).not.toContain("2*x+2");

    await paperQuestion(page, "مشتقة الدالة").getByRole("radio").first().check();
    await paperQuestion(page, "تسارع الجاذبية").getByRole("textbox").fill("9,8");
    await paperQuestion(page, "بسّط العبارة").getByRole("textbox").fill("2(x+1)");
    await paperQuestion(page, "ادرس تغيرات").getByRole("textbox").fill("الدالة متناقصة على ]-∞,1] ومتزايدة على [1,+∞[");
    await expect(page.getByText("4 / 4 مُجاب")).toBeVisible();
    await expect(page.getByRole("status").getByText("محفوظ")).toBeVisible({ timeout: 15_000 });

    await page.reload();
    await expect(paperQuestion(page, "تسارع الجاذبية").getByRole("textbox")).toHaveValue("9,8");
    await expect(paperQuestion(page, "بسّط العبارة").getByRole("textbox")).toHaveValue("2(x+1)");
    await expect(paperQuestion(page, "مشتقة الدالة").getByRole("radio").first()).toBeChecked();

    await page.getByRole("button", { name: "تسليم" }).first().click();
    await expect(page.getByText("أجبت على كل الأسئلة.")).toBeVisible();
    await page.getByRole("button", { name: "نعم، سلِّم" }).click();
    await expect(page).toHaveURL(new RegExp(`/exams/${examId}/attempts/[0-9a-f-]{36}$`));
    attemptUrl = new URL(page.url()).pathname;

    // Manual review: no score yet.
    await expect(page.getByText("تم استلام إجاباتك")).toBeVisible();
    await expect(page.getByText("سيُعلمك الأستاذ عند نشر النتائج.")).toBeVisible();
    await expect(page.getByTestId("final-score")).toHaveCount(0);
  });

  test("the teacher grades the written answer and publishes results", async ({ page }) => {
    await login(page, teacher.email);
    await page.goto(`/dashboard/teacher/exams/${examId}/results`);
    await expect(page.getByText("التلميذة مريم")).toBeVisible();

    // Publishing is blocked while a written answer is ungraded.
    await expect(page.getByRole("button", { name: "نشر النتائج" })).toBeDisabled();

    await page.getByRole("link", { name: "صحِّح" }).click();
    await expect(page.getByTestId("attempt-score")).toHaveText("8 / 12");
    await expect(page.getByText("سؤال ينتظر التصحيح")).toBeVisible();
    const essay = page.locator("article").filter({ hasText: "ادرس تغيرات" });
    await essay.getByRole("textbox", { name: /علامة السؤال/ }).fill("3");
    await essay.getByRole("textbox", { name: /ملاحظة على السؤال/ }).fill("دراسة صحيحة، لكن ينقص جدول التغيرات.");
    await essay.getByRole("button", { name: "حفظ العلامة" }).click();
    await expect(page.getByText("تم حفظ العلامة.")).toBeVisible();
    await expect(page.getByTestId("attempt-score")).toHaveText("11 / 12");
    await expect(page.getByText("التصحيح مكتمل")).toBeVisible();

    await page.goto(`/dashboard/teacher/exams/${examId}/results`);
    await page.getByRole("button", { name: "نشر النتائج" }).click();
    await expect(page.getByText(/نُشرت النتائج/)).toBeVisible();
  });

  test("the student sees the corrected paper and earns points", async ({ page }) => {
    await login(page, student.email);
    await page.goto(attemptUrl);
    await expect(page.getByTestId("final-score")).toHaveText("11 / 12");
    await expect(page.getByText(/ناجح — 91[,.]67٪/)).toBeVisible();
    await expect(page.getByText("دراسة صحيحة، لكن ينقص جدول التغيرات.")).toBeVisible();
    await expect(page.getByText("2*x+2")).toBeVisible();

    // A notification was sent, and points were recorded.
    const { data: notes } = await admin.from("notifications").select("kind").eq("user_id", student.id);
    expect(notes?.map((n) => n.kind)).toContain("exam_results");
    const { data: ledger } = await admin.from("points_ledger").select("reason, points").eq("user_id", student.id).eq("source_id", examId);
    expect(ledger?.map((r) => r.reason).sort()).toEqual(["exam_passed", "exam_submitted"]);

    // The dashboard lists the result; the single attempt is used.
    await page.goto("/dashboard/student/exams");
    await expect(page.getByText(title)).toBeVisible();
  });
});

test.describe("exercises: solution after an attempt", () => {
  test.describe.configure({ mode: "serial" });
  test.setTimeout(120_000);

  const title = `نهاية شهيرة ${Date.now().toString(36)}`;
  let exerciseId = "";

  test("a teacher writes and publishes an exercise", async ({ page }) => {
    const teacher = await createAccount(["teacher"], "الأستاذة ليلى");
    await login(page, teacher.email);
    await page.goto("/dashboard/teacher/exercises");
    await page.getByRole("link", { name: "تمرين جديد" }).first().click();
    await page.getByLabel("عنوان التمرين").fill(title);
    await page.getByLabel("المستوى").selectOption({ label: "السنة الثالثة ثانوي" });
    await page.getByLabel("المادة").selectOption({ label: "الرياضيات" });
    await page.locator("#statement").fill("احسب $\\lim_{x \\to 0} \\frac{\\sin x}{x}$.");
    await page.locator("#solution").fill("1. نستعمل العدد المشتق لـ $\\sin$ عند 0.\n2. النهاية تساوي $1$.");
    await page.getByRole("button", { name: "إنشاء التمرين" }).click();
    await expect(page).toHaveURL(/\/dashboard\/teacher\/exercises\/[0-9a-f-]{36}$/);
    exerciseId = page.url().split("/").pop()!;
    await page.getByRole("button", { name: "نشر", exact: true }).click();
    await expect(page.getByText("تم نشر التمرين.")).toBeVisible();
  });

  test("a student unlocks the solution after trying, then marks it solved", async ({ page }) => {
    const student = await createAccount(["student"], "التلميذ أنس");
    await login(page, student.email);
    await page.goto("/exercises");
    await page.getByRole("link", { name: title }).click();
    await expect(page).toHaveURL(new RegExp(`/exercises/${exerciseId}$`));
    await expect(page.locator(".katex").first()).toBeVisible();
    await expect(page.getByText("النهاية تساوي")).toHaveCount(0);

    await page.getByRole("button", { name: "حاولت، أرني الحل" }).click();
    await expect(page.getByText("سُجّلت محاولتك.")).toBeVisible();
    const solution = page.getByTestId("solution");
    await expect(solution).toBeVisible();
    await solution.locator("summary").click();
    await expect(solution.getByText("النهاية تساوي")).toBeVisible();

    await page.getByRole("button", { name: "حللت التمرين" }).click();
    await expect(page.getByText("أحسنت! أُضيفت النقاط إلى رصيدك.")).toBeVisible();
    await expect(page.getByText("محلول", { exact: true })).toBeVisible();
    const { data: ledger } = await admin.from("points_ledger").select("reason").eq("user_id", student.id).eq("source_id", exerciseId);
    expect(ledger?.map((r) => r.reason)).toEqual(["exercise_solved"]);
  });
});
