import type { Candle } from "./types.js";

export type HistoricalSourceKind = "official" | "unofficial" | "user-supplied" | "unknown";
export type PriceAdjustmentStatus = "adjusted" | "unadjusted" | "unknown";

export type HistoricalDataMetadata = {
  provider: string;
  sourceKind: HistoricalSourceKind;
  exchange: "NSE" | "BSE" | "OTHER" | "UNKNOWN";
  instrumentId: string;
  interval: string;
  timezone: string;
  retrievedAt: string;
  priceAdjustment: PriceAdjustmentStatus;
  snapshotId?: string | null;
  providerError?: string | null;
  providerSkippedRows?: number;
};

export type HistoricalDataset = {
  metadata: HistoricalDataMetadata;
  candles: Candle[];
};

export type DataQualityIssue = {
  code:
    | "EMPTY_DATASET"
    | "TOO_FEW_BARS"
    | "INVALID_TIMESTAMP"
    | "DUPLICATE_TIMESTAMP"
    | "OUT_OF_ORDER_TIMESTAMP"
    | "INVALID_OHLC"
    | "INVALID_VOLUME"
    | "MISSING_VOLUME"
    | "UNVERIFIED_SOURCE"
    | "UNADJUSTED_PRICES"
    | "UNKNOWN_ADJUSTMENT"
    | "INCOMPLETE_METADATA"
    | "PROVIDER_ERROR"
    | "PROVIDER_ROWS_SKIPPED";
  severity: "ERROR" | "WARNING";
  message: string;
};

export type HistoricalDataQualityReport = {
  status: "PASS" | "LIMITED" | "FAIL";
  provider: string;
  instrumentId: string;
  interval: string;
  sourceKind: HistoricalSourceKind;
  exchange: HistoricalDataMetadata["exchange"];
  priceAdjustment: PriceAdjustmentStatus;
  retrievedAt: string;
  snapshotId: string | null;
  providerSkippedRows: number;
  candleCount: number;
  validCandleCount: number;
  duplicateTimestampCount: number;
  outOfOrderTimestampCount: number;
  invalidTimestampCount: number;
  invalidOhlcCount: number;
  invalidVolumeCount: number;
  missingVolumeCount: number;
  issues: DataQualityIssue[];
  note: string;
};

export type HistoricalDataQualityOptions = {
  minimumBars?: number;
  /** Require a non-null volume observation on every candle (for volume-driven equity strategies). */
  requireVolume?: boolean;
};

const hasText = (value: string): boolean => value.trim().length > 0;
const finitePositive = (value: number): boolean => Number.isFinite(value) && value > 0;

/**
 * Inspects historical candles without sorting, repairing, filling or mutating them.
 *
 * The validator deliberately does not infer missing exchange sessions: that requires
 * an authoritative, segment-specific trading calendar. A data-quality PASS therefore
 * means the supplied records passed these structural checks, not that the provider,
 * licence or full market-history coverage has been independently certified.
 */
