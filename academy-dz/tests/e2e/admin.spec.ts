import { expect, test } from "@playwright/test";
import { admin, createAccount, login } from "./helpers";

test.describe("super admin tools", () => {
  test("find a user, grant a role, suspend and reactivate the account", async ({ page }) => {
    const sa = await createAccount(["super_admin"], "المدير");
    const target = await createAccount(["student"], "تلميذ للإدارة");
    await login(page, sa.email);

    await page.goto("/dashboard/admin/users");
    await page.getByPlaceholder("بحث بالاسم أو البريد").fill(target.email);
    await page.getByRole("button", { name: "بحث" }).click();
    await expect(page.getByText("نتيجة واحدة")).toBeVisible();
    await page.getByRole("link", { name: /تلميذ للإدارة/ }).click();
    await expect(page.getByRole("heading", { name: "تلميذ للإدارة" })).toBeVisible();

    // Grant the content manager role.
    await page.getByRole("button", { name: "منح: مدير المحتوى" }).click();
    await expect(page.getByText("تم تحديث الحساب.")).toBeVisible();
    await expect(page.getByRole("button", { name: "سحب: مدير المحتوى" })).toBeVisible();
    const { data: roles } = await admin.from("user_roles").select("role").eq("user_id", target.id);
    expect(roles?.map((r) => r.role).sort()).toEqual(["content_manager", "student"]);

    // Suspend with a reason, then reactivate.
    await page.getByLabel("سبب الإيقاف").fill("مخالفة قواعد الاستعمال");
    await page.getByRole("button", { name: "إيقاف الحساب" }).click();
    await expect(page.getByText(/موقوف منذ .* — مخالفة قواعد الاستعمال/)).toBeVisible();
    const { data: suspended } = await admin.from("profiles").select("status").eq("id", target.id).single();
    expect(suspended?.status).toBe("suspended");
    await page.getByRole("button", { name: "إعادة التفعيل" }).click();
    await expect(page.getByRole("button", { name: "إيقاف الحساب" })).toBeVisible();

    // Every change is in the audit log.
    await page.goto("/dashboard/admin/audit?entity=user_roles");
    await expect(page.getByRole("heading", { name: "سجل العمليات" })).toBeVisible();
    await expect(page.locator("li", { hasText: "الأدوار" }).filter({ hasText: "المدير" }).first()).toBeVisible();
  });

  test("an admin cannot remove their own super admin role or suspend themselves", async ({ page }) => {
    const sa = await createAccount(["super_admin"], "مدير وحيد");
    await login(page, sa.email);
    await page.goto(`/dashboard/admin/users/${sa.id}`);
    await expect(page.getByText("هذا حسابك.")).toBeVisible();
    await expect(page.getByText("لا يمكنك إيقاف حسابك.")).toBeVisible();
    await expect(page.getByRole("button", { name: "إيقاف الحساب" })).toHaveCount(0);
    await page.getByRole("button", { name: "سحب: المدير العام" }).click();
    await expect(page.getByText("لا يمكنك سحب دور المدير العام من حسابك.")).toBeVisible();
    const { data: roles } = await admin.from("user_roles").select("role").eq("user_id", sa.id);
    expect(roles?.map((r) => r.role)).toContain("super_admin");
  });

  test("platform settings are saved to the database", async ({ page }) => {
    const sa = await createAccount(["super_admin"]);
    await login(page, sa.email);
    await page.goto("/dashboard/admin/settings");
    await page.getByLabel("بريد الدعم (يظهر أسفل الموقع)").fill("not-an-email");
    await page.getByRole("button", { name: "حفظ" }).click();
    await expect(page.getByText("أدخل بريدًا إلكترونيًا صحيحًا.").or(page.locator("#supportEmail:invalid"))).toBeVisible();

    await page.getByLabel("بريد الدعم (يظهر أسفل الموقع)").fill("support@example.com");
    await page.getByLabel("تعليمات الدفع بالتحويل (CCP / بريدي موب)").fill("CCP 0000000000 مفتاح 00 — الاسم: ACADEMY DZ");
    await page.getByRole("button", { name: "حفظ" }).click();
    await expect(page.getByText("تم حفظ الإعدادات.")).toBeVisible();
    const { data } = await admin.from("platform_settings").select("key, value").in("key", ["support.contact_email", "payments.bank_transfer_instructions"]);
    const byKey = Object.fromEntries((data ?? []).map((r) => [r.key, r.value]));
    expect(byKey["support.contact_email"]).toBe("support@example.com");
    expect(byKey["payments.bank_transfer_instructions"]).toContain("CCP");

    // Clearing both fields saves them as "not set" (this used to fail), which also restores the defaults.
    await page.getByLabel("بريد الدعم (يظهر أسفل الموقع)").fill("");
    await page.getByLabel("تعليمات الدفع بالتحويل (CCP / بريدي موب)").fill("");
    await page.getByRole("button", { name: "حفظ" }).click();
    const stored = async () => {
      const { data: rows } = await admin.from("platform_settings").select("key, value").in("key", ["support.contact_email", "payments.bank_transfer_instructions"]);
      return (rows ?? []).map((r) => r.value);
    };
    await expect.poll(stored).toEqual(["", ""]);
    await expect(page.getByText("تعذّر حفظ الإعدادات.")).toHaveCount(0);
    await page.goto("/");
    await expect(page.locator('footer a[href^="mailto:"]')).toHaveCount(0);
  });

  test("non-admin staff cannot open user management", async ({ page }) => {
    const cm = await createAccount(["content_manager"]);
    await login(page, cm.email);
    for (const path of ["admin/users", "admin/settings", "admin/audit"]) {
      await page.goto(`/dashboard/${path}`);
      await expect(page).toHaveURL(/\/dashboard\/content$/);
    }
  });
});

