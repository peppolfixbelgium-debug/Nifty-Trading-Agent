import test from "node:test";
import assert from "node:assert/strict";
import { runHistoricalBacktest } from "../src/lib/backtest.js";
import { expectedNseDailySessions } from "../src/lib/nse-session-calendar.js";

function yahooPayload(symbol: string, startSeconds: number, endSeconds: number): unknown {
  const fromDate = new Date((startSeconds + 19_800) * 1000).toISOString().slice(0, 10);
  const toDate = new Date((endSeconds + 19_800) * 1000).toISOString().slice(0, 10);
  const dates = expectedNseDailySessions(fromDate, toDate);
  const count = dates.length;
  const timestamps = dates.map((date) => Math.floor(Date.parse(date + "T00:00:00Z") / 1000));
  const base = symbol === "^NSEI" ? 20_000 : 100;
  const closes = Array.from({ length: count }, (_, index) => base + index * (symbol === "^NSEI" ? 2 : 0.1));
  const opens = closes.map((close) => close - 0.05);
  const highs = closes.map((close) => close + 0.1);
  const lows = opens.map((open) => open - 0.1);
  const volumes = closes.map(() => 100_000);
  return {
    chart: {
      result: [{
        timestamp: timestamps,
        indicators: {
          quote: [{
            open: opens,
            high: highs,
            low: lows,
            close: closes,
            volume: volumes
          }]
        }
      }],
      error: null
    }
  };
}

test("historical backtest returns per-instrument source and data-quality reports", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input: RequestInfo | URL): Promise<Response> => {
    const url = new URL(input.toString());
    const symbol = decodeURIComponent(url.pathname.split("/").at(-1) ?? "");
    return new Response(JSON.stringify(yahooPayload(symbol, Number(url.searchParams.get("period1")), Number(url.searchParams.get("period2")))), {
      status: 200,
      headers: { "content-type": "application/json" }
    });
  };

  try {
    const result = await runHistoricalBacktest({
      years: 3,
      capitalInr: 100_000,
      riskPerTradeInr: 1_000,
      costBpsPerSide: 15
    });

    assert.equal(result.dataQuality?.datasets.length, 26);
    const nifty = result.dataQuality?.datasets.find((item) => item.instrumentId === "^NSEI");
    assert.ok(nifty);
    assert.equal(nifty.provider, "Yahoo Finance chart endpoint");
    assert.equal(nifty.sourceKind, "unofficial");
    assert.equal(nifty.priceAdjustment, "unknown");
    assert.equal(nifty.status, "LIMITED");
    assert.ok(nifty.candleCount > 600);
    assert.equal(result.dataQuality?.marketSessionCoverage.status, "PASS");
    assert.equal(result.dataQuality?.marketSessionCoverage.missingSessionCount, 0);
    assert.ok(nifty.issues.some((issue) => issue.code === "UNVERIFIED_SOURCE"));
    assert.ok(nifty.issues.some((issue) => issue.code === "UNKNOWN_ADJUSTMENT"));
    assert.ok(result.warnings.some((warning) => warning.includes("Yahoo Finance")));
    assert.match(result.runMetadata?.runId ?? "", /^bt_[a-f0-9]{20}$/);
    assert.equal(result.runMetadata?.inputFingerprint.length, 64);
    assert.equal(result.runMetadata?.fingerprintAlgorithm, "SHA-256");
    assert.equal(result.runMetadata?.dataValidationVersion, "historical-data-quality-v2");
    assert.equal(result.runMetadata?.engineVersion, "daily-single-position-v2");

    const repeated = await runHistoricalBacktest({
      years: 3,
      capitalInr: 100_000,
      riskPerTradeInr: 1_000,
      costBpsPerSide: 15
    });
    assert.equal(repeated.runMetadata?.inputFingerprint, result.runMetadata?.inputFingerprint);
    assert.equal(repeated.runMetadata?.runId, result.runMetadata?.runId);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("historical backtest rejects Nifty history that fails structural checks", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input: RequestInfo | URL): Promise<Response> => {
    const url = new URL(input.toString());
    const symbol = decodeURIComponent(url.pathname.split("/").at(-1) ?? "");
    const payload = yahooPayload(symbol, Number(url.searchParams.get("period1")), Number(url.searchParams.get("period2"))) as {
      chart: { result: Array<{ timestamp: number[]; indicators: { quote: Array<{ high: number[] }> } }> };
    };
    if (symbol === "^NSEI") {
      // A duplicate timestamp must fail validation rather than be silently deduplicated.
      payload.chart.result[0]!.timestamp[1] = payload.chart.result[0]!.timestamp[0]!;
    }
    return new Response(JSON.stringify(payload), {
      status: 200,
      headers: { "content-type": "application/json" }
    });
  };

  try {
    await assert.rejects(
      () => runHistoricalBacktest({
        years: 3,
        capitalInr: 100_000,
        riskPerTradeInr: 1_000,
        costBpsPerSide: 15
      }),
      /failed historical data-quality checks/i
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});


test("backtest reports malformed provider rows excluded before simulation", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input: RequestInfo | URL): Promise<Response> => {
    const url = new URL(input.toString());
    const symbol = decodeURIComponent(url.pathname.split("/").at(-1) ?? "");
    const payload = yahooPayload(symbol, Number(url.searchParams.get("period1")), Number(url.searchParams.get("period2"))) as {
      chart: { result: Array<{ indicators: { quote: Array<{ high: number[] }> } }> };
    };
    if (symbol === "RELIANCE.NS") {
      payload.chart.result[0]!.indicators.quote[0]!.high[0] = 1;
    }
    return new Response(JSON.stringify(payload), {
      status: 200,
      headers: { "content-type": "application/json" }
    });
  };

  try {
    const result = await runHistoricalBacktest({
      years: 3,
      capitalInr: 100_000,
      riskPerTradeInr: 1_000,
      costBpsPerSide: 15
    });
    const reliance = result.dataQuality?.datasets.find((item) => item.instrumentId === "RELIANCE.NS");
    assert.ok(reliance);
    assert.equal(reliance.providerSkippedRows, 1);
    assert.ok(reliance.issues.some((issue) => issue.code === "PROVIDER_ROWS_SKIPPED"));
    assert.ok(result.warnings.some((warning) => warning.includes("RELIANCE.NS")));
  } finally {
    globalThis.fetch = originalFetch;
  }
});


