import type { ScanResponse } from "./types.js";
import { summarizeSourceSessions, verifiedDate } from "./scan-source-sessions.js";
import { scanCoverage } from "./scan-view.js";
export const ACTIVITY_KEY = "nifty-v2-research-activity-v1";
export const ACTIVITY_LIMIT = 25;
export type Activity = {
  at: string;
  trigger: "navigation" | "manual";
  status: "complete" | "degraded" | "failed";
  total: number;
  usable: number;
  cached: boolean;
  sourceDate?: string | null;
  sourceAlignment?: "ALIGNED" | "MIXED" | "INCOMPLETE";
};
export function recordActivity(response: Pick<ScanResponse, "results" | "warnings" | "cached" | "market"> | null, trigger: Activity["trigger"], at = new Date().toISOString()): Activity {
  const coverage = scanCoverage(response?.results ?? []);
  const sessions = response ? summarizeSourceSessions(response) : null;
  return { at, trigger, status: !response || !coverage.usable || response.market?.regime === "UNAVAILABLE" ? "failed" : coverage.usable < coverage.counts.ALL || response.warnings.length > 0 || sessions?.alignment !== "ALIGNED" ? "degraded" : "complete", total: coverage.counts.ALL, usable: coverage.usable, cached: response?.cached === true, ...(sessions ? {sourceDate:sessions.latestObservedDate,sourceAlignment:sessions.alignment} : {}) };
}
export function appendActivity(history: readonly Activity[], event: Activity): Activity[] {
  return [event, ...history].slice(0, ACTIVITY_LIMIT);
}
export function decodeActivity(raw: string | null): Activity[] {
  try {
    const value: unknown = JSON.parse(raw ?? "[]");
    if (!Array.isArray(value)) return [];
    return value.filter((item): item is Activity => item && typeof item.at === "string" && Number.isFinite(Date.parse(item.at))
      && ["navigation", "manual"].includes(item.trigger) && ["complete", "degraded", "failed"].includes(item.status)
      && Number.isInteger(item.total) && item.total >= 0 && Number.isInteger(item.usable) && item.usable >= 0 && item.usable <= item.total
      && typeof item.cached === "boolean").slice(0, ACTIVITY_LIMIT)
      .map(({at,trigger,status,total,usable,cached,sourceDate,sourceAlignment}) => ({at,trigger,status,total,usable,cached, ...(["ALIGNED","MIXED","INCOMPLETE"].includes(sourceAlignment ?? "") ? {sourceDate:verifiedDate(sourceDate),sourceAlignment} : {})}));
  } catch { return []; }
}

