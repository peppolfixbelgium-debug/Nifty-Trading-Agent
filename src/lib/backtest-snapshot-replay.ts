import { createHash } from "node:crypto";
import { assessHistoricalDataset, type HistoricalDataQualityReport } from "./historical-data-quality.js";
import {
  auditNseDailySessionCoverage,
  NSE_CM_CALENDAR_VERSION,
  previousIsoDate
} from "./nse-session-calendar.js";
import { simulateBacktest, type BacktestResponse, type BacktestStock } from "./backtest-engine.js";
import type { Candle } from "./types.js";
import type { BacktestDataSnapshot, SnapshotCandle } from "./backtest-snapshot.js";
import { UNIVERSE } from "./universe.js";

const ENGINE_VERSION = "daily-single-position-v2";
const DATA_VALIDATION_VERSION = "historical-data-quality-v2";
const STRATEGY_VERSION = "nifty-bullish-breakout-relative-volume-v1";
const PROVIDER = "Yahoo Finance chart endpoint";

function fail(message: string): never {
  throw new Error(message);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isIsoDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(value)) return false;
  const parsed = Date.parse(value + "T00:00:00Z");
  return Number.isFinite(parsed) && new Date(parsed).toISOString().slice(0, 10) === value;
}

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

function calendarDays(later: string, earlier: string): number {
  return Math.round((Date.parse(later + "T00:00:00Z") - Date.parse(earlier + "T00:00:00Z")) / 86_400_000);
}

