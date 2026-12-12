export type FreshnessState = "current" | "cached" | "stale" | "unknown" | "unavailable";
export type Freshness = { state: FreshnessState; label: string; detail: string };

const ist = (iso: string) => new Date(iso).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", hour12: false }) + " IST";

/** Honest provenance for a panel. Never claims live: daily-candle data is end-of-day by construction. */
export function describeFreshness(input: {
  source: string; asOf?: string | null; sessionDate?: string | null;
  cached?: boolean; restored?: boolean; unavailable?: boolean; now?: Date;
}): Freshness {
  const { source } = input;
  if (input.unavailable) return { state: "unavailable", label: "Unavailable", detail: `${source} · no data shown` };
  const asOf = input.asOf && Number.isFinite(Date.parse(input.asOf)) ? input.asOf : null;
  if (input.restored) return { state: "stale", label: "Saved snapshot", detail: `${source}${asOf ? ` · saved ${ist(asOf)}` : ""} · refresh before relying on it` };
  if (!asOf && !input.sessionDate) return { state: "unknown", label: "Freshness unknown", detail: `${source} · timestamp not supplied by source` };
  const now = input.now ?? new Date();
  const ageHours = asOf ? (now.getTime() - Date.parse(asOf)) / 3_600_000 : null;
  const session = input.sessionDate ? ` · session ${input.sessionDate}` : "";
  if (input.cached) return { state: "cached", label: "Cached", detail: `${source}${asOf ? ` · retrieved ${ist(asOf)}` : ""}${session} · may lag the latest session` };
  if (ageHours !== null && ageHours > 36) return { state: "stale", label: "Stale", detail: `${source} · as of ${ist(asOf!)}${session} · refresh before relying on it` };
  return { state: "current", label: "Latest available", detail: `${source}${asOf ? ` · as of ${ist(asOf)}` : ""}${session} · daily data, not a live feed` };
}
