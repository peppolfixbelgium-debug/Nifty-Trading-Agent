import type { ScanResponse } from "./types.js";

function verifiedDate(value: string | null | undefined): string | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const time = Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value ? value : null;
}

export function summarizeScheduledScan(result: ScanResponse) {
  const errors = result.results.filter(item => item.action === "ERROR").length;
  const insufficient = result.results.filter(item => item.action === "INSUFFICIENT_DATA").length;
  const usableRows = result.results.filter(item => item.action !== "ERROR" && item.action !== "INSUFFICIENT_DATA");
  const usable = usableRows.length;
  const ok = usable > 0 && result.market.regime !== "UNAVAILABLE";

  const indexDate = verifiedDate(result.market.sourceSessionDate);
  const vixDate = verifiedDate(result.market.vixSourceSessionDate);
  const stockDates = usableRows.map(item => verifiedDate(item.sourceSessionDate));
  const observedDates = [indexDate, vixDate, ...stockDates].filter((date): date is string => date !== null);
  const latestObservedDate = observedDates.reduce<string | null>(
    (latest, date) => latest === null || date > latest ? date : latest, null
  );
  const missingStockDates = stockDates.filter(date => date === null).length;
  const olderStockDates = stockDates.filter(date => date !== null && date !== latestObservedDate).length;
  const alignment = new Set(observedDates).size > 1 ? "MIXED"
    : indexDate === null || vixDate === null || usable === 0 || missingStockDates > 0
      ? "INCOMPLETE" : "ALIGNED";

  return {
    ok,
    status: !ok ? "FAILED" : errors || insufficient || result.warnings.length || alignment !== "ALIGNED" ? "DEGRADED" : "COMPLETE",
    generatedAt: result.generatedAt,
    sourceSessions: {
      indexDate, vixDate, latestObservedDate, olderStockDates, missingStockDates, alignment,
      // Agreement is not freshness: the provider can return the same old date for every symbol.
      exchangeFreshness: "UNVERIFIED" as const
    },
    marketRegime: result.market.regime,
    scanned: result.results.length,
    usable,
    errors,
    insufficient,
    warningCount: result.warnings.length
  };
}
