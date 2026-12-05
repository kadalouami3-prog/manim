import { describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { admin, anon, createUser, sql } from "./helpers";

describe("sign-up trigger", () => {
  it("creates a profile, the student role and the student profile", async () => {
    const email = `signup-${randomUUID().slice(0, 8)}@example.com`;
    const { data, error } = await anon().auth.signUp({
      email,
      password: "Signup-Pass-123",
      options: { data: { full_name: "  أمين  ", level_code: "2AS", stream_code: "M" } },
    });
    expect(error).toBeNull();
    const id = data.user!.id;
    const [row] = await sql<{ full_name: string; roles: string[]; level: string; stream: string }>(
      `select p.full_name, array(select role::text from user_roles where user_id = p.id) roles,
              l.code level, s.code stream
       from profiles p join student_profiles sp on sp.user_id = p.id
       left join levels l on l.id = sp.level_id left join streams s on s.id = sp.stream_id
       where p.id = $1`,
      [id],
    );
    expect(row).toEqual({ full_name: "أمين", roles: ["student"], level: "2AS", stream: "M" });
  });

  it("drops a stream that does not belong to the chosen level", async () => {
    const { data } = await anon().auth.signUp({
      email: `signup-${randomUUID().slice(0, 8)}@example.com`,
      password: "Signup-Pass-123",
      options: { data: { level_code: "1AS", stream_code: "SE" } },
    });
    const [row] = await sql<{ stream_id: string | null }>(
      `select stream_id from student_profiles where user_id = $1`,
      [data.user!.id],
    );
    expect(row.stream_id).toBeNull();
  });

  it("teacher sign-up only creates a pending application, never a role", async () => {
    const { data } = await anon().auth.signUp({
      email: `teacher-${randomUUID().slice(0, 8)}@example.com`,
      password: "Signup-Pass-123",
      options: { data: { account_type: "teacher", role: "super_admin" } },
    });
    const roles = await sql(`select role from user_roles where user_id = $1`, [data.user!.id]);
    const apps = await sql<{ status: string }>(`select status from teacher_applications where user_id = $1`, [data.user!.id]);
    expect(roles).toHaveLength(0);
    expect(apps).toEqual([{ status: "pending" }]);
  });
});

describe("sign-up guards", () => {
  async function setSetting(key: string, value: boolean) {
    await sql(`update platform_settings set value = $2::jsonb where key = $1`, [key, JSON.stringify(value)]);
  }

  it("closing registration blocks public sign-up but not admin-created accounts", async () => {
    await setSetting("registration.open", false);
    try {
      const email = `closed-${randomUUID().slice(0, 8)}@example.com`;
      const { error } = await anon().auth.signUp({ email, password: "Closed-Pass-123" });
      expect(error).not.toBeNull();
      const [row] = await sql<{ n: number }>(`select count(*)::int as n from auth.users where email = $1`, [email]);
      expect(row.n).toBe(0);
      // Accounts created by staff through the server-side admin API still work.
      const staff = await createUser(["student"]);
      expect(staff.id).toBeTruthy();
    } finally {
      await setSetting("registration.open", true);
    }
  });

  it("public sign-up cannot fake the admin flag through user metadata", async () => {
    await setSetting("registration.open", false);
    try {
      const { error } = await anon().auth.signUp({
        email: `fake-${randomUUID().slice(0, 8)}@example.com`,
        password: "Closed-Pass-123",
        options: { data: { created_by_admin: true } },
      });
      expect(error).not.toBeNull();
    } finally {
      await setSetting("registration.open", true);
    }
  });

  it("closing teacher applications blocks teacher sign-up only", async () => {
    await setSetting("teachers.applications_open", false);
    try {
      const teacher = await anon().auth.signUp({
        email: `tclosed-${randomUUID().slice(0, 8)}@example.com`,
        password: "Closed-Pass-123",
        options: { data: { account_type: "teacher", full_name: "أستاذ" } },
      });
      expect(teacher.error).not.toBeNull();
      const student = await anon().auth.signUp({
        email: `sopen-${randomUUID().slice(0, 8)}@example.com`,
        password: "Closed-Pass-123",
        options: { data: { full_name: "تلميذ" } },
      });
      expect(student.error).toBeNull();
    } finally {
      await setSetting("teachers.applications_open", true);
    }
  });
});

describe("role-based access control", () => {
  it("a student cannot grant themselves any role", async () => {
    const s = await createUser(["student"]);
    const { error } = await s.client.from("user_roles").insert({ user_id: s.id, role: "teacher" });
    expect(error).not.toBeNull();
    const { data } = await s.client.rpc("my_roles");
    expect(data).toEqual(["student"]);
  });

  it("a content manager cannot grant super_admin, a super admin can grant teacher", async () => {
    const cm = await createUser(["content_manager"]);
    const sa = await createUser(["super_admin"]);
    const target = await createUser(["student"]);

    const { error: cmError } = await cm.client.from("user_roles").insert({ user_id: target.id, role: "super_admin" });
    expect(cmError).not.toBeNull();

    const { error: saError } = await sa.client.from("user_roles").insert({ user_id: target.id, role: "teacher" });
    expect(saError).toBeNull();
    const audit = await sql(`select 1 from audit_logs where entity_type = 'user_roles' and entity_id = $1 and actor_id = $2`, [
      target.id,
      sa.id,
    ]);
    expect(audit.length).toBeGreaterThan(0);
  });

  it("the last super admin cannot be removed", async () => {
    const [{ count }] = await sql<{ count: string }>(`select count(*) from user_roles where role = 'super_admin'`);
    // Remove all but one super admin through SQL to set up the scenario safely.
    const sa = await createUser(["super_admin"]);
    await sql(`delete from user_roles where role = 'super_admin' and user_id <> $1`, [sa.id]);
    const { error } = await sa.client.from("user_roles").delete().eq("user_id", sa.id).eq("role", "super_admin");
    const remaining = await sql(`select 1 from user_roles where role = 'super_admin'`);
    // PostgREST reports the trigger error; the role must still exist.
    expect(error?.message ?? "").toMatch(/last super admin/i);
    expect(remaining.length).toBe(1);
    expect(Number(count)).toBeGreaterThanOrEqual(0);
  });

  it("suspending an account removes role privileges immediately", async () => {
    const sa = await createUser(["super_admin"]);
    const teacher = await createUser(["teacher"]);
    expect((await teacher.client.rpc("has_role", { _role: "teacher" })).data).toBe(true);

    const { error } = await sa.client.rpc("admin_set_user_status", {
      _user_id: teacher.id,
      _status: "suspended",
      _reason: "test",
    });
    expect(error).toBeNull();
    expect((await teacher.client.rpc("has_role", { _role: "teacher" })).data).toBe(false);
    expect((await teacher.client.rpc("my_permissions")).data).toEqual([]);
  });

  it("users cannot suspend themselves or be suspended by non-admins", async () => {
    const sa = await createUser(["super_admin"]);
    const student = await createUser(["student"]);
    const self = await sa.client.rpc("admin_set_user_status", { _user_id: sa.id, _status: "suspended" });
    expect(self.error?.message).toMatch(/own account/);
    const other = await student.client.rpc("admin_set_user_status", { _user_id: sa.id, _status: "suspended" });
    expect(other.error?.code).toBe("42501");
  });
});

describe("profile privacy", () => {
  it("students see only their own profile; staff with users.view see others", async () => {
    const a = await createUser(["student"]);
    const b = await createUser(["student"]);
    const cm = await createUser(["content_manager"]);

    const { data: asA } = await a.client.from("profiles").select("id").in("id", [a.id, b.id]);
    expect(asA?.map((r) => r.id)).toEqual([a.id]);

    const { data: asCm } = await cm.client.from("profiles").select("id").in("id", [a.id, b.id]);
    expect(asCm).toHaveLength(2);
  });

  it("users can edit safe profile fields but not status or email", async () => {
    const a = await createUser(["student"]);
    const ok = await a.client.from("profiles").update({ full_name: "اسم جديد", wilaya_code: 16 }).eq("id", a.id);
    expect(ok.error).toBeNull();
    const bad = await a.client.from("profiles").update({ status: "suspended" }).eq("id", a.id);
    expect(bad.error?.code).toBe("42501");
    const badEmail = await a.client.from("profiles").update({ email: "x@y.z" }).eq("id", a.id);
    expect(badEmail.error?.code).toBe("42501");
  });

  it("get_public_profiles exposes names but no contact data", async () => {
    const a = await createUser(["student"]);
    const b = await createUser(["student"]);
    const { data } = await a.client.rpc("get_public_profiles", { _ids: [b.id] });
    expect(data).toHaveLength(1);
    expect(Object.keys(data![0]).sort()).toEqual(["avatar_path", "display_name", "id", "is_teacher"]);
  });

  it("anonymous visitors cannot read profiles or audit logs", async () => {
    const { data: p } = await anon().from("profiles").select("id").limit(1);
    expect(p ?? []).toHaveLength(0);
    const s = await createUser(["student"]);
    const { data: logs } = await s.client.from("audit_logs").select("id").limit(1);
    expect(logs).toHaveLength(0);
  });
});

describe("teacher applications", () => {
  it("approval grants the teacher role and creates the public teacher profile", async () => {
    const applicant = await createUser(["student"]);
    await sql(`delete from user_roles where user_id = $1`, [applicant.id]);
    const { data: app, error } = await applicant.client
      .from("teacher_applications")
      .insert({ motivation: "أحب التدريس", years_experience: 5 })
      .select("id")
      .single();
    expect(error).toBeNull();

    const student = await createUser(["student"]);
    const denied = await student.client.rpc("review_teacher_application", { _application_id: app!.id, _approve: true });
    expect(denied.error?.code).toBe("42501");

    const sa = await createUser(["super_admin"]);
    const approved = await sa.client.rpc("review_teacher_application", { _application_id: app!.id, _approve: true });
    expect(approved.error).toBeNull();
    expect((await applicant.client.rpc("my_roles")).data).toEqual(["teacher"]);
    const { data: tp } = await anon().from("teacher_profiles").select("user_id").eq("user_id", applicant.id);
    expect(tp).toHaveLength(1);
  });
});

describe("platform settings", () => {
  it("anonymous users read public settings only; students cannot write", async () => {
    await sql(`insert into platform_settings (key, value, is_public) values ('test.private_flag', 'true', false) on conflict (key) do nothing`);
    const { data } = await anon().from("platform_settings").select("key");
    const keys = (data ?? []).map((r) => r.key);
    expect(keys).toContain("registration.open");
    // Teachers need to know whether publishing goes through review.
    expect(keys).toContain("content.require_review");
    expect(keys).not.toContain("test.private_flag");
    await sql(`delete from platform_settings where key = 'test.private_flag'`);

    const s = await createUser(["student"]);
    const { error } = await s.client.from("platform_settings").update({ value: false }).eq("key", "registration.open");
    // RLS filters the row out: no error, but nothing changes.
    expect(error).toBeNull();
    const [row] = await sql<{ value: boolean }>(`select value from platform_settings where key = 'registration.open'`);
    expect(row.value).toBe(true);
  });
});

describe("rate limiting", () => {
  it("blocks after the configured number of hits per window", async () => {
    const s = await createUser(["student"]);
    const results: boolean[] = [];
    for (let i = 0; i < 4; i++) {
      const { data } = await s.client.rpc("check_rate_limit", { _action: "test.action", _max_hits: 3, _window_seconds: 60 });
      results.push(data as boolean);
    }
    expect(results).toEqual([true, true, true, false]);
  });

  it("the key-based limiter is reserved for server code", async () => {
    const s = await createUser(["student"]);
    const limiterKey = `ip:test-${crypto.randomUUID()}`;
    const { error } = await s.client.rpc("check_rate_limit_key", { _key: limiterKey, _max_hits: 1, _window_seconds: 60 });
    expect(error).not.toBeNull();
    const { data } = await admin.rpc("check_rate_limit_key", { _key: limiterKey, _max_hits: 1, _window_seconds: 60 });
    expect(data).toBe(true);
  });
});

describe("super admin bootstrap", () => {
  it("cannot be called by signed-in users", async () => {
    const s = await createUser(["student"]);
    const { error } = await s.client.rpc("bootstrap_super_admin", { _email: s.email });
    expect(error).not.toBeNull();
  });

  it("works once from the SQL editor (postgres) and refuses when a super admin exists", async () => {
    const target = await createUser(["student"]);
    const { Client } = await import("pg");
    const { DB_URL } = await import("./helpers");
    const db = new Client({ connectionString: DB_URL });
    await db.connect();
    try {
      await db.query("begin");
      // Simulate a brand-new project: no super admin yet (triggers bypassed inside this transaction only).
      await db.query("set local session_replication_role = replica");
      await db.query("delete from public.user_roles where role = 'super_admin'");
      await db.query("set local session_replication_role = origin");
      const { rows } = await db.query("select public.bootstrap_super_admin($1) as id", [target.email.toUpperCase()]);
      expect(rows[0].id).toBe(target.id);
      await expect(db.query("select public.bootstrap_super_admin($1)", [target.email])).rejects.toThrow(/already exists/);
    } finally {
      await db.query("rollback").catch(() => {});
      await db.end();
    }
  });
});

describe("admin role management", () => {
  it("super admins grant the teacher role together with a teacher profile", async () => {
    const sa = await createUser(["super_admin"]);
    const target = await createUser(["student"]);
    const { error } = await sa.client.rpc("admin_set_role", { _user_id: target.id, _role: "teacher", _grant: true });
    expect(error).toBeNull();
    const [row] = await sql<{ n: number }>(
      `select count(*)::int as n from teacher_profiles tp join user_roles ur on ur.user_id = tp.user_id and ur.role = 'teacher' where tp.user_id = $1`,
      [target.id],
    );
    expect(row.n).toBe(1);
    expect((await sa.client.rpc("admin_set_role", { _user_id: target.id, _role: "teacher", _grant: false })).error).toBeNull();
    const roles = await sql<{ role: string }>(`select role from user_roles where user_id = $1`, [target.id]);
    expect(roles.map((r) => r.role)).toEqual(["student"]);
  });

  it("content managers and teachers cannot change roles", async () => {
    const target = await createUser(["student"]);
    for (const role of ["content_manager", "teacher"] as const) {
      const actor = await createUser([role]);
      const { error } = await actor.client.rpc("admin_set_role", { _user_id: target.id, _role: "content_manager", _grant: true });
      expect(error?.message).toMatch(/Not allowed/);
    }
  });

  it("a super admin cannot remove their own super admin role", async () => {
    const sa = await createUser(["super_admin"]);
    const { error } = await sa.client.rpc("admin_set_role", { _user_id: sa.id, _role: "super_admin", _grant: false });
    expect(error?.message).toMatch(/your own/);
  });

  it("role changes are written to the audit log", async () => {
    const sa = await createUser(["super_admin"]);
    const target = await createUser(["student"]);
    await sa.client.rpc("admin_set_role", { _user_id: target.id, _role: "content_manager", _grant: true });
    const logs = await sql<{ actor_id: string }>(
      `select actor_id from audit_logs where entity_type = 'user_roles' and new_data ->> 'user_id' = $1`,
      [target.id],
    );
    expect(logs.some((l) => l.actor_id === sa.id)).toBe(true);
  });
});
