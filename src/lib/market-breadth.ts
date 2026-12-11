import type { ScanResult } from "./types.js";
export function dailyChange(row: ScanResult): number | null {
  return row.action === "ERROR" || row.action === "INSUFFICIENT_DATA" || row.changePct === null || !Number.isFinite(row.changePct) ? null : row.changePct;
}
export function marketBreadth(rows: readonly ScanResult[]) {
  const counts = { advances: 0, declines: 0, unchanged: 0, unavailable: 0 };
  for (const row of rows) {
    const change = dailyChange(row);
    if (change === null) counts.unavailable++;
    else if (change > 0) counts.advances++;
    else if (change < 0) counts.declines++;
    else counts.unchanged++;
  }
  return {...counts, total: rows.length, observed: rows.length - counts.unavailable};
}
export function freshnessLabel(generatedAt: string, cached: boolean, now = Date.now()) {
  const timestamp = Date.parse(generatedAt);
  if (!Number.isFinite(timestamp) || timestamp > now) return "Snapshot age unknown";
  const minutes = Math.floor((now - timestamp) / 60000);
  const age = minutes < 1 ? "under a minute" : minutes < 60 ? minutes + " min" : minutes < 1440 ? Math.floor(minutes / 60) + " hr" : Math.floor(minutes / 1440) + " days";
  return (cached ? "Cached snapshot" : "Snapshot") + " · " + age + " old";
}
