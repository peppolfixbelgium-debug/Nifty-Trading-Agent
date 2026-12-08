import test from "node:test";
import assert from "node:assert/strict";
import { summarizeScheduledScan } from "../src/lib/cron-health.js";
import type { ScanResponse, ScanAction, MarketRegime } from "../src/lib/types.js";

function scan(actions: ScanAction[], regime: MarketRegime = "BULLISH", warnings: string[] = []) {
  return { generatedAt: "2026-12-07T03:00:00Z", market: { regime }, results: actions.map(action => ({ action })), warnings } as ScanResponse;
}
test("successful scheduled research reports usable coverage", () => {
  const summary = summarizeScheduledScan(scan(["WATCH", "AVOID"]));
  assert.equal(summary.ok, true);
  assert.equal(summary.status, "COMPLETE");
  assert.equal(summary.usable, 2);
});
test("partial provider failure is explicitly degraded", () => {
  const summary = summarizeScheduledScan(scan(["WATCH", "ERROR", "INSUFFICIENT_DATA"]));
  assert.equal(summary.status, "DEGRADED");
  assert.equal(summary.errors, 1);
  assert.equal(summary.insufficient, 1);
});
test("missing market context or no usable stocks fails the scheduled scan", () => {
  for (const result of [scan([]), scan(["ERROR"]), scan(["INSUFFICIENT_DATA"]), scan(["WATCH"], "UNAVAILABLE")]) {
    assert.equal(summarizeScheduledScan(result).ok, false);
    assert.equal(summarizeScheduledScan(result).status, "FAILED");
  }
});
test("provider warnings remain visible even when stocks are usable", () => {
  assert.equal(summarizeScheduledScan(scan(["WATCH"], "BULLISH", ["VIX unavailable"])).status, "DEGRADED");
});
