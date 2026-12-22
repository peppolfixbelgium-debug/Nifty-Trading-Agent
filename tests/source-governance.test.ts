import test from "node:test";
import assert from "node:assert/strict";
import { dateRollWarning, delayLabel, istSessionDate, softErrorMessage, toRupees } from "../src/lib/source-governance.js";
import { getMarketChart } from "../src/lib/chart-data.js";

test("delay labels never call delayed/EOD data live", () => {
  assert.match(delayLabel("end-of-day"), /End-of-day/);
  assert.match(delayLabel("delayed-snapshot"), /not live/);
  assert.match(delayLabel("unknown"), /do not treat as live/);
});

test("soft errors are detected even without HTTP failure", () => {
  assert.equal(softErrorMessage({ error: "Invalid symbol" }), "Invalid symbol");
  assert.equal(softErrorMessage({ error: { description: "No data" } }), "No data");
  assert.equal(softErrorMessage({ error: null, result: [1] }), null);
  assert.equal(softErrorMessage(null), null);
});

test("date-roll warning fires only when returned session differs", () => {
  assert.equal(dateRollWarning("2026-12-22", "2026-12-22"), null);
  assert.match(dateRollWarning("2026-12-25", "2026-12-24")!, /roll to the previous trading day/);
  assert.equal(dateRollWarning(null, "2026-12-24"), null);
});

test("lakh/crore conversion is explicit", () => {
  assert.equal(toRupees(1, "lakh"), 100_000);
  assert.equal(toRupees(1, "crore"), 10_000_000);
  assert.throws(() => toRupees(Number.NaN, "crore"));
});

test("IST session date uses Asia/Kolkata boundary", () => {
  // 2026-12-22T19:00Z = 2026-12-23 00:30 IST
  assert.equal(istSessionDate(Date.parse("2026-12-22T19:00:00Z")), "2026-12-23");
});

test("chart response carries provenance and cached flag", async () => {
  const fetcher: typeof fetch = async () => Response.json({
    chart: { result: [{ meta: { symbol: "^NSEI" }, timestamp: [Math.floor(Date.now() / 1000) - 172800], indicators: { quote: [{ open: [100], high: [105], low: [95], close: [102], volume: [2000] }] } }] }
  });
  const first = await getMarketChart("^NSEI", "1Y", true, { fetcher });
  assert.equal(first.provenance.delayClass, "end-of-day");
  assert.equal(first.provenance.priceAdjustment, "unknown");
  assert.equal(first.provenance.corporateActionsChecked, false);
  assert.equal(first.provenance.cached, false);
  assert.ok(first.provenance.sessionEnd);
  const second = await getMarketChart("^NSEI", "1Y", false, { fetcher });
  assert.equal(second.provenance.cached, true);
});

test("chart soft-error payload fails instead of charting empty data", async () => {
  const fetcher: typeof fetch = async () => Response.json({ error: "Symbol delisted" });
  await assert.rejects(() => getMarketChart("^NSEI", "1Y", true, { fetcher }), /delisted/);
});
