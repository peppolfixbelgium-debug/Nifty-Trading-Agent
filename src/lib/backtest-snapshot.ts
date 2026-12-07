export type SnapshotCandle = [
  timestampMs: number,
  open: number,
  high: number,
  low: number,
  close: number,
  volume: number | null | "NON_FINITE_VOLUME"
];

export type BacktestDataSnapshot = {
  format: "nifty-trading-agent/backtest-input-snapshot";
  formatVersion: 1;
  snapshotId: string;
  inputFingerprint: string;
  snapshotChecksum: string;
  createdAt: string;
  retrievedAt: string;
  engineVersion: string;
  dataValidationVersion: string;
  strategyVersion: string;
  requestedPeriod: { startDate: string; endDate: string };
  requestedYears: 3 | 5;
  parameters: {
    capitalInr: number;
    riskPerTradeInr: number;
    costBpsPerSide: number;
  };
  source: {
    provider: "Yahoo Finance chart endpoint";
    sourceKind: "unofficial";
    exchange: "NSE";
    interval: "1d";
    timezone: "Asia/Kolkata";
    priceAdjustment: "unknown";
    calendarVersion: string;
  };
  datasetCount: number;
  candleCount: number;
  datasets: Array<{
    instrumentId: string;
    instrumentName: string;
    qualityStatus: "PASS" | "LIMITED" | "FAIL" | "UNKNOWN";
    providerError: string | null;
    providerSkippedRows: number;
    candleCount: number;
    candles: SnapshotCandle[];
  }>;
};
