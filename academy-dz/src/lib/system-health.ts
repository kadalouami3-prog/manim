import "server-only";
import { checkEnvironment, isProductionDeployment, type EnvReport } from "@/lib/env-check";
import { MIGRATION_COUNT, SCHEMA_VERSION } from "@/lib/generated/schema-version";
import { createClient } from "@/lib/supabase/server";

/** Storage buckets the migrations create; a missing one means migrations were not all applied. */
export const EXPECTED_BUCKETS = ["avatars", "course-covers", "course-resources", "exam-papers", "payment-receipts", "question-images"];

export interface SystemStatus {
  last_migration: string | null;
  migrations: number | null;
  server_version: string;
  database_bytes: number;
  buckets: string[];
  counts: Record<
    "levels" | "subjects" | "chapters" | "published_courses" | "active_plans" | "super_admins" | "teachers" | "students",
    number
  >;
  settings: Record<"registration_open" | "teacher_applications_open" | "support_email" | "bank_transfer", boolean>;
}

/** Where the database stands compared with the migrations this deployment was built with. */
export type SchemaState = "ok" | "behind" | "ahead" | "unknown";

export interface SystemHealth {
  env: EnvReport;
  production: boolean;
  /** Null when the database could not be read (wrong keys, project paused…). */
  status: SystemStatus | null;
  schema: SchemaState;
  expectedSchema: string;
  expectedMigrations: number;
  missingBuckets: string[];
  /** Things that stop the platform from working properly (shown as errors). */
  problems: number;
  /** Things worth fixing that do not break the platform. */
  warnings: number;
}

export function schemaState(lastMigration: string | null | undefined, expected = SCHEMA_VERSION): SchemaState {
  if (!lastMigration) return "unknown";
  if (lastMigration < expected) return "behind";
  if (lastMigration > expected) return "ahead";
  return "ok";
}

/**
 * Live check for the super administrator's "platform status" page and the
 * warning on their overview. Reads names and states only, never secret values;
 * the database function itself refuses everyone but a super administrator.
 */
export async function getSystemHealth(): Promise<SystemHealth> {
  const production = isProductionDeployment(process.env);
  const env = checkEnvironment(process.env, { production });
  let status: SystemStatus | null = null;
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("system_status");
    if (!error && data) status = data as SystemStatus;
  } catch {
    status = null;
  }
  const schema = status ? schemaState(status.last_migration) : "unknown";
  const missingBuckets = status ? EXPECTED_BUCKETS.filter((b) => !status.buckets.includes(b)) : [];
  const problems =
    env.errors.length + (status ? 0 : 1) + (schema === "behind" ? 1 : 0) + (missingBuckets.length ? 1 : 0);
  const warnings = env.warnings.length + (schema === "ahead" ? 1 : 0);
  return {
    env,
    production,
    status,
    schema,
    expectedSchema: SCHEMA_VERSION,
    expectedMigrations: MIGRATION_COUNT,
    missingBuckets,
    problems,
    warnings,
  };
}

/** "20261205100000" → Date (migration versions are UTC timestamps). */
export function migrationDate(version: string): Date | null {
  const m = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})$/.exec(version);
  if (!m) return null;
  const [, y, mo, d, h, mi, s] = m.map(Number);
  return new Date(Date.UTC(y, mo - 1, d, h, mi, s));
}