function validateSnapshot(raw: unknown): BacktestDataSnapshot {
  if (!isRecord(raw)) fail("Snapshot validation failed: expected a JSON object.");
  const source = raw.source;
  const parameters = raw.parameters;
  const period = raw.requestedPeriod;
  if (raw.format !== "nifty-trading-agent/backtest-input-snapshot" || raw.formatVersion !== 1) {
    fail("Unsupported backtest snapshot format or version.");
  }
  if (
    raw.engineVersion !== ENGINE_VERSION ||
    raw.dataValidationVersion !== DATA_VALIDATION_VERSION ||
    raw.strategyVersion !== STRATEGY_VERSION
  ) fail("This snapshot uses an unsupported simulator, strategy or data-validation version.");
  if (
    !isRecord(source) ||
    source.provider !== PROVIDER ||
    source.sourceKind !== "unofficial" ||
    source.exchange !== "NSE" ||
    source.interval !== "1d" ||
    source.timezone !== "Asia/Kolkata" ||
    source.priceAdjustment !== "unknown" ||
    source.calendarVersion !== NSE_CM_CALENDAR_VERSION
  ) fail("Snapshot source or NSE calendar version is not supported by this replay engine.");
  if (!isRecord(period)) fail("Snapshot requested date range is missing or malformed.");
  if (!isIsoDate(period.startDate)) fail("Snapshot requested start date is invalid: " + String(period.startDate));
  if (!isIsoDate(period.endDate)) fail("Snapshot requested end date is invalid: " + String(period.endDate));
  if (period.startDate > period.endDate) {
    fail("Snapshot requested start date is after its end date: " + period.startDate + " > " + period.endDate);
  }
  if (
    raw.requestedYears !== 3 && raw.requestedYears !== 5
  ) fail("Snapshot requested horizon must be three or five years.");
  if (!isRecord(parameters)) fail("Snapshot parameter block is missing.");
  const capitalInr = parameters.capitalInr;
  const riskPerTradeInr = parameters.riskPerTradeInr;
  const costBpsPerSide = parameters.costBpsPerSide;
  if (
    typeof capitalInr !== "number" || !Number.isFinite(capitalInr) || capitalInr <= 0 ||
    typeof riskPerTradeInr !== "number" || !Number.isFinite(riskPerTradeInr) || riskPerTradeInr <= 0 ||
    typeof costBpsPerSide !== "number" || !Number.isFinite(costBpsPerSide) ||
    costBpsPerSide < 0 || costBpsPerSide > 200
  ) fail("Snapshot contains invalid backtest parameters.");
  if (typeof raw.createdAt !== "string" || !Number.isFinite(Date.parse(raw.createdAt))) {
    fail("Snapshot archive timestamp is invalid.");
  }
  if (typeof raw.retrievedAt !== "string" || !Number.isFinite(Date.parse(raw.retrievedAt))) {
    fail("Snapshot source retrieval timestamp is invalid.");
  }
  if (typeof raw.inputFingerprint !== "string" || !/^[a-f0-9]{64}$/.test(raw.inputFingerprint)) {
    fail("Snapshot SHA-256 fingerprint is invalid.");
  }
  const expectedSnapshotId = "snap_" + createHash("sha256")
    .update(JSON.stringify({
      inputFingerprint: raw.inputFingerprint,
      createdAt: raw.createdAt,
      retrievedAt: raw.retrievedAt
    }))
    .digest("hex")
    .slice(0, 20);
  if (typeof raw.snapshotId !== "string" || raw.snapshotId !== expectedSnapshotId) {
    fail("Snapshot ID does not match its archived capture metadata.");
  }
  const expectedInstrumentList = ["^NSEI", ...UNIVERSE.map((item) => item.symbol)];
  if (!Array.isArray(raw.datasets) || raw.datasets.length !== expectedInstrumentList.length) {
    fail("Snapshot must contain the complete supported historical universe: Nifty index plus the current 25-stock screening list.");
  }
  if (raw.datasetCount !== raw.datasets.length) fail("Snapshot dataset count does not match its contents.");

  let candleCount = 0;
  const ids = new Set<string>();
  for (const [datasetIndex, dataset] of raw.datasets.entries()) {
    if (!isRecord(dataset)) fail("Snapshot contains an invalid dataset record.");
    if (
      typeof dataset.instrumentId !== "string" || dataset.instrumentId.length === 0 ||
      typeof dataset.instrumentName !== "string" || dataset.instrumentName.length === 0 ||
      ids.has(dataset.instrumentId)
    ) fail("Snapshot contains a missing or duplicate instrument identifier.");
    ids.add(dataset.instrumentId);
    const expectedInstrument = expectedInstrumentList[datasetIndex];
    const expectedName = datasetIndex === 0 ? "Nifty 50" : UNIVERSE[datasetIndex - 1]?.name;
    if (dataset.instrumentId !== expectedInstrument || dataset.instrumentName !== expectedName) {
      fail("Snapshot instrument identity or order does not match the supported historical universe.");
    }
    if (
      dataset.qualityStatus !== "PASS" &&
      dataset.qualityStatus !== "LIMITED" &&
      dataset.qualityStatus !== "FAIL" &&
      dataset.qualityStatus !== "UNKNOWN"
    ) fail("Snapshot contains an invalid data-quality status.");
    if (dataset.providerError !== null && typeof dataset.providerError !== "string") {
      fail("Snapshot provider error must be a string or null.");
    }
    if (!Number.isInteger(dataset.providerSkippedRows) || (dataset.providerSkippedRows as number) < 0) {
      fail("Snapshot skipped-row count is invalid.");
    }
    if (!Array.isArray(dataset.candles) || dataset.candleCount !== dataset.candles.length) {
      fail("Snapshot candle count does not match the stored candle tuples.");
    }
    if (dataset.candles.length > 2_000) {
      fail("Snapshot exceeds the maximum 2,000 daily candles per instrument.");
    }
    for (const tuple of dataset.candles) {
      if (!Array.isArray(tuple) || tuple.length !== 6) fail("Snapshot contains a malformed candle tuple.");
      const [timestamp, open, high, low, close, volume] = tuple as unknown[];
      if (
        typeof timestamp !== "number" || !Number.isSafeInteger(timestamp) || timestamp <= 0 ||
        typeof open !== "number" || !Number.isFinite(open) ||
        typeof high !== "number" || !Number.isFinite(high) ||
        typeof low !== "number" || !Number.isFinite(low) ||
        typeof close !== "number" || !Number.isFinite(close) ||
        !(volume === null || volume === "NON_FINITE_VOLUME" ||
          (typeof volume === "number" && Number.isFinite(volume) && volume >= 0))
      ) fail("Snapshot contains a non-finite or invalid OHLCV value.");
    }
    candleCount += dataset.candles.length;
    if (datasetIndex === 0 && dataset.instrumentId !== "^NSEI") {
      fail("Snapshot index history must be the first dataset.");
    }
  }
  if (raw.candleCount !== candleCount) fail("Snapshot total candle count does not match its contents.");

  const snapshot = raw as unknown as BacktestDataSnapshot;
  const fingerprintInput = JSON.stringify({
    schemaVersion: 4,
    engineVersion: snapshot.engineVersion,
    strategyVersion: snapshot.strategyVersion,
    requestedYears: snapshot.requestedYears,
    source: {
      provider: snapshot.source.provider,
      sourceKind: snapshot.source.sourceKind,
      exchange: snapshot.source.exchange,
      interval: snapshot.source.interval,
      timezone: snapshot.source.timezone,
      priceAdjustment: snapshot.source.priceAdjustment,
      calendarVersion: snapshot.source.calendarVersion
    },
    dataValidationVersion: snapshot.dataValidationVersion,
    volumePolicy: { stocks: "required", index: "not-required" },
    requestedPeriod: snapshot.requestedPeriod,
    parameters: {
      capitalInr: snapshot.parameters.capitalInr,
      riskPerTradeInr: snapshot.parameters.riskPerTradeInr,
      costBpsPerSide: snapshot.parameters.costBpsPerSide
    },
    datasets: snapshot.datasets.map((dataset) => ({
      symbol: dataset.instrumentId,
      instrumentName: dataset.instrumentName,
      qualityStatus: dataset.qualityStatus,
      provider: snapshot.source.provider,
      interval: snapshot.source.interval,
      skippedRows: dataset.providerSkippedRows,
      providerError: dataset.providerError,
      candles: dataset.candles.map((candle) => [
        candle[0],
        candle[1],
        candle[2],
        candle[3],
        candle[4],
        candle[5] === "NON_FINITE_VOLUME" ? "NON_FINITE_VOLUME" : candle[5]
      ])
    }))
  });
  const calculatedFingerprint = createHash("sha256").update(fingerprintInput).digest("hex");
  if (calculatedFingerprint !== snapshot.inputFingerprint) {
    fail("Snapshot input fingerprint verification failed — simulator inputs or source metadata changed.");
  }
  if (typeof raw.snapshotChecksum !== "string" || !/^[a-f0-9]{64}$/.test(raw.snapshotChecksum)) {
    fail("Snapshot archive checksum is missing or malformed.");
  }
  const snapshotChecksumInput = JSON.stringify({
    schemaVersion: 1,
    format: snapshot.format,
    formatVersion: snapshot.formatVersion,
    snapshotId: snapshot.snapshotId,
    inputFingerprint: snapshot.inputFingerprint,
    createdAt: snapshot.createdAt,
    retrievedAt: snapshot.retrievedAt
  });
  const calculatedSnapshotChecksum = createHash("sha256").update(snapshotChecksumInput).digest("hex");
  if (calculatedSnapshotChecksum !== snapshot.snapshotChecksum) {
    fail("Snapshot archive checksum verification failed — archive timestamps or metadata changed.");
  }
  return snapshot;
}

