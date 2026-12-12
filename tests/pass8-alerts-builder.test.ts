import assert from "node:assert/strict";
import test from "node:test";
import { evaluateAlerts, parseAlertRules, type AlertRule } from "../src/lib/alert-rules.js";
import { customChecks, customMatches, parseSavedScans, rulesSentence, serializeSavedScans } from "../src/lib/custom-scan.js";
import { exponentialMovingAverage } from "../src/lib/indicators.js";
import type { ScanResult } from "../src/lib/types.js";

const row = (patch: Partial<ScanResult>): ScanResult => ({
  symbol: "RELIANCE.NS", name: "Reliance", action: "WATCH", reason: "", lastPrice: 110, changePct: 1.2,
  sma20: 105, sma50: 100, sma200: 90, ema20: 106, ema50: 101, rsi14: 60, atr14: 3,
  relativeVolume: 1.8, trigger: 112, stop: 105, target: 126, riskReward: 2,
  quantity: 0, positionValueInr: 0, riskBudgetInr: 0, ...patch,
});
const rule = (patch: Partial<AlertRule>): AlertRule => ({
  id: "r1", symbol: "RELIANCE.NS", kind: "price-crosses-reference",
  createdAt: "2026-12-12T00:00:00Z", enabled: true, ...patch,
});

test("EMA is seeded by SMA then smoothed", () => {
  assert.equal(exponentialMovingAverage([1, 2, 3], 5), null);
  const ema = exponentialMovingAverage([10, 10, 10, 10, 20], 5)!;
  assert.ok(ema > 10 && ema < 20);
});

test("alert fires only on false-to-true transition, baseline does not fire", () => {
  const below = [row({ lastPrice: 110 })], above = [row({ lastPrice: 113 })];
  const first = evaluateAlerts([rule({})], above, "BULLISH", {}, "2026-12-12T10:00:00Z");
  assert.equal(first.events.length, 0); // first observation = baseline
  const second = evaluateAlerts([rule({})], below, "BULLISH", first.state, "2026-12-12T11:00:00Z");
  assert.equal(second.events.length, 0);
  const third = evaluateAlerts([rule({})], above, "BULLISH", second.state, "2026-12-12T12:00:00Z");
  assert.equal(third.events.length, 1);
  assert.match(third.events[0].message, /reference level/);
  const fourth = evaluateAlerts([rule({})], above, "BULLISH", third.state, "2026-12-12T13:00:00Z");
  assert.equal(fourth.events.length, 0); // stays true, no repeat
});

test("preset enter/exit and volume alerts; missing data never fires", () => {
  const trending = row({ changePct: 1, relativeVolume: 1.5 });
  const enter = rule({ id: "e", kind: "preset-enter", presetId: "trending" });
  const base = evaluateAlerts([enter], [row({ changePct: -1 })], "BULLISH", {}, null);
  const fired = evaluateAlerts([enter], [trending], "BULLISH", base.state, null);
  assert.equal(fired.events.length, 1);
  const vol = rule({ id: "v", kind: "unusual-volume" });
  const noData = evaluateAlerts([vol], [row({ relativeVolume: null })], "BULLISH", { v: false }, null);
  assert.equal(noData.events.length, 0);
  assert.equal(parseAlertRules("not json").length, 0);
  assert.equal(parseAlertRules(JSON.stringify([{ id: "x", symbol: "tcs.ns", kind: "bogus" }])).length, 0);
});

test("custom scan AND logic, unknown never passes, why-matched values", () => {
  const conditions = ["above-ema20", "rsi-50-70", "volume-1-5"] as const;
  assert.equal(customMatches([...conditions], [row({})]).length, 1);
  assert.equal(customMatches([...conditions], [row({ rsi14: 80 })]).length, 0);
  assert.equal(customMatches([...conditions], [row({ ema20: null })]).length, 0);
  assert.equal(customMatches([], [row({})]).length, 0);
  const checks = customChecks([...conditions], row({ ema20: null }));
  assert.equal(checks[0].pass, null);
  assert.match(rulesSentence("Mine", [...conditions]), /every condition must pass/i);
});

test("saved scan export/import round-trip rejects junk", () => {
  const scans = [{ name: "Mine", conditions: ["above-ema20", "day-up"] as const, savedAt: "2026-12-12T00:00:00Z" }];
  const parsed = parseSavedScans(serializeSavedScans(scans.map(s => ({ ...s, conditions: [...s.conditions] }))));
  assert.equal(parsed.length, 1);
  assert.deepEqual(parsed[0].conditions, ["above-ema20", "day-up"]);
  assert.equal(parseSavedScans('[{"name":"x","conditions":["hack"]}]').length, 0);
  assert.equal(parseSavedScans(null).length, 0);
});
