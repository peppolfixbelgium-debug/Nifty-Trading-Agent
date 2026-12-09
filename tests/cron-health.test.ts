import test from "node:test";
import assert from "node:assert/strict";
import handler from "../api/cron.js";
import type { ApiRequest, ApiResponse } from "../src/lib/api-types.js";
import { summarizeScheduledScan } from "../src/lib/cron-health.js";
import type { ScanResponse, ScanAction, MarketRegime } from "../src/lib/types.js";
import { UNIVERSE } from "../src/lib/universe.js";

function scan(actions: ScanAction[], regime: MarketRegime = "BULLISH", warnings: string[] = []) {
  return {
    generatedAt: "2026-12-07T03:00:00Z",
    market: { regime, sourceSessionDate: "2026-12-04", vixSourceSessionDate: "2026-12-04" },
    results: actions.map(action => ({ action, sourceSessionDate: "2026-12-04" })),
    warnings
  } as ScanResponse;
}
test("aligned research coverage separates retrieval time from source dates", () => {
  const summary = summarizeScheduledScan(scan(["WATCH", "AVOID"]));
  assert.equal(summary.ok, true);
  assert.equal(summary.status, "COMPLETE");
  assert.equal(summary.usable, 2);
  assert.equal(summary.generatedAt, "2026-12-07T03:00:00Z");
  assert.deepEqual(summary.sourceSessions, {
    indexDate: "2026-12-04",
    vixDate: "2026-12-04",
    latestObservedDate: "2026-12-04",
    olderStockDates: 0,
    missingStockDates: 0,
    alignment: "ALIGNED",
    exchangeFreshness: "UNVERIFIED"
  });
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
test("mixed dates degrade coverage even with a usable index and stocks", () => {
  const fixture = scan(["WATCH", "AVOID"]);
  fixture.results[0]!.sourceSessionDate = "2026-12-03";
  const summary = summarizeScheduledScan(fixture);
  assert.equal(summary.ok, true);
  assert.equal(summary.status, "DEGRADED");
  assert.equal(summary.sourceSessions.alignment, "MIXED");
  assert.equal(summary.sourceSessions.latestObservedDate, "2026-12-04");
  assert.equal(summary.sourceSessions.olderStockDates, 1);
});
test("missing or invalid session evidence is not reported as aligned or fresh", () => {
  const fixture = scan(["WATCH"]);
  fixture.market.sourceSessionDate = null;
  fixture.market.vixSourceSessionDate = "2026-11-31";
  fixture.results[0]!.sourceSessionDate = null;
  const summary = summarizeScheduledScan(fixture);
  assert.equal(summary.status, "DEGRADED");
  assert.deepEqual(summary.sourceSessions, {
    indexDate: null,
    vixDate: null,
    latestObservedDate: null,
    olderStockDates: 0,
    missingStockDates: 1,
    alignment: "INCOMPLETE",
    exchangeFreshness: "UNVERIFIED"
  });
});
test("authorized cron entry point reports the daily candles selected by a synthetic scan", async (t) => {
  t.mock.method(Date, "now", () => Date.UTC(2026, 11, 3, 3));
  t.mock.method(globalThis, "fetch", async (url: URL) => {
    const symbol = decodeURIComponent(new URL(url).pathname.split("/").at(-1)!);
    const latest = Date.UTC(2026, 11, symbol === UNIVERSE[0]!.symbol ? 1 : 2, 10);
    const close = Array.from({ length: 220 }, (_, i) => 100 + i * 0.1);
    const timestamp = close.map((_, i) => (latest - (219 - i) * 86_400_000) / 1000);
    // A same-day partial candle must not become the observed source session.
    timestamp.push(Date.UTC(2026, 11, 3, 2) / 1000);
    close.push(999);
    return Response.json({ chart: { result: [{ timestamp, indicators: { quote: [{
      open: close, close, high: close.map(n => n + 1), low: close.map(n => n - 1), volume: close.map(() => 100)
    }] } }] } });
  });
  const originalSecret = process.env.CRON_SECRET;
  process.env.CRON_SECRET = "fixture-secret";
  try {
    let code = 0;
    let summary: (ReturnType<typeof summarizeScheduledScan> & { cashCalendarFreshness?: { status: string; expectedSessionDate: string | null } }) | undefined;
    const headers: Record<string, string> = {};
    const res = {
      setHeader(name: string, value: string) { headers[name] = value; return this; },
      status(status: number) { code = status; return this; },
      json(body: typeof summary) { summary = body; return this; }
    } as unknown as ApiResponse;
    await handler({ method: "GET", headers: { authorization: "Bearer fixture-secret" } } as ApiRequest, res);
    assert.equal(code, 200);
    assert.equal(headers["Cache-Control"], "no-store");
    assert.equal(summary?.status, "DEGRADED");
    assert.equal(summary?.scanned, UNIVERSE.length);
    assert.equal(summary?.cashCalendarFreshness?.status, "MIXED");
    assert.equal(summary?.cashCalendarFreshness?.expectedSessionDate, "2026-12-02");
    assert.deepEqual(summary?.sourceSessions, {
      indexDate: "2026-12-02",
      vixDate: "2026-12-02",
      latestObservedDate: "2026-12-02",
      olderStockDates: 1,
      missingStockDates: 0,
      alignment: "MIXED",
      exchangeFreshness: "UNVERIFIED"
    });
  } finally {
    if (originalSecret === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = originalSecret;
  }
});
