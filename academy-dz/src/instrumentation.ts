import { checkEnvironment, isProductionDeployment } from "@/lib/env-check";

/**
 * Runs once when a server instance starts: prints the configuration report
 * in the server logs (Vercel → Logs), so a missing or misplaced setting is
 * explained in words instead of surfacing later as a broken page.
 */
export function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const report = checkEnvironment(process.env, { production: isProductionDeployment(process.env) });
  for (const error of report.errors) console.error(`ACADEMY DZ configuration error: ${error}`);
  for (const warning of report.warnings) console.warn(`ACADEMY DZ configuration: ${warning}`);
}
