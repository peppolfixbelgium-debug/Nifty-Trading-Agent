import type { ScanResult } from "./types";
export interface WatchAlert { symbol: string; kind: "rules-passed" | "unusual-volume"; message: string; }
/** In-app alert groundwork: evaluated only against the scan already on screen.
 *  No background delivery exists yet, so the UI must say exactly that. */
export function watchlistAlerts(results: ScanResult[], savedSymbols: string[]): WatchAlert[] {
  const saved = new Set(savedSymbols.map(s => s.toUpperCase()));
  const alerts: WatchAlert[] = [];
  for (const r of results) {
    if (!saved.has(r.symbol.toUpperCase())) continue;
    if (r.action === "TRIGGERED") alerts.push({ symbol: r.symbol, kind: "rules-passed", message: `${r.symbol}: setup rules passed in the latest scan. Open the chart and re-check the reference levels before recording anything.` });
    else if (r.relativeVolume !== null && r.relativeVolume >= 2) alerts.push({ symbol: r.symbol, kind: "unusual-volume", message: `${r.symbol}: trading at ${r.relativeVolume.toFixed(1)}× its usual volume, but setup rules have not passed. Worth a chart look, not a conclusion.` });
  }
  return alerts.sort((a, b) => (a.kind === b.kind ? a.symbol.localeCompare(b.symbol) : a.kind === "rules-passed" ? -1 : 1));
}
