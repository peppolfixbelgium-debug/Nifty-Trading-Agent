import type { ScanResult } from "./types.js";
import type { RuleCheck } from "./scan-presets.js";

/** Plain-language custom scan builder. Conditions are AND-combined;
 *  a missing value is "unknown" and never counts as a pass. */
export type ConditionId =
  | "above-ema20" | "above-ema50" | "ema20-above-ema50"
  | "rsi-50-70" | "rsi-below-40" | "volume-1-5" | "volume-2"
  | "day-up" | "day-up-2" | "day-calm" | "rules-passed" | "above-sma200";

export interface ConditionDef { id: ConditionId; label: string; explains: string; rule: string; }
export const conditionDefs: ConditionDef[] = [
  { id: "above-ema20", label: "Price above EMA 20", explains: "Short-term trend is pointing up: today's close sits above its 20-day exponential average.", rule: "Close above EMA 20" },
  { id: "above-ema50", label: "Price above EMA 50", explains: "Medium-term trend is pointing up: close above the 50-day exponential average.", rule: "Close above EMA 50" },
  { id: "ema20-above-ema50", label: "EMA 20 above EMA 50", explains: "Recent prices are stronger than the medium-term average — trend alignment, not a promise.", rule: "EMA 20 above EMA 50" },
  { id: "above-sma200", label: "Price above SMA 200", explains: "Long-term trend filter: close above the 200-day simple average.", rule: "Close above SMA 200" },
  { id: "rsi-50-70", label: "RSI between 50 and 70", explains: "Momentum is positive but not yet stretched into the usual overbought zone.", rule: "RSI(14) between 50 and 70" },
  { id: "rsi-below-40", label: "RSI below 40", explains: "Momentum is weak or washed out — for pullback research, with extra caution.", rule: "RSI(14) below 40" },
  { id: "volume-1-5", label: "Volume at least 1.5× usual", explains: "Trading activity is at least half again its usual level — someone is paying attention.", rule: "Relative volume at least 1.50×" },
  { id: "volume-2", label: "Volume at least 2× usual", explains: "Unusually heavy trading: at least double the usual volume.", rule: "Relative volume at least 2.00×" },
  { id: "day-up", label: "Up today", explains: "The stock is higher than yesterday's close.", rule: "Daily change above 0%" },
  { id: "day-up-2", label: "Up at least 2% today", explains: "A strong daily move — check for news before treating it as strength.", rule: "Daily change at least 2%" },
  { id: "day-calm", label: "Calm today (within ±1.5%)", explains: "Small daily move — for cautious, low-drama shortlists.", rule: "Daily move within ±1.5%" },
  { id: "rules-passed", label: "Setup rules passed", explains: "The strict scanner status is Triggered: trend, reference level, volume and momentum rules all passed.", rule: "Scanner status is Triggered" },
];
export const conditionById = (id: ConditionId) => conditionDefs.find(c => c.id === id)!;

const n = (v: number | null | undefined, d = 2) =>
  v === null || v === undefined || !Number.isFinite(v) ? "not available"
  : v.toLocaleString("en-IN", { minimumFractionDigits: d, maximumFractionDigits: d });

function check(id: ConditionId, r: ScanResult): RuleCheck {
  const def = conditionById(id);
  const pair = (label: string, a: number | null | undefined, b: number | null | undefined): RuleCheck => ({
    label, threshold: def.rule, value: `${n(a)} vs ${n(b)}`,
    pass: a === null || a === undefined || b === null || b === undefined ? null : a > b,
  });
  const single = (label: string, v: number | null, pass: boolean | null, d = 2): RuleCheck =>
    ({ label, threshold: def.rule, value: n(v, d), pass });
  switch (id) {
    case "above-ema20": return pair(def.label, r.lastPrice, r.ema20);
    case "above-ema50": return pair(def.label, r.lastPrice, r.ema50);
    case "ema20-above-ema50": return pair(def.label, r.ema20, r.ema50);
    case "above-sma200": return pair(def.label, r.lastPrice, r.sma200);
    case "rsi-50-70": return single(def.label, r.rsi14, r.rsi14 === null ? null : r.rsi14 >= 50 && r.rsi14 <= 70, 1);
    case "rsi-below-40": return single(def.label, r.rsi14, r.rsi14 === null ? null : r.rsi14 < 40, 1);
    case "volume-1-5": return single(def.label, r.relativeVolume, r.relativeVolume === null ? null : r.relativeVolume >= 1.5);
    case "volume-2": return single(def.label, r.relativeVolume, r.relativeVolume === null ? null : r.relativeVolume >= 2);
    case "day-up": return single(def.label, r.changePct, r.changePct === null ? null : r.changePct > 0);
    case "day-up-2": return single(def.label, r.changePct, r.changePct === null ? null : r.changePct >= 2);
    case "day-calm": return single(def.label, r.changePct, r.changePct === null ? null : Math.abs(r.changePct) <= 1.5);
    case "rules-passed": return { label: def.label, threshold: def.rule, value: r.action, pass: r.action === "TRIGGERED" };
  }
}

export function customChecks(conditions: ConditionId[], row: ScanResult): RuleCheck[] {
  return conditions.map(id => check(id, row));
}
export function customMatches(conditions: ConditionId[], results: readonly ScanResult[]): ScanResult[] {
  if (!conditions.length) return [];
  return results.filter(r => r.action !== "ERROR" && r.action !== "INSUFFICIENT_DATA"
    && customChecks(conditions, r).every(c => c.pass === true));
}
export function rulesSentence(name: string, conditions: ConditionId[]): string {
  if (!conditions.length) return `${name}: no conditions chosen yet — add at least one condition to see matches.`;
  return `${name} shows stocks where ${conditions.map(id => conditionById(id).rule.toLowerCase()).join(", and ")}. Every condition must pass; a missing value never counts as a pass.`;
}

/** Saved custom scans (browser-local, exportable/importable JSON). */
export interface SavedScan { name: string; conditions: ConditionId[]; savedAt: string; }
const validIds = new Set(conditionDefs.map(c => c.id));
export function parseSavedScans(raw: string | null): SavedScan[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    const list = Array.isArray(parsed) ? parsed : [parsed];
    return list.flatMap(item => {
      if (!item || typeof item !== "object") return [];
      const { name, conditions, savedAt } = item as Record<string, unknown>;
      if (typeof name !== "string" || !name.trim() || !Array.isArray(conditions)) return [];
      const clean = [...new Set(conditions.filter((c): c is ConditionId => typeof c === "string" && validIds.has(c as ConditionId)))];
      if (!clean.length) return [];
      return [{ name: name.trim().slice(0, 60), conditions: clean, savedAt: typeof savedAt === "string" ? savedAt : new Date(0).toISOString() }];
    }).slice(0, 24);
  } catch { return []; }
}
export const serializeSavedScans = (scans: SavedScan[]) => JSON.stringify(scans, null, 2);
