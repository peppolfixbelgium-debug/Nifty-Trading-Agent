/**
 * Source-governance guards learned from NSE's official MCP servers
 * (vetted 2026-12-22). The MCP data itself is NOT connected here:
 * its terms allow informational/educational personal research only —
 * no commercial products, redistribution, AI training, or trading advice.
 * These pure helpers apply the same discipline to every provider we do use.
 */

export type DelayClass = "end-of-day" | "delayed-snapshot" | "provider-snapshot" | "unknown";

export type SourceProvenance = {
  provider: string;
  delayClass: DelayClass;
  timezone: "Asia/Kolkata";
  /** What the delay label must say in UI. Never "live" for delayed/EOD. */
  delayLabel: string;
  priceAdjustment: "adjusted" | "unadjusted" | "unknown";
  corporateActionsChecked: boolean;
  volumeUnit: string;
  sessionStart: string | null;
  sessionEnd: string | null;
  cached: boolean;
  retrievedAt: string;
};

export function delayLabel(delayClass: DelayClass): string {
  switch (delayClass) {
    case "end-of-day": return "End-of-day, final after market close";
    case "delayed-snapshot": return "Delayed snapshot (1–3 min), not live";
    case "provider-snapshot": return "Provider snapshot, may be delayed — not an exchange live feed";
    default: return "Delay unknown — do not treat as live";
  }
}

/** Soft errors: some providers return HTTP 200 / isError=false with an error key. */
export function softErrorMessage(payload: unknown): string | null {
  if (!payload || typeof payload !== "object") return null;
  const record = payload as Record<string, unknown>;
  for (const key of ["error", "errors"]) {
    const value = record[key];
    if (typeof value === "string" && value.trim()) return value.trim();
    if (value && typeof value === "object") {
      const nested = value as Record<string, unknown>;
      for (const inner of ["message", "description", "detail"]) {
        if (typeof nested[inner] === "string" && (nested[inner] as string).trim()) {
          return (nested[inner] as string).trim();
        }
      }
      if (Object.keys(nested).length) return "Provider returned an error payload.";
    }
    if (Array.isArray(value) && value.length) return "Provider returned an error payload.";
  }
  return null;
}

/**
 * Date-roll guard: holiday/invalid-date requests may silently return the
 * previous/latest trading day. Compare requested vs returned session date.
 */
export function dateRollWarning(requestedDate: string | null, returnedDate: string | null): string | null {
  if (!requestedDate || !returnedDate) return null;
  if (requestedDate === returnedDate) return null;
  return `Requested ${requestedDate} but source returned session ${returnedDate} (holiday/invalid date may roll to the previous trading day).`;
}

/** Explicit Indian unit conversion — never mix lakh/crore silently. */
export function toRupees(value: number, unit: "rupee" | "lakh" | "crore"): number {
  if (!Number.isFinite(value)) throw new Error("Amount must be finite.");
  if (unit === "lakh") return value * 100_000;
  if (unit === "crore") return value * 10_000_000;
  return value;
}

export function unitLabel(unit: "rupee" | "lakh" | "crore"): string {
  return unit === "rupee" ? "₹" : unit === "lakh" ? "₹ lakh" : "₹ crore";
}

/** IST session date (YYYY-MM-DD) for a timestamp. */
export function istSessionDate(timeMs: number): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit"
  }).formatToParts(new Date(timeMs));
  const v = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return `${v.year}-${v.month}-${v.day}`;
}
