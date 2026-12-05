import { expect, test } from "@playwright/test";
import { admin, createAccount, login } from "./helpers";

const PDF = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n");

test.describe("courses: build, review, learn", () => {
  test.describe.configure({ mode: "serial" });
  test.setTimeout(120_000);

  const title = `الدوال الأسية ${Date.now().toString(36)}`;
  let courseId = "";

  test("a teacher builds a course and submits it for review", async ({ page }) => {
    const teacher = await createAccount(["teacher"], "الأستاذة سعاد");
    await login(page, teacher.email);
    await page.goto("/dashboard/teacher/courses");
    await page.getByRole("link", { name: "دورة جديدة" }).click();

    await page.getByLabel("عنوان الدورة").fill(title);
    await page.getByLabel("المستوى").selectOption({ label: "السنة الثالثة ثانوي" });
    await page.getByLabel("المادة").selectOption({ label: "الرياضيات" });
    await page.getByLabel("وصف الدورة").fill("دراسة الدالة $x \\mapsto e^x$ وخواصها.");
    await page.getByRole("button", { name: "إنشاء الدورة" }).click();
    await expect(page).toHaveURL(/\/dashboard\/teacher\/courses\/[0-9a-f-]{36}$/);
    courseId = page.url().split("/").pop()!;

    // Outline: one section, two lessons.
    await page.getByRole("button", { name: "إضافة قسم" }).click();
    await page.getByPlaceholder("عنوان القسم").fill("الدالة الأسية النيبيرية");
    await page.getByRole("button", { name: "إضافة", exact: true }).click();
    await expect(page.getByRole("heading", { name: "الدالة الأسية النيبيرية" })).toBeVisible();

    await page.getByRole("button", { name: "إضافة درس" }).first().click();
    await page.getByPlaceholder("عنوان الدرس").fill("تعريف الدالة الأسية");
    await page.getByRole("button", { name: "إضافة", exact: true }).click();
    await expect(page).toHaveURL(/\/lessons\/[0-9a-f-]{36}$/);

    // Lesson editor: LaTeX with live preview, video, publish, free preview.
    await page.getByLabel("محتوى الدرس").fill("## تعريف\n\nنرمز لها بـ $\\exp$ وتحقق:\n\n$$e^{x+y}=e^x e^y$$");
    await expect(page.locator(".rich-text .katex-display")).toBeVisible();
    await page.getByLabel("رابط الفيديو").fill("https://youtu.be/dQw4w9WgXcQ");
    await page.getByLabel("منشور (ظاهر للتلاميذ عند نشر الدورة)").check();
    await page.getByLabel("معاينة مجانية").check();
    await page.getByRole("button", { name: "حفظ", exact: true }).click();
    await expect(page.getByText("تم حفظ الدرس.")).toBeVisible();

    // An invalid video link is refused with a clear message.
    await page.getByLabel("رابط الفيديو").fill("https://evil.example/video");
    await page.getByRole("button", { name: "حفظ", exact: true }).click();
    await expect(page.getByText("رابط فيديو غير مدعوم.").first()).toBeVisible();
    await page.getByLabel("رابط الفيديو").fill("https://youtu.be/dQw4w9WgXcQ");
    await page.getByRole("button", { name: "حفظ", exact: true }).click();
    await expect(page.getByText("تم حفظ الدرس.").first()).toBeVisible();

    // Attach a PDF (uploaded by the browser to protected storage).
    await page.getByTestId("resource-file").setInputFiles({ name: "ملخص الدرس.pdf", mimeType: "application/pdf", buffer: PDF });
    await expect(page.getByText("تمت إضافة الملف.")).toBeVisible();
    await expect(page.getByRole("link", { name: "ملخص الدرس" })).toBeVisible();

    // Second lesson.
    await page.goto(`/dashboard/teacher/courses/${courseId}`);
    await page.getByRole("button", { name: "إضافة درس" }).first().click();
    await page.getByPlaceholder("عنوان الدرس").fill("خواص الدالة الأسية");
    await page.getByRole("button", { name: "إضافة", exact: true }).click();
    await expect(page).toHaveURL(/\/lessons\//);
    await page.getByLabel("محتوى الدرس").fill("الدالة الأسية متزايدة تمامًا على $\\mathbb{R}$.");
    await page.getByLabel("منشور (ظاهر للتلاميذ عند نشر الدورة)").check();
    await page.getByRole("button", { name: "حفظ", exact: true }).click();
    await expect(page.getByText("تم حفظ الدرس.")).toBeVisible();

    // The teacher cannot publish alone: submit for review.
    await page.goto(`/dashboard/teacher/courses/${courseId}`);
    await expect(page.locator("ol li")).toHaveCount(2);
    await page.getByLabel("رسالة إلى المراجع (اختياري)").fill("الدورة جاهزة للمراجعة");
    await page.getByRole("button", { name: "إرسال للمراجعة" }).click();
    await expect(page.getByText("أُرسلت الدورة للمراجعة.")).toBeVisible();
    await expect(page.getByText("قيد المراجعة").first()).toBeVisible();

    // Not visible in the public catalogue yet.
    const { data: visible } = await admin.from("courses").select("status").eq("id", courseId).single();
    expect(visible?.status).toBe("pending_review");
  });

  test("a content manager previews and approves it", async ({ page }) => {
    const cm = await createAccount(["content_manager"], "مدير المحتوى");
    await login(page, cm.email);
    await page.goto("/dashboard/content/reviews");
    const card = page.locator("li", { hasText: title });
    await expect(card.getByText("الدورة جاهزة للمراجعة")).toBeVisible();

    // Rejecting without a note is refused.
    await card.getByRole("button", { name: "طلب تعديلات" }).click();
    await expect(page.getByText("اكتب ملاحظة توضح التعديلات المطلوبة.")).toBeVisible();

    await card.getByRole("button", { name: "موافقة ونشر" }).click();
    await expect(page.getByText("تم نشر الدورة.")).toBeVisible();
    await expect(page.locator("li", { hasText: title })).toHaveCount(0);

    const { data: notes } = await admin.from("notifications").select("kind").eq("kind", "course_approved").eq("link", `/dashboard/teacher/courses/${courseId}`);
    expect(notes).toHaveLength(1);
  });

  test("a student finds it, enrols, learns and earns points", async ({ page }) => {
    const student = await createAccount(["student"], "التلميذ أمين");
    await login(page, student.email);

    await page.goto("/courses");
    await page.getByRole("searchbox", { name: "ابحث عن دورة" }).fill(title.split(" ").slice(0, 2).join(" ").replace("الأسية", "الاسي"));
    await page.getByRole("button", { name: "عرض" }).click();
    await page.getByRole("link", { name: new RegExp(title) }).click();
    await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await expect(page.getByText("الدالة الأسية النيبيرية")).toBeVisible();

    await page.getByRole("button", { name: "ابدأ الدورة" }).click();
    await expect(page.getByText("تم تسجيلك في الدورة.")).toBeVisible();
    await expect(page).toHaveURL(/\/lessons\//);
    await expect(page.getByRole("heading", { level: 1, name: "تعريف الدالة الأسية" })).toBeVisible();
    await expect(page.locator("article .katex-display")).toBeVisible();
    await expect(page.locator('iframe[src^="https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ"]')).toHaveCount(1);

    // The attached file opens through a short-lived signed link.
    const fileLink = page.getByRole("link", { name: /ملخص الدرس/ });
    const href = await fileLink.getAttribute("href");
    const res = await page.request.get(href!, { maxRedirects: 0 });
    expect(res.status()).toBe(302);
    expect(res.headers()["location"]).toContain("/storage/v1/object/sign/course-resources/");

    await page.getByRole("button", { name: "أنهيت هذا الدرس" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "خواص الدالة الأسية" })).toBeVisible();
    await page.getByRole("button", { name: "أنهيت هذا الدرس" }).click();
    await expect(page.getByText("درس منجز").first()).toBeVisible();

    await page.goto("/dashboard/student/courses");
    await expect(page.locator("li", { hasText: title }).getByText("2 / 2 دروس")).toBeVisible();

    const { data: points } = await admin.from("points_ledger").select("points").eq("user_id", student.id).eq("reason", "lesson_completed");
    expect(points).toHaveLength(2);
  });

  test("premium content stays locked for visitors except free previews", async ({ page }) => {
    await admin.from("courses").update({ access_type: "premium" }).eq("id", courseId);
    const { data: lessons } = await admin.from("lessons").select("id, is_free_preview").eq("course_id", courseId);
    const preview = lessons!.find((l) => l.is_free_preview)!;
    const locked = lessons!.find((l) => !l.is_free_preview)!;

    await page.goto(`/courses/${courseId}/lessons/${locked.id}`);
    await expect(page.getByRole("heading", { name: "هذا الدرس مقفل" })).toBeVisible();
    await expect(page.locator("article .katex")).toHaveCount(0);

    await page.goto(`/courses/${courseId}/lessons/${preview.id}`);
    await expect(page.locator("article .katex-display")).toBeVisible();

    // Direct API access to the protected content is refused by RLS.
    const { createClient } = await import("@supabase/supabase-js");
    const { readFileSync } = await import("node:fs");
    const anonKey = readFileSync("supabase/local/local-stack.env", "utf8").match(/^ANON_KEY=(.*)$/m)![1];
    const anon = createClient("http://127.0.0.1:54321", anonKey, { auth: { persistSession: false } });
    const { data: content } = await anon.from("lesson_contents").select("body").eq("lesson_id", locked.id);
    expect(content).toEqual([]);

    await admin.from("courses").update({ access_type: "free" }).eq("id", courseId);
  });
});
