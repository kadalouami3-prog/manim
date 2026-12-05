/**
 * Helpers for database security tests. They run against the local
 * Supabase-compatible stack (scripts/db-local.sh up) through the real API,
 * so every assertion exercises PostgREST + Row Level Security exactly as a
 * browser or server would.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { Client as PgClient } from "pg";

function loadLocalEnv(): Record<string, string> {
  const file = readFileSync(join(__dirname, "../../supabase/local/local-stack.env"), "utf8");
  const env: Record<string, string> = {};
  for (const line of file.split("\n")) {
    const m = line.match(/^([A-Z_]+)=(.*)$/);
    if (m) env[m[1]] = m[2];
  }
  return env;
}

const env = loadLocalEnv();
export const API_URL = process.env.TEST_SUPABASE_URL ?? "http://127.0.0.1:54321";
export const ANON_KEY = env.ANON_KEY;
export const SERVICE_KEY = env.SERVICE_ROLE_KEY;
export const DB_URL = `postgresql://postgres:${env.POSTGRES_PASSWORD}@127.0.0.1:54322/postgres`;

const clientOptions = { auth: { persistSession: false, autoRefreshToken: false } } as const;

export const admin = createClient(API_URL, SERVICE_KEY, clientOptions);
export const anon = () => createClient(API_URL, ANON_KEY, clientOptions);

export type Role = "super_admin" | "content_manager" | "teacher" | "student";

export interface TestUser {
  id: string;
  email: string;
  client: SupabaseClient;
}

const PASSWORD = "Test-Password-123";

/** Creates a confirmed user with the given roles and returns a signed-in client. */
export async function createUser(roles: Role[] = ["student"], meta: Record<string, unknown> = {}): Promise<TestUser> {
  const email = `t-${randomUUID().slice(0, 12)}@example.com`;
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password: PASSWORD,
    email_confirm: true,
    app_metadata: { created_by_admin: true },
    user_metadata: { full_name: "Test User", ...meta },
  });
  if (error || !data.user) throw error ?? new Error("createUser failed");
  const id = data.user.id;

  // The sign-up trigger gives everyone the student role; adjust to the request.
  if (!roles.includes("student")) {
    await admin.from("user_roles").delete().eq("user_id", id).eq("role", "student");
  }
  for (const role of roles.filter((r) => r !== "student")) {
    const { error: e } = await admin.from("user_roles").insert({ user_id: id, role });
    if (e) throw e;
    if (role === "teacher") {
      await admin.from("teacher_profiles").insert({ user_id: id, display_name: "Prof Test" });
    }
  }

  const client = createClient(API_URL, ANON_KEY, clientOptions);
  const { error: signInError } = await client.auth.signInWithPassword({ email, password: PASSWORD });
  if (signInError) throw signInError;
  return { id, email, client };
}

/** Runs SQL as the postgres role (for fixtures that clients cannot create). */
export async function sql<T = Record<string, unknown>>(text: string, params: unknown[] = []): Promise<T[]> {
  const pg = new PgClient({ connectionString: DB_URL });
  await pg.connect();
  try {
    const res = await pg.query(text, params);
    return res.rows as T[];
  } finally {
    await pg.end();
  }
}

export async function ids() {
  const [row] = await sql<{ math: string; physics: string; l3as: string; l4am: string; se: string }>(`
    select (select id from subjects where code = 'math') as math,
           (select id from subjects where code = 'physics') as physics,
           (select id from levels where code = '3AS') as l3as,
           (select id from levels where code = '4AM') as l4am,
           (select id from streams where code = 'SE') as se`);
  return row;
}

/** Creates a course owned by `teacherId` directly (bypassing workflow). */
export async function createCourse(
  teacherId: string,
  opts: { status?: string; access?: "free" | "premium"; price?: number | null } = {},
): Promise<string> {
  const { math, l3as } = await ids();
  const [row] = await sql<{ id: string }>(
    `insert into courses (teacher_id, subject_id, level_id, title, status, access_type, price_dzd)
     values ($1, $2, $3, 'Course ' || substr(md5(random()::text), 1, 6), $4, $5, $6) returning id`,
    [teacherId, math, l3as, opts.status ?? "published", opts.access ?? "free", opts.price ?? null],
  );
  return row.id;
}

export async function createLesson(courseId: string, opts: { freePreview?: boolean; status?: string } = {}) {
  const [row] = await sql<{ id: string }>(
    `insert into lessons (course_id, title, status, is_free_preview) values ($1, 'Lesson', $2, $3) returning id`,
    [courseId, opts.status ?? "published", opts.freePreview ?? false],
  );
  await sql(`insert into lesson_contents (lesson_id, body) values ($1, 'Protected body $$x^2$$')`, [row.id]);
  return row.id;
}