test("backtest fails a symbol with malformed volume rather than treating it as valid liquidity data", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input: RequestInfo | URL): Promise<Response> => {
    const url = new URL(input.toString());
    const symbol = decodeURIComponent(url.pathname.split("/").at(-1) ?? "");
    const payload = yahooPayload(symbol, Number(url.searchParams.get("period1")), Number(url.searchParams.get("period2"))) as {
      chart: { result: Array<{ indicators: { quote: Array<{ volume: number[] }> } }> };
    };
    if (symbol === "SBIN.NS") {
      payload.chart.result[0]!.indicators.quote[0]!.volume[5] = -1;
    }
    return new Response(JSON.stringify(payload), {
      status: 200,
      headers: { "content-type": "application/json" }
    });
  };

  try {
    const result = await runHistoricalBacktest({
      years: 3,
      capitalInr: 100_000,
      riskPerTradeInr: 1_000,
      costBpsPerSide: 15
    });
    const sbin = result.dataQuality?.datasets.find((item) => item.instrumentId === "SBIN.NS");
    assert.ok(sbin);
    assert.equal(sbin.status, "FAIL");
    assert.equal(sbin.invalidVolumeCount, 1);
    assert.ok(result.warnings.some((warning) => warning.includes("SBIN.NS") && warning.includes("excluded")));
  } finally {
    globalThis.fetch = originalFetch;
  }
});


test("backtest excludes a stock with missing volume required by the entry strategy", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input: RequestInfo | URL): Promise<Response> => {
    const url = new URL(input.toString());
    const symbol = decodeURIComponent(url.pathname.split("/").at(-1) ?? "");
    const payload = yahooPayload(symbol, Number(url.searchParams.get("period1")), Number(url.searchParams.get("period2"))) as {
      chart: { result: Array<{ indicators: { quote: Array<{ volume: Array<number | null> }> } }> };
    };
    if (symbol === "RELIANCE.NS") {
      payload.chart.result[0]!.indicators.quote[0]!.volume[10] = null;
    }
    return new Response(JSON.stringify(payload), {
      status: 200,
      headers: { "content-type": "application/json" }
    });
  };

  try {
    const result = await runHistoricalBacktest({
      years: 3,
      capitalInr: 100_000,
      riskPerTradeInr: 1_000,
      costBpsPerSide: 15
    });
    const reliance = result.dataQuality?.datasets.find((item) => item.instrumentId === "RELIANCE.NS");
    assert.ok(reliance);
    assert.equal(reliance.status, "FAIL");
    assert.equal(reliance.missingVolumeCount, 1);
    assert.ok(reliance.issues.some((issue) => issue.code === "MISSING_VOLUME"));
    assert.ok(result.warnings.some((warning) => warning.includes("RELIANCE.NS") && warning.includes("excluded")));
  } finally {
    globalThis.fetch = originalFetch;
  }
});


test("backtest marks Nifty history invalid when an expected NSE session is absent", async () => {
  const originalFetch = globalThis.fetch;
  let removedDate = "";
  globalThis.fetch = async (input: RequestInfo | URL): Promise<Response> => {
    const url = new URL(input.toString());
    const symbol = decodeURIComponent(url.pathname.split("/").at(-1) ?? "");
    const payload = yahooPayload(symbol, Number(url.searchParams.get("period1")), Number(url.searchParams.get("period2"))) as {
      chart: { result: Array<{
        timestamp: number[];
        indicators: { quote: Array<{
          open: number[]; high: number[]; low: number[]; close: number[]; volume: number[];
        }> };
      }> };
    };
    if (symbol === "^NSEI") {
      const result = payload.chart.result[0]!;
      const index = Math.min(20, result.timestamp.length - 2);
      removedDate = new Date(result.timestamp[index]! * 1000).toISOString().slice(0, 10);
      result.timestamp.splice(index, 1);
      const quote = result.indicators.quote[0]!;
      quote.open.splice(index, 1);
      quote.high.splice(index, 1);
      quote.low.splice(index, 1);
      quote.close.splice(index, 1);
      quote.volume.splice(index, 1);
    }
    return new Response(JSON.stringify(payload), {
      status: 200,
      headers: { "content-type": "application/json" }
    });
  };

  try {
    const result = await runHistoricalBacktest({
      years: 3,
      capitalInr: 100_000,
      riskPerTradeInr: 1_000,
      costBpsPerSide: 15
    });
    assert.equal(result.dataQuality?.marketSessionCoverage.status, "FAIL");
    assert.equal(result.dataQuality?.marketSessionCoverage.missingSessionCount, 1);
    assert.ok(result.dataQuality?.marketSessionCoverage.missingSessionDates.includes(removedDate));
    assert.equal(result.dataQuality?.status, "FAIL");
    assert.equal(result.rankingEligibility?.eligible, false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