export function assessHistoricalDataset(
  dataset: HistoricalDataset,
  options: HistoricalDataQualityOptions = {}
): HistoricalDataQualityReport {
  const minimumBars = Number.isInteger(options.minimumBars) && (options.minimumBars ?? 0) > 0
    ? options.minimumBars as number
    : 1;
  const { metadata, candles } = dataset;
  const issues: DataQualityIssue[] = [];
  let validCandleCount = 0;
  let duplicateTimestampCount = 0;
  let outOfOrderTimestampCount = 0;
  let invalidTimestampCount = 0;
  let invalidOhlcCount = 0;
  let invalidVolumeCount = 0;
  let missingVolumeCount = 0;
  const seenTimestamps = new Set<number>();
  let previousTimestamp: number | null = null;

  if (candles.length === 0) {
    issues.push({
      code: "EMPTY_DATASET",
      severity: "ERROR",
      message: "The historical dataset contains no candles."
    });
  } else if (candles.length < minimumBars) {
    issues.push({
      code: "TOO_FEW_BARS",
      severity: "ERROR",
      message: `The dataset contains ${candles.length} candle(s); at least ${minimumBars} are required.`
    });
  }

  for (const candle of candles) {
    let candleValid = true;
    if (!Number.isFinite(candle.time) || candle.time <= 0) {
      invalidTimestampCount += 1;
      candleValid = false;
    } else {
      if (seenTimestamps.has(candle.time)) {
        duplicateTimestampCount += 1;
        candleValid = false;
      } else if (previousTimestamp !== null && candle.time < previousTimestamp) {
        outOfOrderTimestampCount += 1;
        candleValid = false;
      }
      seenTimestamps.add(candle.time);
      previousTimestamp = candle.time;
    }

    const validOhlc = [
      finitePositive(candle.open),
      finitePositive(candle.high),
      finitePositive(candle.low),
      finitePositive(candle.close),
      candle.high >= Math.max(candle.open, candle.close),
      candle.low <= Math.min(candle.open, candle.close),
      candle.high >= candle.low
    ].every(Boolean);
    if (!validOhlc) {
      invalidOhlcCount += 1;
      candleValid = false;
    }

    if (candle.volume === null) {
      missingVolumeCount += 1;
      if (options.requireVolume) candleValid = false;
    } else if (!Number.isFinite(candle.volume) || candle.volume < 0) {
      invalidVolumeCount += 1;
      candleValid = false;
    }

    if (candleValid) validCandleCount += 1;

  }

  if (invalidTimestampCount > 0) {
    issues.push({
      code: "INVALID_TIMESTAMP",
      severity: "ERROR",
      message: `${invalidTimestampCount} candle(s) have an invalid or non-positive timestamp.`
    });
  }
  if (duplicateTimestampCount > 0) {
    issues.push({
      code: "DUPLICATE_TIMESTAMP",
      severity: "ERROR",
      message: `${duplicateTimestampCount} duplicate timestamp(s) were found; records were not silently deduplicated.`
    });
  }
  if (outOfOrderTimestampCount > 0) {
    issues.push({
      code: "OUT_OF_ORDER_TIMESTAMP",
      severity: "ERROR",
      message: `${outOfOrderTimestampCount} candle(s) are not in strictly chronological order; records were not silently sorted.`
    });
  }
  if (invalidOhlcCount > 0) {
    issues.push({
      code: "INVALID_OHLC",
      severity: "ERROR",
      message: `${invalidOhlcCount} candle(s) contain invalid OHLC values or inconsistent high/low ranges.`
    });
  }
  if (invalidVolumeCount > 0) {
    issues.push({
      code: "INVALID_VOLUME",
      severity: "ERROR",
      message: `${invalidVolumeCount} candle(s) contain a negative or non-finite volume value.`
    });
  }

  if (options.requireVolume && missingVolumeCount > 0) {
    issues.push({
      code: "MISSING_VOLUME",
      severity: "ERROR",
      message: `${missingVolumeCount} candle(s) have no volume observation; this dataset cannot support a volume-dependent strategy.`
    });
  }

  const providerSkippedRows = Number.isInteger(metadata.providerSkippedRows) && (metadata.providerSkippedRows ?? 0) > 0
    ? metadata.providerSkippedRows as number
    : 0;
  if (providerSkippedRows > 0) {
    issues.push({
      code: "PROVIDER_ROWS_SKIPPED",
      severity: "WARNING",
      message: `${providerSkippedRows} malformed or incomplete provider row(s) were excluded before simulation; inspect source coverage and gaps.`
    });
  }

  if (metadata.providerError) {
    issues.push({
      code: "PROVIDER_ERROR",
      severity: "ERROR",
      message: metadata.providerError
    });
  }

  const metadataComplete =
    hasText(metadata.provider) &&
    hasText(metadata.instrumentId) &&
    hasText(metadata.interval) &&
    hasText(metadata.timezone) &&
    hasText(metadata.retrievedAt) &&
    Number.isFinite(Date.parse(metadata.retrievedAt)) &&
    metadata.exchange !== "UNKNOWN";
  if (!metadataComplete) {
    issues.push({
      code: "INCOMPLETE_METADATA",
      severity: "WARNING",
      message: "Provider, instrument, interval, timezone, retrieval time or exchange metadata is missing or invalid."
    });
  }

  if (metadata.sourceKind !== "official") {
    issues.push({
      code: "UNVERIFIED_SOURCE",
      severity: "WARNING",
      message: "The source is not classified as an official exchange/provider feed; results are exploratory until source coverage, terms and accuracy are verified."
    });
  }
  if (metadata.priceAdjustment === "unadjusted") {
    issues.push({
      code: "UNADJUSTED_PRICES",
      severity: "WARNING",
      message: "Prices are marked unadjusted. Corporate actions and total-return effects must be handled before relying on performance comparisons."
    });
  } else if (metadata.priceAdjustment === "unknown") {
    issues.push({
      code: "UNKNOWN_ADJUSTMENT",
      severity: "WARNING",
      message: "Price-adjustment treatment is unknown; corporate-action effects cannot be assumed to be handled."
    });
  }

  const hasErrors = issues.some((issue) => issue.severity === "ERROR");
  const hasWarnings = issues.some((issue) => issue.severity === "WARNING");
  const status = hasErrors ? "FAIL" : hasWarnings ? "LIMITED" : "PASS";

  return {
    status,
    provider: metadata.provider,
    instrumentId: metadata.instrumentId,
    interval: metadata.interval,
    sourceKind: metadata.sourceKind,
    exchange: metadata.exchange,
    priceAdjustment: metadata.priceAdjustment,
    retrievedAt: metadata.retrievedAt,
    snapshotId: metadata.snapshotId ?? null,
    providerSkippedRows,
    candleCount: candles.length,
    validCandleCount,
    duplicateTimestampCount,
    outOfOrderTimestampCount,
    invalidTimestampCount,
    invalidOhlcCount,
    invalidVolumeCount,
    missingVolumeCount,
    issues,
    note: "Structural validation only. Exchange-session gaps, historical completeness, data licensing, instrument-universe bias and corporate-action event reconciliation require separate checks."
  };
}
