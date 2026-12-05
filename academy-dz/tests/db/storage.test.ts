import { describe, expect, it } from "vitest";
import { createCourse, createUser, sql } from "./helpers";

const png = new Blob([Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])], { type: "image/png" });
const pdf = new Blob(["%PDF-1.4\n%test\n"], { type: "application/pdf" });

describe("storage policies", () => {
  it("users upload avatars only into their own folder", async () => {
    const a = await createUser(["student"]);
    const b = await createUser(["student"]);
    expect((await a.client.storage.from("avatars").upload(`${a.id}/avatar.png`, png)).error).toBeNull();
    expect((await a.client.storage.from("avatars").upload(`${b.id}/avatar.png`, png)).error).not.toBeNull();
  });

  it("mime types and bucket limits are enforced", async () => {
    const a = await createUser(["student"]);
    const res = await a.client.storage.from("avatars").upload(`${a.id}/x.pdf`, pdf);
    expect(res.error).not.toBeNull();
  });

  it("payment receipts are private to the payer and payment staff", async () => {
    const payer = await createUser(["student"]);
    const other = await createUser(["student"]);
    const sa = await createUser(["super_admin"]);
    const path = `${payer.id}/receipt.pdf`;
    expect((await payer.client.storage.from("payment-receipts").upload(path, pdf)).error).toBeNull();
    expect((await payer.client.storage.from("payment-receipts").download(path)).error).toBeNull();
    expect((await other.client.storage.from("payment-receipts").download(path)).error).not.toBeNull();
    expect((await sa.client.storage.from("payment-receipts").download(path)).error).toBeNull();
    // Receipts are immutable evidence: the payer cannot overwrite or delete them.
    const removed = await payer.client.storage.from("payment-receipts").remove([path]);
    expect(removed.data ?? []).toHaveLength(0);
  });

  it("course resources: teacher uploads; access follows the course rules", async () => {
    const teacher = await createUser(["teacher"]);
    const courseId = await createCourse(teacher.id, { access: "premium" });
    const path = `${courseId}/serie-1.pdf`;
    expect((await teacher.client.storage.from("course-resources").upload(path, pdf)).error).toBeNull();
    await sql(
      `insert into resources (course_id, title, kind, storage_path) values ($1, 'سلسلة تمارين', 'pdf', $2)`,
      [courseId, path],
    );

    const s = await createUser(["student"]);
    expect((await s.client.storage.from("course-resources").download(path)).error).not.toBeNull();
    const intruder = await createUser(["teacher"]);
    expect((await intruder.client.storage.from("course-resources").upload(`${courseId}/evil.pdf`, pdf)).error).not.toBeNull();

    await sql(`update resources set is_free_preview = true where storage_path = $1`, [path]);
    expect((await s.client.storage.from("course-resources").download(path)).error).toBeNull();
  });
});
