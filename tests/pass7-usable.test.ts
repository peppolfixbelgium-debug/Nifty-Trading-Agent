import assert from "node:assert/strict";
import test from "node:test";
import { presetMatches, whyMatched } from "../src/lib/scan-presets.js";
import { toCsv, csvFilename } from "../src/lib/csv-export.js";
import { describeFreshness } from "../src/lib/freshness.js";
import type { ScanResult } from "../src/lib/types.js";

const row = (patch: Partial<ScanResult>): ScanResult => ({
  symbol: "TEST.NS", name: "Test Ltd", action: "WATCH", reason: "fixture",
  lastPrice: 120, changePct: 1.2, sma20: 110, sma50: 100, sma200: 90,
  rsi14: 58, atr14: 3, relativeVolume: 1.4, trigger: 118, stop: 113.5,
  target: 127, riskReward: 2, quantity: 10, positionValueInr: 1180, riskBudgetInr: 65,
  sourceSessionDate: "2026-12-11", ...patch
});

test("presets match by intent with exact rules", () => {
  assert.equal(presetMatches("trending", [row({})], "MIXED").length, 1);
  assert.equal(presetMatches("trending", [row({ relativeVolume: 0.8 })], "MIXED").length, 0);
  assert.equal(presetMatches("short-term", [row({ action: "TRIGGERED" })], "BULLISH").length, 1);
  assert.equal(presetMatches("short-term", [row({ action: "TRIGGERED" })], "BEARISH").length, 0);
  assert.equal(presetMatches("long-term", [row({ rsi14: 55 })], "MIXED").length, 1);
  assert.equal(presetMatches("defensive", [row({ changePct: 0.4, relativeVolume: 0.9, rsi14: 52 })], "MIXED").length, 1);
  assert.equal(presetMatches("defensive", [row({})], "MIXED").length, 0);
  assert.equal(presetMatches("trending", [row({ action: "ERROR" })], "BULLISH").length, 0);
});

test("why-matched reports values against thresholds, unknown when missing", () => {
  const checks = whyMatched("trending", row({ relativeVolume: null }), "MIXED");
  const volume = checks.find(c => c.label === "Relative volume")!;
  assert.equal(volume.pass, null);
  assert.equal(volume.value, "not available");
  assert.ok(checks.every(c => c.threshold.length > 0));
});

test("csv escapes quotes, commas, newlines and formulas", () => {
  const csv = toCsv(["symbol", "note"], [["ABC", 'a,"b"\nc'], ["=SUM(A1)", null]]);
  assert.ok(csv.includes('"ABC","a,""b""\nc"'));
  assert.ok(csv.includes('"\'=SUM(A1)",""'));
  assert.ok(csv.endsWith("\r\n"));
  assert.equal(csvFilename("watchlist", new Date("2026-12-12T00:00:00Z")), "nifty-intelligence-watchlist-2026-12-12.csv");
});

test("freshness never claims live and labels stale/cached/unknown", () => {
  const now = new Date("2026-12-12T06:00:00Z");
  assert.equal(describeFreshness({ source: "Yahoo daily candles", asOf: "2026-12-12T05:00:00Z", now }).state, "current");
  assert.match(describeFreshness({ source: "Yahoo daily candles", asOf: "2026-12-12T05:00:00Z", now }).detail, /not a live feed/);
  assert.equal(describeFreshness({ source: "Yahoo", asOf: "2026-12-09T05:00:00Z", now }).state, "stale");
  assert.equal(describeFreshness({ source: "Yahoo", asOf: "2026-12-12T05:00:00Z", cached: true, now }).state, "cached");
  assert.equal(describeFreshness({ source: "Yahoo", restored: true, asOf: "2026-12-12T05:00:00Z", now }).state, "stale");
  assert.equal(describeFreshness({ source: "Yahoo", now }).state, "unknown");
  assert.equal(describeFreshness({ source: "Options feed", unavailable: true, now }).state, "unavailable");
});

import { watchlistAlerts } from "../src/lib/alerts.js";
import { applyRefinement } from "../src/lib/scan-presets.js";
test("watchlist alerts only flag saved stocks, rules-passed first", () => {
  const rows = [row({ symbol: "AAA", action: "TRIGGERED" }), row({ symbol: "BBB", action: "WATCH", relativeVolume: 2.4 }), row({ symbol: "CCC", action: "TRIGGERED" })];
  const alerts = watchlistAlerts(rows, ["AAA", "BBB"]);
  assert.deepEqual(alerts.map(a => a.symbol), ["AAA", "BBB"]);
  assert.equal(alerts[0].kind, "rules-passed");
  assert.equal(watchlistAlerts(rows, []).length, 0);
});
test("refinement chips filter matches in plain language", () => {
  const rows = [row({ action: "TRIGGERED", relativeVolume: 1.1 }), row({ action: "WATCH", relativeVolume: 1.8 }), row({ action: "WATCH", relativeVolume: null })];
  assert.equal(applyRefinement(rows, "rules-passed").length, 1);
  assert.equal(applyRefinement(rows, "strong-volume").length, 1);
  assert.equal(applyRefinement(rows, "all").length, 3);
});
