import type { MarketRegime, ScanResult } from "./types.js";

export type PresetId = "trending" | "short-term" | "long-term" | "defensive";
export type RuleCheck = { label: string; threshold: string; value: string; pass: boolean | null };
export type Preset = {
  id: PresetId; intent: string; title: string; description: string;
  rules: string[]; match: (row: ScanResult, regime: MarketRegime) => boolean;
  checks: (row: ScanResult, regime: MarketRegime) => RuleCheck[];
};
const n = (v: number | null, d = 2) => v === null || !Number.isFinite(v) ? "not available" : v.toLocaleString("en-IN", { minimumFractionDigits: d, maximumFractionDigits: d });
const cmp = (label: string, value: number | null, threshold: string, pass: boolean | null, d = 2): RuleCheck => ({ label, threshold, value: n(value, d), pass });
const usable = (r: ScanResult) => r.action !== "ERROR" && r.action !== "INSUFFICIENT_DATA";
const trend = (r: ScanResult) => r.lastPrice !== null && r.sma20 !== null && r.sma50 !== null && r.lastPrice > r.sma20 && r.sma20 > r.sma50;

export const scanPresets: Preset[] = [
  {
    id: "trending", intent: "Trending today", title: "Momentum with volume",
    description: "Stocks already moving up today, in an aligned short-term trend, with trading volume above their usual level. A prompt to inspect the chart, not a recommendation.",
    rules: ["Daily change above 0%", "Close above SMA 20, and SMA 20 above SMA 50", "Relative volume at least 1.10×", "RSI(14) between 50 and 70"],
    match: r => usable(r) && (r.changePct ?? -1) > 0 && trend(r) && (r.relativeVolume ?? 0) >= 1.1 && r.rsi14 !== null && r.rsi14 >= 50 && r.rsi14 <= 70,
    checks: r => [
      cmp("Daily change", r.changePct, "above 0%", r.changePct === null ? null : r.changePct > 0),
      { label: "Trend alignment", threshold: "close > SMA 20 > SMA 50", value: `${n(r.lastPrice)} > ${n(r.sma20)} > ${n(r.sma50)}`, pass: [r.lastPrice, r.sma20, r.sma50].some(v => v === null) ? null : trend(r) },
      cmp("Relative volume", r.relativeVolume, "at least 1.10×", r.relativeVolume === null ? null : r.relativeVolume >= 1.1),
      cmp("RSI(14)", r.rsi14, "50 to 70", r.rsi14 === null ? null : r.rsi14 >= 50 && r.rsi14 <= 70, 1)
    ]
  },
  {
    id: "short-term", intent: "Short-term setups", title: "Breakout rules passed",
    description: "The strict daily breakout screen: aligned trend, close beyond the reference level, volume confirmation, momentum in band, and a bullish index regime.",
    rules: ["Scanner status is Triggered", "Close at or above the reference level", "Relative volume at least 1.10×", "RSI(14) between 50 and 70", "Nifty regime is bullish"],
    match: (r, regime) => r.action === "TRIGGERED" && regime === "BULLISH",
    checks: (r, regime) => [
      { label: "Scanner status", threshold: "Triggered", value: r.action, pass: r.action === "TRIGGERED" },
      { label: "Close vs reference level", threshold: "close at or above reference", value: `${n(r.lastPrice)} vs ${n(r.trigger)}`, pass: r.lastPrice === null || r.trigger === null ? null : r.lastPrice >= r.trigger },
      cmp("Relative volume", r.relativeVolume, "at least 1.10×", r.relativeVolume === null ? null : r.relativeVolume >= 1.1),
      cmp("RSI(14)", r.rsi14, "50 to 70", r.rsi14 === null ? null : r.rsi14 >= 50 && r.rsi14 <= 70, 1),
      { label: "Nifty regime", threshold: "Bullish", value: regime, pass: regime === "UNAVAILABLE" ? null : regime === "BULLISH" }
    ]
  },
  {
    id: "long-term", intent: "Long-term quality", title: "Durable uptrend (technical)",
    description: "A technical durability screen only — price and medium-term trend above the 200-day average without stretched momentum. It says nothing about business quality; check fundamentals in Stock research.",
    rules: ["Close above SMA 200", "SMA 50 above SMA 200", "RSI(14) between 45 and 65", "Daily fall no worse than 2%"],
    match: r => usable(r) && r.lastPrice !== null && r.sma200 !== null && r.sma50 !== null && r.lastPrice > r.sma200 && r.sma50 > r.sma200 && r.rsi14 !== null && r.rsi14 >= 45 && r.rsi14 <= 65 && (r.changePct ?? -99) >= -2,
    checks: r => [
      { label: "Close vs SMA 200", threshold: "close above SMA 200", value: `${n(r.lastPrice)} vs ${n(r.sma200)}`, pass: r.lastPrice === null || r.sma200 === null ? null : r.lastPrice > r.sma200 },
      { label: "SMA 50 vs SMA 200", threshold: "SMA 50 above SMA 200", value: `${n(r.sma50)} vs ${n(r.sma200)}`, pass: r.sma50 === null || r.sma200 === null ? null : r.sma50 > r.sma200 },
      cmp("RSI(14)", r.rsi14, "45 to 65", r.rsi14 === null ? null : r.rsi14 >= 45 && r.rsi14 <= 65, 1),
      cmp("Daily change", r.changePct, "no worse than −2%", r.changePct === null ? null : r.changePct >= -2)
    ]
  },
  {
    id: "defensive", intent: "Defensive", title: "Calm above the long trend",
    description: "For cautious days: still above the 200-day average, but with a small daily move, unexcited volume and neutral momentum. Calm is not the same as safe.",
    rules: ["Close above SMA 200", "Daily move within ±1.5%", "Relative volume at most 1.20×", "RSI(14) between 40 and 60"],
    match: r => usable(r) && r.lastPrice !== null && r.sma200 !== null && r.lastPrice > r.sma200 && r.changePct !== null && Math.abs(r.changePct) <= 1.5 && r.relativeVolume !== null && r.relativeVolume <= 1.2 && r.rsi14 !== null && r.rsi14 >= 40 && r.rsi14 <= 60,
    checks: r => [
      { label: "Close vs SMA 200", threshold: "close above SMA 200", value: `${n(r.lastPrice)} vs ${n(r.sma200)}`, pass: r.lastPrice === null || r.sma200 === null ? null : r.lastPrice > r.sma200 },
      cmp("Daily change", r.changePct, "within ±1.5%", r.changePct === null ? null : Math.abs(r.changePct) <= 1.5),
      cmp("Relative volume", r.relativeVolume, "at most 1.20×", r.relativeVolume === null ? null : r.relativeVolume <= 1.2),
      cmp("RSI(14)", r.rsi14, "40 to 60", r.rsi14 === null ? null : r.rsi14 >= 40 && r.rsi14 <= 60, 1)
    ]
  }
];
export const presetById = (id: PresetId) => scanPresets.find(p => p.id === id)!;
export function presetMatches(id: PresetId, results: readonly ScanResult[], regime: MarketRegime) {
  const preset = presetById(id);
  return results.filter(r => preset.match(r, regime));
}
export function whyMatched(id: PresetId, row: ScanResult, regime: MarketRegime) {
  return presetById(id).checks(row, regime);
}

/** Plain-language modify-a-preset chips. */
export type PresetRefinement = "all" | "rules-passed" | "strong-volume";
export function applyRefinement(results: ScanResult[], refinement: PresetRefinement): ScanResult[] {
  if (refinement === "rules-passed") return results.filter(r => r.action === "TRIGGERED");
  if (refinement === "strong-volume") return results.filter(r => r.relativeVolume !== null && r.relativeVolume >= 1.5);
  return results;
}
