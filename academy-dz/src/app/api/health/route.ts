import { NextResponse, connection } from "next/server";
import { checkEnvironment, isProductionDeployment } from "@/lib/env-check";
import { SCHEMA_VERSION } from "@/lib/generated/schema-version";
import { createPublicClient } from "@/lib/supabase/public";

/**
 * Public health check for uptime monitors and the post-deployment smoke test.
 * Says only whether the site works; which setting is wrong is shown to the
 * super administrator on the "platform status" page, never here.
 */
export async function GET() {
  await connection();
  const report = checkEnvironment(process.env, { production: isProductionDeployment(process.env) });
  let database: "ok" | "error" = "error";
  try {
    const { error } = await createPublicClient().from("levels").select("id", { head: true, count: "exact" }).limit(1);
    if (!error) database = "ok";
  } catch {
    database = "error";
  }
  const ok = database === "ok" && report.errors.length === 0;
  return NextResponse.json(
    {
      status: ok ? "ok" : "degraded",
      database,
      configuration: report.errors.length ? "incomplete" : "ok",
      version: (process.env.VERCEL_GIT_COMMIT_SHA ?? "local").slice(0, 7),
      schema: SCHEMA_VERSION,
      time: new Date().toISOString(),
    },
    { status: ok ? 200 : 503, headers: { "cache-control": "no-store" } },
  );
}
