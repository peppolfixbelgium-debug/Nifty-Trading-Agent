import type { ScanResponse } from "./types.js";

export function verifiedDate(value: unknown): string | null {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const time = Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value ? value : null;
}

export function summarizeSourceSessions(result: Pick<ScanResponse, "market" | "results">) {
  const usableRows = result.results.filter(item => item.action !== "ERROR" && item.action !== "INSUFFICIENT_DATA");
  const indexDate = verifiedDate(result.market?.sourceSessionDate);
  const vixDate = verifiedDate(result.market?.vixSourceSessionDate);
  const stockDates = usableRows.map(item => verifiedDate(item.sourceSessionDate));
  const observedDates = [indexDate, vixDate, ...stockDates].filter((date): date is string => date !== null);
  const latestObservedDate = observedDates.reduce<string | null>(
    (latest, date) => latest === null || date > latest ? date : latest, null
  );
  const missingStockDates = stockDates.filter(date => date === null).length;
  const olderStockDates = stockDates.filter(date => date !== null && date !== latestObservedDate).length;
  const alignment: "MIXED" | "INCOMPLETE" | "ALIGNED" = new Set(observedDates).size > 1 ? "MIXED"
    : indexDate === null || vixDate === null || usableRows.length === 0 || missingStockDates > 0
      ? "INCOMPLETE" : "ALIGNED";

  return {
    indexDate, vixDate, latestObservedDate, olderStockDates, missingStockDates, alignment,
    // Agreement is not freshness: the provider can return the same old date for every symbol.
    exchangeFreshness: "UNVERIFIED" as const
  };
}

export function sourceDateLabel(value: unknown): string {
  const date = verifiedDate(value);
  return date ? new Date(date + "T00:00:00Z").toLocaleDateString("en-GB", {timeZone:"UTC",day:"numeric",month:"short",year:"numeric"}) : "Unknown";
}
