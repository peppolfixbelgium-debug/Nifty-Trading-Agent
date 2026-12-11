import type { ScanResponse } from "./types.js";
import { summarizeSourceSessions } from "./scan-source-sessions.js";

export function summarizeScheduledScan(result: ScanResponse) {
  const errors = result.results.filter(item => item.action === "ERROR").length;
  const insufficient = result.results.filter(item => item.action === "INSUFFICIENT_DATA").length;
  const usable = result.results.length - errors - insufficient;
  const ok = usable > 0 && result.market.regime !== "UNAVAILABLE";

  const sourceSessions = summarizeSourceSessions(result);

  return {
    ok,
    status: !ok ? "FAILED" : errors || insufficient || result.warnings.length || sourceSessions.alignment !== "ALIGNED" ? "DEGRADED" : "COMPLETE",
    generatedAt: result.generatedAt,
    sourceSessions,
    marketRegime: result.market.regime,
    scanned: result.results.length,
    usable,
    errors,
    insufficient,
    warningCount: result.warnings.length
  };
}
