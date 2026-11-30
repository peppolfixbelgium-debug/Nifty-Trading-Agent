import { createHash } from "node:crypto";
import { UNIVERSE } from "./universe.js";
import type { Candle } from "./types.js";
import { assessHistoricalDataset } from "./historical-data-quality.js";
import { auditNseDailySessionCoverage, NSE_CM_CALENDAR_VERSION, previousIsoDate } from "./nse-session-calendar.js";
import type { BacktestDataSnapshot } from "./backtest-snapshot.js";
import { simulateBacktest, type BacktestResponse, type BacktestStock } from "./backtest-engine.js";

type YahooChartResponse = {
  chart?: {
    result?: Array<{
      timestamp?: number[];
      indicators?: {
        quote?: Array<{
          open?: Array<number | null>;
          high?: Array<number | null>;
          low?: Array<number | null>;
          close?: Array<number | null>;
          volume?: Array<number | null>;
        }>;
      };
    }>;
    error?: { description?: string } | null;
  };
};

type RequestedSymbol = { symbol: string; name: string };

function indiaDate(timestamp: number): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(new Date(timestamp));
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return String(values.year) + "-" + String(values.month) + "-" + String(values.day);
}

async function fetchCandlesWithDiagnostics(
  symbol: string,
  startSeconds: number,
  endSeconds: number
): Promise<{ candles: Candle[]; skippedRows: number }> {
  const url = new URL("https://query1.finance.yahoo.com/v8/finance/chart/" + encodeURIComponent(symbol));
  url.searchParams.set("period1", String(startSeconds));
  url.searchParams.set("period2", String(endSeconds));
  url.searchParams.set("interval", "1d");
  url.searchParams.set("events", "div,splits");
  const response = await fetch(url, {
    headers: {
      accept: "application/json",
      "user-agent": "Mozilla/5.0 (compatible; NiftyTradingAgentBacktest/1.0)"
    },
    signal: AbortSignal.timeout(10_000)
  });
  if (!response.ok) throw new Error("Market data provider returned HTTP " + response.status + " for " + symbol);

  const payload = await response.json() as YahooChartResponse;
  if (payload.chart?.error) {
    throw new Error(payload.chart.error.description || "Market data unavailable for " + symbol);
  }
  const result = payload.chart?.result?.[0];
  const timestamps = result?.timestamp ?? [];
  const quote = result?.indicators?.quote?.[0];
  if (!quote || timestamps.length === 0) throw new Error("No historical candles returned for " + symbol);

  const todayInIndia = indiaDate(Date.now());
  const candles: Candle[] = [];
  let skippedRows = 0;
  for (let index = 0; index < timestamps.length; index += 1) {
    const timestamp = timestamps[index];
    const open = quote.open?.[index];
    const high = quote.high?.[index];
    const low = quote.low?.[index];
    const close = quote.close?.[index];
    const volume = quote.volume?.[index] ?? null;
    if (
      !Number.isFinite(timestamp) || !Number.isFinite(open) || !Number.isFinite(high) ||
      !Number.isFinite(low) || !Number.isFinite(close)
    ) {
      skippedRows += 1;
      continue;
    }
    const time = (timestamp as number) * 1000;
    // Never use the current Indian calendar day's potentially incomplete candle.
    if (indiaDate(time) >= todayInIndia) continue;
    const safeOpen = open as number;
    const safeHigh = high as number;
    const safeLow = low as number;
    const safeClose = close as number;
    if (
      safeOpen <= 0 || safeClose <= 0 || safeHigh < safeLow ||
      safeHigh < Math.max(safeOpen, safeClose) ||
      safeLow > Math.min(safeOpen, safeClose)
    ) {
      skippedRows += 1;
      continue;
    }
    candles.push({
      time,
      open: safeOpen,
      high: safeHigh,
      low: safeLow,
      close: safeClose,
      volume: volume === null || volume === undefined
        ? null
        : typeof volume === "number" && Number.isFinite(volume) && volume >= 0
          ? volume
          : Number.NaN
    });
  }
  return { candles, skippedRows };
}

export async function fetchCandles(symbol: string, startSeconds: number, endSeconds: number): Promise<Candle[]> {
  const result = await fetchCandlesWithDiagnostics(symbol, startSeconds, endSeconds);
  // Preserve the legacy consumer contract: malformed volume is nullable for chart/scanner
  // callers. The historical backtest uses the detailed result and fails validation on NaN.
  return result.candles.map((candle) => ({
    ...candle,
    volume: typeof candle.volume === "number" && Number.isFinite(candle.volume) && candle.volume >= 0
      ? candle.volume
      : null
  }));
}

