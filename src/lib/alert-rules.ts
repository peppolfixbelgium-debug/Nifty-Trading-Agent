import type { MarketRegime, ScanResult } from "./types.js";
import { presetMatches, type PresetId } from "./scan-presets.js";

/** Alert rules evaluated against scan snapshots the app actually loads.
 *  There is no server-side monitoring of personal rules and no email
 *  provider configured, so alerts fire in-app (and via opt-in browser
 *  notifications) when a fresh scan is evaluated. The UI must say so. */
export type AlertRuleKind = "price-crosses-reference" | "preset-enter" | "preset-exit" | "rules-passed" | "unusual-volume";
export interface AlertRule {
  id: string; symbol: string; kind: AlertRuleKind; presetId?: PresetId;
  createdAt: string; enabled: boolean;
}
export interface AlertEvent {
  id: string; ruleId: string; symbol: string; kind: AlertRuleKind;
  message: string; triggeredAt: string; scanAsOf: string | null; read: boolean;
}
/** Last observed truth-value per rule, so only transitions fire. */
export type AlertState = Record<string, boolean>;

export const alertKindLabel: Record<AlertRuleKind, string> = {
  "price-crosses-reference": "Price crosses reference level",
  "preset-enter": "Enters a preset scan",
  "preset-exit": "Leaves a preset scan",
  "rules-passed": "Setup rules pass",
  "unusual-volume": "Unusual volume (2×+)",
};
export const alertKindExplains: Record<AlertRuleKind, string> = {
  "price-crosses-reference": "Fires when the close moves to or above the scanner's reference level. Research arithmetic, not an entry signal.",
  "preset-enter": "Fires when the stock newly passes every rule of the chosen preset.",
  "preset-exit": "Fires when the stock stops passing every rule of the chosen preset.",
  "rules-passed": "Fires when scanner status becomes Triggered.",
  "unusual-volume": "Fires when relative volume reaches at least twice its usual level.",
};

function conditionTrue(rule: AlertRule, row: ScanResult, results: readonly ScanResult[], regime: MarketRegime): boolean | null {
  switch (rule.kind) {
    case "price-crosses-reference":
      return row.lastPrice === null || row.trigger === null ? null : row.lastPrice >= row.trigger;
    case "rules-passed": return row.action === "TRIGGERED";
    case "unusual-volume": return row.relativeVolume === null ? null : row.relativeVolume >= 2;
    case "preset-enter":
    case "preset-exit": {
      if (!rule.presetId) return null;
      const inside = presetMatches(rule.presetId, results, regime).some(r => r.symbol === row.symbol);
      return rule.kind === "preset-enter" ? inside : !inside;
    }
  }
}

const messageFor = (rule: AlertRule, row: ScanResult): string => {
  const sym = row.symbol.replace(".NS", "");
  switch (rule.kind) {
    case "price-crosses-reference": return `${sym}: close ${row.lastPrice?.toFixed(2)} is at or above the reference level ${row.trigger?.toFixed(2)}. Re-check the chart and your thesis; this is not advice.`;
    case "preset-enter": return `${sym} now passes every rule of the ${rule.presetId} preset. Open the scanner to see why it matched.`;
    case "preset-exit": return `${sym} no longer passes every rule of the ${rule.presetId} preset. Open the scanner to see which rule changed.`;
    case "rules-passed": return `${sym}: setup rules passed in the latest scan. Open the chart and re-check reference levels before recording anything.`;
    case "unusual-volume": return `${sym}: trading at ${row.relativeVolume?.toFixed(1)}× its usual volume. Worth a chart look, not a conclusion.`;
  }
};

/** Evaluate rules against a fresh scan. Only false→true transitions fire;
 *  first observation only records state (no alert for pre-existing truth). */
export function evaluateAlerts(
  rules: AlertRule[], results: readonly ScanResult[], regime: MarketRegime,
  previous: AlertState, scanAsOf: string | null, now = new Date(),
): { events: AlertEvent[]; state: AlertState } {
  const state: AlertState = { ...previous };
  const events: AlertEvent[] = [];
  for (const rule of rules) {
    if (!rule.enabled) continue;
    const row = results.find(r => r.symbol.toUpperCase() === rule.symbol.toUpperCase());
    if (!row) continue;
    const truth = conditionTrue(rule, row, results, regime);
    if (truth === null) continue;
    const was = previous[rule.id];
    state[rule.id] = truth;
    if (was === false && truth === true) {
      events.push({
        id: `${rule.id}-${now.getTime()}`, ruleId: rule.id, symbol: row.symbol, kind: rule.kind,
        message: messageFor(rule, row), triggeredAt: now.toISOString(), scanAsOf, read: false,
      });
    }
  }
  return { events, state };
}

export function parseAlertRules(raw: string | null): AlertRule[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const kinds = new Set(Object.keys(alertKindLabel));
    return parsed.flatMap(item => {
      if (!item || typeof item !== "object") return [];
      const r = item as Record<string, unknown>;
      if (typeof r.id !== "string" || typeof r.symbol !== "string" || typeof r.kind !== "string" || !kinds.has(r.kind)) return [];
      return [{
        id: r.id, symbol: r.symbol.toUpperCase(), kind: r.kind as AlertRuleKind,
        presetId: typeof r.presetId === "string" ? r.presetId as PresetId : undefined,
        createdAt: typeof r.createdAt === "string" ? r.createdAt : new Date(0).toISOString(),
        enabled: r.enabled !== false,
      }];
    }).slice(0, 60);
  } catch { return []; }
}
export function parseAlertEvents(raw: string | null): AlertEvent[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((e): e is AlertEvent =>
      !!e && typeof e === "object" && typeof (e as AlertEvent).id === "string"
      && typeof (e as AlertEvent).message === "string").slice(0, 100);
  } catch { return []; }
}
