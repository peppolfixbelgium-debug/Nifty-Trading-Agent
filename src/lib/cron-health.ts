import type { ScanResponse } from "./types.js";

export function summarizeScheduledScan(result: ScanResponse) {
  const errors = result.results.filter(item => item.action === "ERROR").length;
  const insufficient = result.results.filter(item => item.action === "INSUFFICIENT_DATA").length;
  const usable = result.results.length - errors - insufficient;
  const ok = usable > 0 && result.market.regime !== "UNAVAILABLE";
  return {
    ok,
    status: !ok ? "FAILED" : errors || insufficient || result.warnings.length ? "DEGRADED" : "COMPLETE",
    generatedAt: result.generatedAt,
    marketRegime: result.market.regime,
    scanned: result.results.length,
    usable,
    errors,
    insufficient,
    warningCount: result.warnings.length
  };
}