async function mapWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T) => Promise<R>
): Promise<R[]> {
  const output = new Array<R>(items.length);
  let cursor = 0;
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (true) {
      const index = cursor;
      cursor += 1;
      if (index >= items.length) return;
      const item = items[index];
      if (item !== undefined) output[index] = await worker(item);
    }
  });
  await Promise.all(workers);
  return output;
}

export async function runHistoricalBacktest(input: {
  years: number;
  capitalInr: number;
  riskPerTradeInr: number;
  costBpsPerSide: number;
  includeSnapshot?: boolean;
}): Promise<BacktestResponse> {
  const years = input.years === 3 ? 3 : 5;
  const endDate = new Date();
  const startDate = new Date(endDate);
  startDate.setUTCFullYear(startDate.getUTCFullYear() - years);
  const startSeconds = Math.floor(startDate.getTime() / 1000);
  const endSeconds = Math.floor(endDate.getTime() / 1000);
  const requested: RequestedSymbol[] = [
    { symbol: "^NSEI", name: "Nifty 50" },
    ...UNIVERSE
  ];

  const fetched = await mapWithConcurrency(requested, 8, async (item) => {
    try {
      const data = await fetchCandlesWithDiagnostics(item.symbol, startSeconds, endSeconds);
      return { ...item, ...data, error: null as string | null };
    } catch (error) {
      return {
        ...item,
        candles: [] as Candle[],
        skippedRows: 0,
        error: error instanceof Error ? error.message : "Unknown market data error"
      };
    }
  });

  const retrievedAt = new Date().toISOString();
  const datasetReports = fetched.map((item) => assessHistoricalDataset({
    metadata: {
      provider: "Yahoo Finance chart endpoint",
      sourceKind: "unofficial",
      exchange: "NSE",
      instrumentId: item.symbol,
      interval: "1d",
      timezone: "Asia/Kolkata",
      retrievedAt,
      // The current adapter requests OHLC and corporate-action events but does not
      // persist/verify a separate adjusted-price series for this backtest.
      priceAdjustment: "unknown",
      snapshotId: null,
      providerError: item.error,
      providerSkippedRows: item.skippedRows
    },
    candles: item.candles
  }, {
    minimumBars: item.symbol === "^NSEI" ? 205 : 200,
    // The strategy requires stock relative volume; Nifty index volume is not used.
    requireVolume: item.symbol !== "^NSEI"
  }));

  const qualityBySymbol = new Map(datasetReports.map((report) => [report.instrumentId, report]));
  const indexResult = fetched.find((item) => item.symbol === "^NSEI");
  const indexQuality = qualityBySymbol.get("^NSEI");
  if (!indexResult || !indexQuality || indexQuality.status === "FAIL" || indexResult.candles.length < 205) {
    const reasons = indexQuality?.issues.map((issue) => issue.message).join(" ");
    throw new Error(
      "Nifty history failed historical data-quality checks or has fewer than 205 completed daily candles." +
      (reasons ? " " + reasons : "")
    );
  }

  const warnings: string[] = [];
  const addQualityWarnings = (symbol: string, report: (typeof datasetReports)[number] | undefined) => {
    if (!report || report.status !== "LIMITED") return;
    const messages = report.issues
      .filter((issue) => issue.severity === "WARNING")
      .map((issue) => issue.message);
    if (messages.length > 0) warnings.push(symbol + " (" + report.provider + "): " + messages.join(" "));
  };
  addQualityWarnings(indexResult.symbol, indexQuality);

  const stocks: BacktestStock[] = [];
  for (const item of fetched) {
    if (item.symbol === "^NSEI") continue;
    const quality = qualityBySymbol.get(item.symbol);
    if (item.error || !quality || quality.status === "FAIL" || item.candles.length < 200) {
      const reasons = quality?.issues.map((issue) => issue.message).join(" ");
      warnings.push(
        item.symbol + ": " +
        (item.error || reasons || "historical data failed quality checks or had fewer than 200 candles") +
        "; excluded from this run."
      );
      continue;
    }
    addQualityWarnings(item.symbol, quality);
    stocks.push({ symbol: item.symbol, name: item.name, candles: item.candles });
  }
  if (stocks.length === 0) throw new Error("No stock histories loaded successfully; try again later.");

  const expectedStartDate = indiaDate(startDate.getTime());
  const expectedEndDate = indiaDate(endDate.getTime());
  const marketFirstDate = indiaDate(indexResult.candles[0]!.time);
  const marketLastDate = indiaDate(indexResult.candles.at(-1)!.time);
  const sessionAuditEndDate = previousIsoDate(indiaDate(Date.now())) ?? expectedEndDate;
  const marketSessionCoverage = auditNseDailySessionCoverage(
    expectedStartDate,
    sessionAuditEndDate < expectedEndDate ? sessionAuditEndDate : expectedEndDate,
    indexResult.candles.map((candle) => indiaDate(candle.time))
  );
  const calendarDays = (later: string, earlier: string) =>
    Math.round((Date.parse(later + "T00:00:00Z") - Date.parse(earlier + "T00:00:00Z")) / 86_400_000);
  const requestedDays = Math.max(1, calendarDays(expectedEndDate, expectedStartDate));
  const actualDays = Math.max(0, calendarDays(marketLastDate, marketFirstDate));
  const marketCoveragePct = Math.max(0, Math.min(100, Math.round((actualDays / requestedDays) * 1000) / 10));
  const startLagDays = calendarDays(marketFirstDate, expectedStartDate);
  const endLagDays = calendarDays(expectedEndDate, marketLastDate);
  // Two weeks at the front and one week at the end allow for exchange holidays.
  const marketHistoryComplete = startLagDays <= 14 && startLagDays >= -7 && endLagDays <= 7 && endLagDays >= -7;
  const fullWindowStocks = stocks.filter((stock) => {
    const first = stock.candles[0];
    const last = stock.candles.at(-1);
    if (!first || !last) return false;
    const firstDate = indiaDate(first.time);
    const lastDate = indiaDate(last.time);
    return calendarDays(firstDate, expectedStartDate) <= 14 &&
      calendarDays(firstDate, expectedStartDate) >= -7 &&
      calendarDays(marketLastDate, lastDate) <= 7 &&
      stock.candles.length >= indexResult.candles.length * 0.8;
  });

  const sharedOptions = {
    yearsRequested: years,
    capitalInr: input.capitalInr,
    requestedRiskInr: input.riskPerTradeInr,
    costBpsPerSide: input.costBpsPerSide,
    indexCandles: indexResult.candles,
    stocks,
    warnings
  };
  const fullResult = simulateBacktest(sharedOptions);
  const fullStartIndex = indexResult.candles.findIndex((bar) =>
    indiaDate(bar.time) >= fullResult.period.startDate
  );
  const evaluationStartIndex = Math.min(
    indexResult.candles.length - 2,
    Math.max(fullStartIndex + 1, fullStartIndex + Math.floor((indexResult.candles.length - fullStartIndex) * 0.75))
  );
  const evaluationStartDate = indiaDate(indexResult.candles[evaluationStartIndex]!.time);
  const outOfSampleResult = simulateBacktest({ ...sharedOptions, evaluationStartDate });
  fullResult.outOfSample = {
    period: outOfSampleResult.period,
    metrics: {
      finalEquityInr: outOfSampleResult.metrics.finalEquityInr,
      netProfitInr: outOfSampleResult.metrics.netProfitInr,
      totalReturnPct: outOfSampleResult.metrics.totalReturnPct,
      benchmarkReturnPct: outOfSampleResult.metrics.benchmarkReturnPct,
      maxDrawdownPct: outOfSampleResult.metrics.maxDrawdownPct,
      tradeCount: outOfSampleResult.metrics.tradeCount,
      winRatePct: outOfSampleResult.metrics.winRatePct,
      profitFactor: outOfSampleResult.metrics.profitFactor
    }
  };

  const pointInTimeUniverseAvailable = false;
  const coverageReasons: string[] = [];
  if (!pointInTimeUniverseAvailable) {
    coverageReasons.push(
      "Point-in-time stock-universe membership is unavailable. The current fixed 25-stock screening list is applied retrospectively, which can create survivorship bias; strategy ranking is blocked."
    );
  }
  if (!marketHistoryComplete) {
    coverageReasons.push(
      `Nifty history does not cover the requested ${years}-year window: requested ${expectedStartDate} to ${expectedEndDate}, received ${marketFirstDate} to ${marketLastDate}.`
    );
  }
  if (marketSessionCoverage.status === "FAIL") {
    const examples = marketSessionCoverage.missingSessionDates.slice(0, 5).join(", ");
    coverageReasons.push(
      `Nifty history is missing ${marketSessionCoverage.missingSessionCount} expected NSE trading session(s) between ${expectedStartDate} and ${sessionAuditEndDate}; first missing date(s): ${examples}.`
    );
  } else if (marketSessionCoverage.status === "LIMITED") {
    coverageReasons.push(
      marketSessionCoverage.unexpectedSessionDates.length > 0
        ? `Nifty history contains ${marketSessionCoverage.unexpectedSessionDates.length} date(s) not present in the bundled NSE session calendar: ${marketSessionCoverage.unexpectedSessionDates.slice(0, 5).join(", ")}.`
        : marketSessionCoverage.note
    );
  }
  if (fullWindowStocks.length < stocks.length) {
    coverageReasons.push(
      `${stocks.length - fullWindowStocks.length} loaded stock(s) do not have sufficiently complete history for the entire requested window.`
    );
  }
  if (warnings.length > 0) {
    coverageReasons.push(`${warnings.length} symbol/data warning(s) occurred during loading; inspect the warning list before trusting comparisons.`);
  }
  if (!fullResult.accounting.reconciled) {
    coverageReasons.push(
      `Accounting did not reconcile: equity-derived P&L differs from closed-trade P&L by ${fullResult.accounting.reconciliationDifferenceInr} INR.`
    );
  }
  const rankingReasons = [...coverageReasons];
  if (fullResult.metrics.tradeCount < 30) {
    rankingReasons.push(`Only ${fullResult.metrics.tradeCount} closed trade(s); at least 30 are required for ranking.`);
  }
  if (outOfSampleResult.metrics.tradeCount < 10) {
    rankingReasons.push(`Only ${outOfSampleResult.metrics.tradeCount} holdout trade(s); at least 10 are required for a minimally informative out-of-sample check.`);
  }
  const coveragePassed = pointInTimeUniverseAvailable &&
    marketHistoryComplete &&
    marketSessionCoverage.status === "PASS" &&
    fullWindowStocks.length === stocks.length &&
    warnings.length === 0 &&
    fullResult.accounting.reconciled;
  fullResult.dataQuality = {
    requestedPeriod: { startDate: expectedStartDate, endDate: expectedEndDate },
    marketDataPeriod: { startDate: marketFirstDate, endDate: marketLastDate },
    marketCoveragePct,
    actualMarketCandles: indexResult.candles.length,
    symbolsRequested: UNIVERSE.length,
    symbolsLoaded: stocks.length,
    symbolsWithFullWindow: fullWindowStocks.length,
    symbolsExcluded: UNIVERSE.length - stocks.length,
    marketHistoryComplete,
    marketSessionCoverage,
    status: !marketHistoryComplete || marketSessionCoverage.status === "FAIL"
      ? "FAIL"
      : coveragePassed && datasetReports.every((report) => report.status === "PASS")
        ? "PASS"
        : "LIMITED",
    reasons: coverageReasons,
    datasets: datasetReports
  };
  fullResult.rankingEligibility = {
    eligible: coveragePassed && fullResult.metrics.tradeCount >= 30 && outOfSampleResult.metrics.tradeCount >= 10,
    minimumTrades: 30,
    completedTrades: fullResult.metrics.tradeCount,
    outOfSampleTrades: outOfSampleResult.metrics.tradeCount,
    reasons: rankingReasons
  };

  const engineVersion = "daily-single-position-v2";
  const strategyVersion = "nifty-bullish-breakout-relative-volume-v1";
  const requestedPeriod = {
    startDate: expectedStartDate,
    endDate: expectedEndDate
  };
  const fingerprintInput = JSON.stringify({
    schemaVersion: 4,
    engineVersion,
    strategyVersion,
    requestedYears: years,
    source: {
      provider: "Yahoo Finance chart endpoint",
      sourceKind: "unofficial",
      exchange: "NSE",
      interval: "1d",
      timezone: "Asia/Kolkata",
      priceAdjustment: "unknown",
      calendarVersion: NSE_CM_CALENDAR_VERSION
    },
    dataValidationVersion: "historical-data-quality-v2",
    volumePolicy: { stocks: "required", index: "not-required" },
    requestedPeriod,
    parameters: {
      capitalInr: input.capitalInr,
      riskPerTradeInr: input.riskPerTradeInr,
      costBpsPerSide: input.costBpsPerSide
    },
    datasets: fetched.map((item) => ({
      symbol: item.symbol,
      instrumentName: item.name,
      qualityStatus: qualityBySymbol.get(item.symbol)?.status ?? "UNKNOWN",
      provider: "Yahoo Finance chart endpoint",
      interval: "1d",
      skippedRows: item.skippedRows,
      providerError: item.error,
      candles: item.candles.map((candle) => [
        candle.time,
        candle.open,
        candle.high,
        candle.low,
        candle.close,
        candle.volume === null
          ? null
          : Number.isFinite(candle.volume)
            ? candle.volume
            : "NON_FINITE_VOLUME"
      ] as BacktestDataSnapshot["datasets"][number]["candles"][number])
    }))
  });
  const inputFingerprint = createHash("sha256").update(fingerprintInput).digest("hex");
  fullResult.runMetadata = {
    runId: "bt_" + inputFingerprint.slice(0, 20),
    inputFingerprint,
    fingerprintAlgorithm: "SHA-256",
    engineVersion,
    dataValidationVersion: "historical-data-quality-v2",
    strategyVersion,
    requestedYears: years,
    requestedPeriod,
    parameters: {
      capitalInr: input.capitalInr,
      riskPerTradeInr: input.riskPerTradeInr,
      costBpsPerSide: input.costBpsPerSide
    },
    note: input.includeSnapshot
      ? "The response includes an exact snapshot of the parsed candle inputs used for this run. The snapshot is suitable for archiving; raw provider JSON and rows skipped before parsing are not included."
      : "The fingerprint includes strategy, simulator, validation-policy versions, parameters and provider-returned candle inputs. It does not persist the dataset; a provider may revise historical data between retrievals."
  };

  if (input.includeSnapshot) {
    const snapshotDatasets: BacktestDataSnapshot["datasets"] = fetched.map((item) => ({
      instrumentId: item.symbol,
      instrumentName: item.name,
      qualityStatus: qualityBySymbol.get(item.symbol)?.status ?? "UNKNOWN",
      providerError: item.error,
      providerSkippedRows: item.skippedRows,
      candleCount: item.candles.length,
      candles: item.candles.map((candle) => [
        candle.time,
        candle.open,
        candle.high,
        candle.low,
        candle.close,
        candle.volume === null
          ? null
          : Number.isFinite(candle.volume) && candle.volume >= 0
            ? candle.volume
            : "NON_FINITE_VOLUME"
      ] as BacktestDataSnapshot["datasets"][number]["candles"][number])
    }));
    const candleCount = snapshotDatasets.reduce((total, dataset) => total + dataset.candleCount, 0);
    const snapshotCreatedAt = new Date().toISOString();
    const snapshotId = "snap_" + createHash("sha256")
      .update(JSON.stringify({ inputFingerprint, createdAt: snapshotCreatedAt, retrievedAt }))
      .digest("hex")
      .slice(0, 20);
    const snapshotBase: Omit<BacktestDataSnapshot, "snapshotChecksum"> = {
      format: "nifty-trading-agent/backtest-input-snapshot",
      formatVersion: 1,
      snapshotId,
      inputFingerprint,
      createdAt: snapshotCreatedAt,
      retrievedAt,
      engineVersion,
      dataValidationVersion: "historical-data-quality-v2",
      strategyVersion,
      requestedPeriod,
      requestedYears: years,
      parameters: {
        capitalInr: input.capitalInr,
        riskPerTradeInr: input.riskPerTradeInr,
        costBpsPerSide: input.costBpsPerSide
      },
      source: {
        provider: "Yahoo Finance chart endpoint",
        sourceKind: "unofficial",
        exchange: "NSE",
        interval: "1d",
        timezone: "Asia/Kolkata",
        priceAdjustment: "unknown",
        calendarVersion: NSE_CM_CALENDAR_VERSION
      },
      datasetCount: snapshotDatasets.length,
      candleCount,
      datasets: snapshotDatasets
    };
    const snapshotChecksumInput = JSON.stringify({
      schemaVersion: 1,
      format: snapshotBase.format,
      formatVersion: snapshotBase.formatVersion,
      snapshotId: snapshotBase.snapshotId,
      inputFingerprint: snapshotBase.inputFingerprint,
      createdAt: snapshotBase.createdAt,
      retrievedAt: snapshotBase.retrievedAt
    });
    fullResult.dataSnapshot = {
      ...snapshotBase,
      snapshotChecksum: createHash("sha256").update(snapshotChecksumInput).digest("hex")
    };
  }
  return fullResult;
}
