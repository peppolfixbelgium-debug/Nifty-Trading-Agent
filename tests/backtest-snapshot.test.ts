import test from "node:test";
import assert from "node:assert/strict";
import { runHistoricalBacktest } from "../src/lib/backtest.js";
import { runBacktestFromSnapshot } from "../src/lib/backtest-snapshot-replay.js";
import { expectedNseDailySessions } from "../src/lib/nse-session-calendar.js";

function yahooPayload(symbol: string, startSeconds: number, endSeconds: number): unknown {
  const fromDate = new Date((startSeconds + 19_800) * 1000).toISOString().slice(0, 10);
  const toDate = new Date((endSeconds + 19_800) * 1000).toISOString().slice(0, 10);
  const dates = expectedNseDailySessions(fromDate, toDate);
  const closes = dates.map((_, index) => (symbol === "^NSEI" ? 20_000 : 100) + index * 0.1);
  return {
    chart: {
      result: [{
        timestamp: dates.map((date) => Math.floor(Date.parse(date + "T00:00:00Z") / 1000)),
        indicators: {
          quote: [{
            open: closes.map((close) => close - 0.05),
            high: closes.map((close) => close + 0.1),
            low: closes.map((close) => close - 0.15),
            close: closes,
            volume: closes.map(() => 100_000)
          }]
        }
      }],
      error: null
    }
  };
}

