import { describe, expect, it } from "vitest";
import { MIGRATION_COUNT, SCHEMA_VERSION } from "@/lib/generated/schema-version";
import { migrationDate, schemaState } from "@/lib/system-health";
import { readdirSync } from "node:fs";
import { join } from "node:path";

describe("platform status helpers", () => {
  it("compares the database with the migrations the code was built with", () => {
    expect(schemaState(SCHEMA_VERSION)).toBe("ok");
    expect(schemaState("20200101000000")).toBe("behind");
    expect(schemaState("29991231235959")).toBe("ahead");
    expect(schemaState(null)).toBe("unknown");
  });

  it("reads migration versions as UTC dates", () => {
    expect(migrationDate("20261205100000")?.toISOString()).toBe("2026-12-05T10:00:00.000Z");
    expect(migrationDate("nope")).toBeNull();
  });

  it("the generated schema version matches the migration files", () => {
    const files = readdirSync(join(__dirname, "../../supabase/migrations")).filter((f) => f.endsWith(".sql")).sort();
    expect(SCHEMA_VERSION).toBe(files.at(-1)!.split("_")[0]);
    expect(MIGRATION_COUNT).toBe(files.length);
  });
});
