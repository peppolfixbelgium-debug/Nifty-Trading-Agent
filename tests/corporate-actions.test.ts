import test from "node:test";
import assert from "node:assert/strict";
import { adjustCandlesForCorporateActions, type CorporateActionEvent } from "../src/lib/corporate-actions.js";
import type { Candle } from "../src/lib/types.js";

const candles: Candle[] = [
  { time: Date.parse("2024-01-01T12:00:00Z"), open: 100, high: 110, low: 90, close: 105, volume: 1000 },
  { time: Date.parse("2024-01-10T12:00:00Z"), open: 50, high: 55, low: 45, close: 52, volume: 2000 }
];
const source = {
  title: "Official corporate action notice",
  url: "https://www.nseindia.com/corporates/corporateActions",
  publishedDate: "2024-01-02",
  sha256: "a".repeat(64)
};
function event(overrides: Partial<CorporateActionEvent> = {}): CorporateActionEvent {
  return {
    eventId: "EV-1", symbol: "ABC", type: "SPLIT", exDate: "2024-01-10",
    newShares: 2, oldShares: 1, source, ...overrides
  };
}

test("adjusts pre-ex-date OHLC and volume for a split, leaving ex-date candles untouched", () => {
  const result = adjustCandlesForCorporateActions("ABC", candles, [event()]);
  assert.equal(result.status, "PASS");
  assert.deepEqual(result.candles.map((c) => [c.open, c.high, c.low, c.close, c.volume]), [
    [50, 55, 45, 52.5, 2000],
    [50, 55, 45, 52, 2000]
  ]);
});

test("handles a bonus ratio and keeps dividend cash separate from OHLC", () => {
  const bonus = event({ eventId: "BONUS", type: "BONUS", newShares: 3, oldShares: 2 });
  const dividend = event({ eventId: "DIV", type: "DIVIDEND", newShares: 1, oldShares: 1, cashPerShare: 4 });
  const result = adjustCandlesForCorporateActions("ABC", candles, [bonus, dividend]);
  assert.equal(result.status, "PASS");
  assert.equal(result.candles[0]?.close, 70);
  assert.equal(result.candles[0]?.volume, 1500);
  assert.equal(result.dividendEvents.length, 1);
  assert.equal(result.candles[0]?.close, 70);
});

test("rejects unverified or malformed events and applies no partial adjustments", () => {
  const result = adjustCandlesForCorporateActions("ABC", candles, [
    event({ source: { ...source, url: "https://example.com/action" } })
  ]);
  assert.equal(result.status, "FAIL");
  assert.deepEqual(result.candles, candles);
  assert.ok(result.issues.some((issue) => issue.code === "INVALID_SOURCE"));
});

test("rejects duplicate event IDs and conflicting same-day same-type events", () => {
  const result = adjustCandlesForCorporateActions("ABC", candles, [
    event(), event({ eventId: "EV-1" })
  ]);
  assert.equal(result.status, "FAIL");
  assert.ok(result.issues.some((issue) => issue.code === "DUPLICATE_EVENT"));
  assert.ok(result.issues.some((issue) => issue.code === "CONFLICTING_EVENTS"));
});

test("rejects unsorted candles instead of producing misleading adjusted history", () => {
  const result = adjustCandlesForCorporateActions("ABC", [...candles].reverse(), [event()]);
  assert.equal(result.status, "FAIL");
  assert.ok(result.issues.some((issue) => issue.code === "UNSORTED_CANDLES"));
});