test("opt-in backtest snapshot preserves every parsed engine-input candle and run metadata", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input: RequestInfo | URL): Promise<Response> => {
    const url = new URL(input.toString());
    const symbol = decodeURIComponent(url.pathname.split("/").at(-1) ?? "");
    return new Response(JSON.stringify(yahooPayload(
      symbol,
      Number(url.searchParams.get("period1")),
      Number(url.searchParams.get("period2"))
    )), { status: 200, headers: { "content-type": "application/json" } });
  };

  try {
    const result = await runHistoricalBacktest({
      years: 3,
      capitalInr: 100_000,
      riskPerTradeInr: 1_000,
      costBpsPerSide: 15,
      includeSnapshot: true
    });
    const snapshot = result.dataSnapshot;
    assert.ok(snapshot);
    assert.equal(snapshot.format, "nifty-trading-agent/backtest-input-snapshot");
    assert.equal(snapshot.formatVersion, 1);
    assert.equal(snapshot.requestedYears, 3);
    assert.equal(snapshot.inputFingerprint.length, 64);
    assert.equal(snapshot.snapshotChecksum.length, 64);
    assert.notEqual(snapshot.snapshotId, "snap_" + snapshot.inputFingerprint.slice(0, 20));
    assert.ok(Number.isFinite(Date.parse(snapshot.retrievedAt)));
    assert.equal(snapshot.inputFingerprint, result.runMetadata?.inputFingerprint);
    assert.match(snapshot.snapshotId, /^snap_[a-f0-9]{20}$/);
    assert.equal(snapshot.datasetCount, 26);
    assert.equal(snapshot.datasets.length, 26);
    assert.equal(snapshot.source.provider, "Yahoo Finance chart endpoint");
    assert.equal(snapshot.source.sourceKind, "unofficial");
    assert.equal(snapshot.source.priceAdjustment, "unknown");
    assert.match(snapshot.source.calendarVersion, /^nse-cm-scheduled-calendar-/);
    assert.ok(snapshot.candleCount > 10_000);
    assert.equal(
      snapshot.candleCount,
      snapshot.datasets.reduce((total, dataset) => total + dataset.candleCount, 0)
    );
    const nifty = snapshot.datasets.find((dataset) => dataset.instrumentId === "^NSEI");
    assert.ok(nifty);
    assert.ok(nifty.candleCount > 600);
    assert.equal(nifty.candles[0]?.length, 6);
    assert.equal(typeof nifty.candles[0]?.[0], "number");
    assert.equal(nifty.candles[0]?.[5], 100_000);
    assert.equal(snapshot.parameters.capitalInr, 100_000);
    assert.equal(snapshot.parameters.riskPerTradeInr, 1_000);
    const repeatedCapture = await runHistoricalBacktest({
      years: 3,
      capitalInr: 100_000,
      riskPerTradeInr: 1_000,
      costBpsPerSide: 15,
      includeSnapshot: true
    });
    assert.equal(repeatedCapture.runMetadata?.inputFingerprint, result.runMetadata?.inputFingerprint);
    assert.equal(repeatedCapture.dataSnapshot?.inputFingerprint, snapshot.inputFingerprint);
    assert.notEqual(repeatedCapture.dataSnapshot?.snapshotId, snapshot.snapshotId);
    assert.notEqual(repeatedCapture.dataSnapshot?.retrievedAt, snapshot.retrievedAt);
    assert.equal(result.rankingEligibility?.eligible, false);
    assert.ok(result.rankingEligibility?.reasons.some((reason) => /point-in-time stock-universe membership/i.test(reason)));

    const replayed = runBacktestFromSnapshot(snapshot);
    assert.deepEqual(replayed.metrics, result.metrics);
    assert.deepEqual(replayed.trades, result.trades);
    assert.deepEqual(replayed.equityCurve, result.equityCurve);
    assert.equal(replayed.runMetadata?.inputFingerprint, result.runMetadata?.inputFingerprint);
    assert.equal(replayed.dataSource, "Archived Yahoo Finance daily candles (unofficial; SHA-256 input verified)");
    assert.equal(replayed.rankingEligibility?.eligible, false);
    assert.ok(replayed.rankingEligibility?.reasons.some((reason) => /point-in-time stock-universe membership/i.test(reason)));

    const unsupportedUniverse = structuredClone(snapshot);
    unsupportedUniverse.datasets[1]!.instrumentId = "FAKE.NS";
    assert.throws(
      () => runBacktestFromSnapshot(unsupportedUniverse),
      /supported historical universe/i
    );

    const tampered = structuredClone(snapshot);
    tampered.datasets[0]!.candles[0]![1] += 1;
    assert.throws(
      () => runBacktestFromSnapshot(tampered),
      /snapshot input fingerprint verification failed/i
    );

    const changedHorizon = structuredClone(snapshot);
    changedHorizon.requestedYears = 5;
    assert.throws(
      () => runBacktestFromSnapshot(changedHorizon),
      /snapshot input fingerprint verification failed/i
    );

    const changedQualityStatus = structuredClone(snapshot);
    changedQualityStatus.datasets[1]!.qualityStatus = "PASS";
    assert.throws(
      () => runBacktestFromSnapshot(changedQualityStatus),
      /snapshot input fingerprint verification failed/i
    );

    const changedRetrievalTime = structuredClone(snapshot);
    changedRetrievalTime.retrievedAt = "2026-11-30T23:59:59.000Z";
    assert.throws(
      () => runBacktestFromSnapshot(changedRetrievalTime),
      /snapshot ID does not match its archived capture metadata/i
    );

    const changedChecksum = structuredClone(snapshot);
    changedChecksum.snapshotChecksum = "0".repeat(64);
    assert.throws(
      () => runBacktestFromSnapshot(changedChecksum),
      /snapshot archive checksum verification failed/i
    );

    const changedCalendar = structuredClone(snapshot);
    changedCalendar.source.calendarVersion = "nse-cm-scheduled-calendar-unknown";
    assert.throws(
      () => runBacktestFromSnapshot(changedCalendar),
      /source or NSE calendar version/i
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("backtest does not include large candle snapshots unless explicitly requested", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input: RequestInfo | URL): Promise<Response> => {
    const url = new URL(input.toString());
    const symbol = decodeURIComponent(url.pathname.split("/").at(-1) ?? "");
    return new Response(JSON.stringify(yahooPayload(
      symbol,
      Number(url.searchParams.get("period1")),
      Number(url.searchParams.get("period2"))
    )), { status: 200, headers: { "content-type": "application/json" } });
  };

  try {
    const result = await runHistoricalBacktest({
      years: 3,
      capitalInr: 100_000,
      riskPerTradeInr: 1_000,
      costBpsPerSide: 15
    });
    assert.equal(result.dataSnapshot, undefined);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