function toCandle(tuple: SnapshotCandle): Candle {
  return {
    time: tuple[0],
    open: tuple[1],
    high: tuple[2],
    low: tuple[3],
    close: tuple[4],
    volume: tuple[5] === "NON_FINITE_VOLUME" ? Number.NaN : tuple[5]
  };
}

export function runBacktestFromSnapshot(rawSnapshot: unknown): BacktestResponse {
  const snapshot = validateSnapshot(rawSnapshot);
  const datasetReports: HistoricalDataQualityReport[] = snapshot.datasets.map((dataset) => {
    const candles = dataset.candles.map(toCandle);
    return assessHistoricalDataset({
      metadata: {
        provider: snapshot.source.provider,
        sourceKind: snapshot.source.sourceKind,
        exchange: snapshot.source.exchange,
        instrumentId: dataset.instrumentId,
        interval: snapshot.source.interval,
        timezone: snapshot.source.timezone,
        retrievedAt: snapshot.retrievedAt,
        priceAdjustment: snapshot.source.priceAdjustment,
        snapshotId: null,
        providerError: dataset.providerError,
        providerSkippedRows: dataset.providerSkippedRows
      },
      candles
    }, {
      minimumBars: dataset.instrumentId === "^NSEI" ? 205 : 200,
      requireVolume: dataset.instrumentId !== "^NSEI"
    });
  });
  for (const dataset of snapshot.datasets) {
    const report = datasetReports.find((item) => item.instrumentId === dataset.instrumentId);
    if (!report || report.status !== dataset.qualityStatus) {
      fail("Snapshot integrity check failed — the saved data-quality status does not match the archived candle inputs.");
    }
  }
  const qualityBySymbol = new Map(datasetReports.map((report) => [report.instrumentId, report]));
  const indexDataset = snapshot.datasets[0];
  const indexQuality = indexDataset ? qualityBySymbol.get(indexDataset.instrumentId) : undefined;
  const indexCandles = indexDataset?.candles.map(toCandle) ?? [];
  if (!indexDataset || !indexQuality || indexQuality.status === "FAIL" || indexCandles.length < 205) {
    const reasons = indexQuality?.issues.map((issue) => issue.message).join(" ");
    fail("Snapshot Nifty history failed data-quality checks or has fewer than 205 completed daily candles. " + (reasons ?? ""));
  }

  const warnings: string[] = [];
  const addQualityWarnings = (symbol: string, report: HistoricalDataQualityReport | undefined) => {
    if (!report || report.status !== "LIMITED") return;
    const messages = report.issues
      .filter((issue) => issue.severity === "WARNING")
      .map((issue) => issue.message);
    if (messages.length > 0) warnings.push(symbol + " (" + report.provider + "): " + messages.join(" "));
  };
  addQualityWarnings(indexDataset.instrumentId, indexQuality);

  const stocks: BacktestStock[] = [];
  for (const dataset of snapshot.datasets.slice(1)) {
    const quality = qualityBySymbol.get(dataset.instrumentId);
    if (dataset.providerError || !quality || quality.status === "FAIL" || dataset.candles.length < 200) {
      const reasons = quality?.issues.map((issue) => issue.message).join(" ");
      warnings.push(
        dataset.instrumentId + ": " +
        (dataset.providerError || reasons || "historical data failed quality checks or had fewer than 200 candles") +
        "; excluded from this run."
      );
      continue;
    }
    addQualityWarnings(dataset.instrumentId, quality);
    stocks.push({
      symbol: dataset.instrumentId,
      name: dataset.instrumentName,
      candles: dataset.candles.map(toCandle)
    });
  }
  if (stocks.length === 0) fail("No stock histories in this snapshot pass the data-quality checks.");

  const expectedStartDate = snapshot.requestedPeriod.startDate;
  const expectedEndDate = snapshot.requestedPeriod.endDate;
  const marketFirstDate = indiaDate(indexCandles[0]!.time);
  const marketLastDate = indiaDate(indexCandles.at(-1)!.time);
  const todayIndia = indiaDate(Date.parse(snapshot.retrievedAt));
  const sessionAuditEndDate = previousIsoDate(todayIndia) ?? expectedEndDate;
  const auditEndDate = sessionAuditEndDate < expectedEndDate ? sessionAuditEndDate : expectedEndDate;
  const marketSessionCoverage = auditNseDailySessionCoverage(
    expectedStartDate,
    auditEndDate,
    indexCandles.map((candle) => indiaDate(candle.time))
  );
  const requestedDays = Math.max(1, calendarDays(expectedEndDate, expectedStartDate));
  const actualDays = Math.max(0, calendarDays(marketLastDate, marketFirstDate));
  const marketCoveragePct = Math.max(0, Math.min(100, Math.round((actualDays / requestedDays) * 1000) / 10));
  const startLagDays = calendarDays(marketFirstDate, expectedStartDate);
  const endLagDays = calendarDays(expectedEndDate, marketLastDate);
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
      stock.candles.length >= indexCandles.length * 0.8;
  });

  const sharedOptions = {
    yearsRequested: snapshot.requestedYears,
    capitalInr: snapshot.parameters.capitalInr,
    requestedRiskInr: snapshot.parameters.riskPerTradeInr,
    costBpsPerSide: snapshot.parameters.costBpsPerSide,
    indexCandles,
    stocks,
    warnings
  };
  const fullResult = simulateBacktest(sharedOptions);
  const fullStartIndex = indexCandles.findIndex((bar) => indiaDate(bar.time) >= fullResult.period.startDate);
  const evaluationStartIndex = Math.min(
    indexCandles.length - 2,
    Math.max(fullStartIndex + 1, fullStartIndex + Math.floor((indexCandles.length - fullStartIndex) * 0.75))
  );
  const evaluationStartDate = indiaDate(indexCandles[evaluationStartIndex]!.time);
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
      `Nifty history does not cover the requested ${snapshot.requestedYears}-year window: requested ${expectedStartDate} to ${expectedEndDate}, received ${marketFirstDate} to ${marketLastDate}.`
    );
  }
  if (marketSessionCoverage.status === "FAIL") {
    const examples = marketSessionCoverage.missingSessionDates.slice(0, 5).join(", ");
    coverageReasons.push(
      `Nifty history is missing ${marketSessionCoverage.missingSessionCount} expected NSE trading session(s) between ${expectedStartDate} and ${auditEndDate}; first missing date(s): ${examples}.`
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
    actualMarketCandles: indexCandles.length,
    symbolsRequested: snapshot.datasets.length - 1,
    symbolsLoaded: stocks.length,
    symbolsWithFullWindow: fullWindowStocks.length,
    symbolsExcluded: snapshot.datasets.length - 1 - stocks.length,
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
  fullResult.runMetadata = {
    runId: "bt_" + snapshot.inputFingerprint.slice(0, 20),
    inputFingerprint: snapshot.inputFingerprint,
    fingerprintAlgorithm: "SHA-256",
    engineVersion: snapshot.engineVersion,
    dataValidationVersion: snapshot.dataValidationVersion,
    strategyVersion: snapshot.strategyVersion,
    requestedYears: snapshot.requestedYears,
    requestedPeriod: snapshot.requestedPeriod,
    parameters: snapshot.parameters,
    note: "SHA-256 verified archived simulator inputs were replayed without fetching a market-data provider. Source remains unofficial and price adjustment is unknown."
  };
  fullResult.dataSource = "Archived Yahoo Finance daily candles (unofficial; SHA-256 input verified)";
  return fullResult;
}
