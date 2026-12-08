import type { ScanAction, ScanResult } from "./types.js";

export type ScanFilter = "ALL" | ScanAction;
export const scanFilters: readonly ScanFilter[] = ["ALL", "TRIGGERED", "WATCH", "AVOID", "INSUFFICIENT_DATA", "ERROR"];
const order: Record<ScanAction, number> = { TRIGGERED: 0, WATCH: 1, AVOID: 2, INSUFFICIENT_DATA: 3, ERROR: 4 };

export function filterScanResults(results: readonly ScanResult[], filter: ScanFilter, search: string): ScanResult[] {
  const needle = search.trim().toLowerCase();
  return results.filter(row => filter === "ALL" || row.action === filter)
    .filter(row => !needle || row.symbol.toLowerCase().includes(needle) || row.name.toLowerCase().includes(needle))
    .sort((a, b) => order[a.action] - order[b.action] || (b.relativeVolume ?? -1) - (a.relativeVolume ?? -1));
}

export function scanCoverage(results: readonly ScanResult[]) {
  const counts: Record<ScanFilter, number> = { ALL: results.length, TRIGGERED: 0, WATCH: 0, AVOID: 0, INSUFFICIENT_DATA: 0, ERROR: 0 };
  for (const row of results) counts[row.action]++;
  return { counts, usable: results.length - counts.ERROR - counts.INSUFFICIENT_DATA };
}