test.describe("curriculum editor", () => {
  test("a content manager adds, edits, reorders and deletes chapters", async ({ page }) => {
    const { data: level } = await admin.from("levels").select("id").eq("code", "2AS").single();
    const { data: subject } = await admin.from("subjects").select("id").eq("code", "physics").single();
    await admin.from("chapters").delete().eq("level_id", level!.id).eq("subject_id", subject!.id);

    const cm = await createAccount(["content_manager"]);
    await login(page, cm.email);
    await page.goto("/dashboard/content/curriculum");
    await page.getByLabel("المستوى").selectOption("2AS");
    await page.getByLabel("المادة").selectOption("physics");
    await page.getByRole("button", { name: "عرض" }).click();
    await expect(page).toHaveURL(/level=2AS&subject=physics/);
    await expect(page.getByText("لا توجد فصول لهذه المادة في هذا المستوى بعد.")).toBeVisible();

    for (const title of ["العمل والطاقة", "الظواهر الكهربائية"]) {
      await page.getByRole("button", { name: "إضافة فصل" }).click();
      const dialog = page.getByRole("dialog");
      await dialog.getByLabel("العنوان بالعربية").fill(title);
      await dialog.getByRole("button", { name: "حفظ" }).click();
      await expect(dialog).toHaveCount(0);
      await expect(page.locator("ol li", { hasText: title })).toBeVisible();
    }
    const items = page.locator("ol > li");
    await expect(items.nth(0)).toContainText("العمل والطاقة");

    // Edit: French title, stream restriction, hidden.
    await page.getByRole("button", { name: "تعديل: الظواهر الكهربائية" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("العنوان بالفرنسية").fill("Phénomènes électriques");
    await dialog.locator('input[name="streamIds"]').first().check();
    await dialog.getByLabel("ظاهر للتلاميذ").uncheck();
    await dialog.getByRole("button", { name: "حفظ" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.locator("ol li", { hasText: "الظواهر الكهربائية" }).getByText("مخفي")).toBeVisible();

    // Reorder.
    await page.getByRole("button", { name: "تحريك للأعلى" }).nth(1).click();
    await expect(items.nth(0)).toContainText("الظواهر الكهربائية");
    const { data: rows } = await admin
      .from("chapters")
      .select("title_ar, title_fr, is_published, chapter_streams(stream_id)")
      .eq("level_id", level!.id)
      .eq("subject_id", subject!.id)
      .order("sort_order");
    expect(rows?.map((r) => r.title_ar)).toEqual(["الظواهر الكهربائية", "العمل والطاقة"]);
    expect(rows?.[0].title_fr).toBe("Phénomènes électriques");
    expect(rows?.[0].is_published).toBe(false);
    expect(rows?.[0].chapter_streams).toHaveLength(1);

    // Delete (with confirmation).
    page.once("dialog", (d) => d.accept());
    await page.getByRole("button", { name: "حذف: العمل والطاقة" }).click();
    await expect(page.getByText("تم حذف الفصل.")).toBeVisible();
    await expect(page.locator("ol li", { hasText: "العمل والطاقة" })).toHaveCount(0);

    await admin.from("chapters").delete().eq("level_id", level!.id).eq("subject_id", subject!.id);
  });
});
