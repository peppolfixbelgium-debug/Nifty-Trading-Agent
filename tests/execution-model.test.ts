import test from "node:test";
import assert from "node:assert/strict";
import { resolveDailyExit } from "../src/lib/execution-model.js";

const base = { stop: 95, target: 110, heldSessions: 3, maxHoldingSessions: 20, isLastSession: false };

test("a stop gap fills at the adverse opening price", () => {
  const result = resolveDailyExit({ ...base, candle: { open: 90, high: 96, low: 88, close: 92 } });
  assert.deepEqual(result, { exitPrice: 90, exitReason: "STOP" });
});

test("a target gap is conservatively credited at the limit, not the better open", () => {
  const result = resolveDailyExit({ ...base, candle: { open: 115, high: 118, low: 112, close: 117 } });
  assert.deepEqual(result, { exitPrice: 110, exitReason: "TARGET" });
});

test("an OHLC bar touching both stop and target assumes the adverse stop first", () => {
  const result = resolveDailyExit({ ...base, candle: { open: 100, high: 112, low: 93, close: 105 } });
  assert.deepEqual(result, { exitPrice: 95, exitReason: "STOP" });
});

test("a normal target touch fills at the target limit", () => {
  const result = resolveDailyExit({ ...base, candle: { open: 100, high: 111, low: 98, close: 108 } });
  assert.deepEqual(result, { exitPrice: 110, exitReason: "TARGET" });
});

test("time and end-of-data exits use the completed close", () => {
  assert.deepEqual(
    resolveDailyExit({ ...base, heldSessions: 20, candle: { open: 100, high: 108, low: 98, close: 104 } }),
    { exitPrice: 104, exitReason: "TIME_EXIT" }
  );
  assert.deepEqual(
    resolveDailyExit({ ...base, isLastSession: true, candle: { open: 100, high: 108, low: 98, close: 104 } }),
    { exitPrice: 104, exitReason: "END_OF_DATA" }
  );
});

test("malformed OHLC bars fail closed", () => {
  assert.equal(resolveDailyExit({ ...base, candle: { open: 100, high: 90, low: 95, close: 99 } }), null);
});
