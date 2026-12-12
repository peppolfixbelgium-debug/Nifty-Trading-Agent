import test from "node:test";
import assert from "node:assert/strict";
import { expectedNseCashSession, summarizeNseCashCalendar } from "../src/lib/nse-cash-calendar.js";
import type { ScanResponse } from "../src/lib/types.js";

const start = (day: string, time = "03:00:00") => Date.parse(`${day}T${time}Z`);
function scan(index: string | null, stocks: Array<string | null>, vix?: string) {
  return { market: { regime: "BULLISH", sourceSessionDate: index, vixSourceSessionDate: vix },
    results: stocks.map(sourceSessionDate => ({ action: "WATCH", sourceSessionDate })) } as ScanResponse;
}

test("pre-open cash calendar recognizes live Muhurat and skips closures, weekends and mock sessions", () => {
  for (const [run, expected] of [
    ["2026-11-09", "2026-11-08"], ["2026-11-11", "2026-11-09"], ["2026-11-25", "2026-11-23"],
    ["2026-12-07", "2026-12-04"], ["2026-12-28", "2026-12-24"]
  ] as const) assert.equal(expectedNseCashSession(start(run)), expected);
});

test("calendar fails closed at both coverage bounds and outside the pre-open weekday window", () => {
  for (const [day, time] of [
    ["2026-11-02", "03:00:00"], ["2027-01-01", "03:00:00"], ["2026-11-08", "03:00:00"],
    ["2026-12-28", "02:59:59"], ["2026-12-28", "03:30:00"], ["2026-12-28", "10:05:00"]
  ] as const) assert.equal(expectedNseCashSession(start(day, time)), null);
  assert.equal(expectedNseCashSession(start("2026-12-28", "03:29:59")), "2026-12-24");
});

test("unanimously old cash dates stay stale even when the streams agree", () => {
  const observed = summarizeNseCashCalendar(scan("2026-12-23", ["2026-12-23"]), start("2026-12-28"));
  assert.deepEqual(observed, { status: "STALE", expectedSessionDate: "2026-12-24",
    olderDates: 2, newerDates: 0, missingDates: 0, scope: "NSE_CASH_INDEX_AND_USABLE_STOCKS" });
});

test("mixed, missing and newer cash evidence cannot count as matching; VIX remains independent", () => {
  const t = start("2026-11-09");
  for (const [fixture, status] of [
    [scan("2026-11-08", ["2026-11-08"], "2026-11-06"), "MATCHES_EXPECTED"],
    [scan("2026-11-08", ["2026-11-06"]), "MIXED"],
    [scan("2026-11-08", ["2026-11-31"]), "UNVERIFIED"],
    [scan("2026-11-08", ["2026-11-09"]), "UNVERIFIED"],
    [scan(null, ["2026-11-08"]), "UNVERIFIED"],
    [scan("2026-11-08", []), "UNVERIFIED"]
  ] as const) assert.equal(summarizeNseCashCalendar(fixture, t).status, status);
});
