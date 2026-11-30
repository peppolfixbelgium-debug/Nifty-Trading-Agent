import test from "node:test";
import assert from "node:assert/strict";
import { assessHistoricalDataset, type HistoricalDataset } from "../src/lib/historical-data-quality.js";
import type { Candle } from "../src/lib/types.js";

function candle(day: number, overrides: Partial<Candle> = {}): Candle {
  const time = Date.UTC(2024, 0, day);
  return {
    time,
    open: 100,
    high: 105,
    low: 98,
    close: 103,
    volume: 1000,
    ...overrides
  };
}

function dataset(candles: Candle[], overrides: Partial<HistoricalDataset["metadata"]> = {}): HistoricalDataset {
  return {
    metadata: {
      provider: "Test Exchange Feed",
      sourceKind: "official",
      exchange: "NSE",
      instrumentId: "NSE:TEST",
      interval: "1d",
      timezone: "Asia/Kolkata",
      retrievedAt: "2026-11-30T12:00:00.000Z",
      priceAdjustment: "adjusted",
      ...overrides
    },
    candles
  };
}

test("complete chronological official adjusted dataset passes structural validation", () => {
  const result = assessHistoricalDataset(dataset([candle(1), candle(2), candle(3)]), { minimumBars: 3 });
  assert.equal(result.status, "PASS");
  assert.equal(result.validCandleCount, 3);
  assert.equal(result.issues.length, 0);
});

test("unofficial source or unknown adjustment is limited, not passed", () => {
  const result = assessHistoricalDataset(dataset(
    [candle(1), candle(2)],
    { sourceKind: "unofficial", priceAdjustment: "unknown" }
  ));
  assert.equal(result.status, "LIMITED");
  assert.ok(result.issues.some((issue) => issue.code === "UNVERIFIED_SOURCE"));
  assert.ok(result.issues.some((issue) => issue.code === "UNKNOWN_ADJUSTMENT"));
});

test("duplicate and out-of-order timestamps fail without silently sorting", () => {
  const result = assessHistoricalDataset(dataset([candle(2), candle(2), candle(1)]));
  assert.equal(result.status, "FAIL");
  assert.equal(result.duplicateTimestampCount, 1);
  assert.equal(result.outOfOrderTimestampCount, 1);
  assert.equal(result.validCandleCount, 1);
});

test("invalid OHLC values and negative volume fail", () => {
  const result = assessHistoricalDataset(dataset([
    candle(1, { high: 99 }),
    candle(2, { volume: -1 })
  ]));
  assert.equal(result.status, "FAIL");
  assert.equal(result.invalidOhlcCount, 1);
  assert.equal(result.invalidVolumeCount, 1);
});

test("missing exchange and invalid retrieval metadata is limited", () => {
  const result = assessHistoricalDataset(dataset([candle(1)], {
    exchange: "UNKNOWN",
    retrievedAt: "not-a-date"
  }));
  assert.equal(result.status, "LIMITED");
  assert.ok(result.issues.some((issue) => issue.code === "INCOMPLETE_METADATA"));
});

test("empty or undersized datasets fail the requested minimum bar gate", () => {
  assert.equal(assessHistoricalDataset(dataset([])).status, "FAIL");
  const short = assessHistoricalDataset(dataset([candle(1)]), { minimumBars: 200 });
  assert.equal(short.status, "FAIL");
  assert.ok(short.issues.some((issue) => issue.code === "TOO_FEW_BARS"));
});

test("nullable volume is accepted but invalid timestamps are rejected", () => {
  const result = assessHistoricalDataset(dataset([
    candle(1, { volume: null }),
    candle(2, { time: Number.NaN })
  ]));
  assert.equal(result.status, "FAIL");
  assert.equal(result.invalidTimestampCount, 1);
  assert.equal(result.validCandleCount, 1);
});


test("missing volume is accepted only when the strategy does not require it", () => {
  const bars = [candle(1, { volume: null }), candle(2)];
  const indexLike = assessHistoricalDataset(dataset(bars));
  assert.equal(indexLike.status, "PASS");
  assert.equal(indexLike.missingVolumeCount, 1);

  const volumeStrategy = assessHistoricalDataset(dataset(bars), { requireVolume: true });
  assert.equal(volumeStrategy.status, "FAIL");
  assert.equal(volumeStrategy.missingVolumeCount, 1);
  assert.ok(volumeStrategy.issues.some((issue) => issue.code === "MISSING_VOLUME"));
});
