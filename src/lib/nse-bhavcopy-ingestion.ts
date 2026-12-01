import type { Candle } from "./types.js";
import { auditNseBhavcopyArchive, type NseBhavcopyArchiveAudit } from "./nse-bhavcopy-archive.js";
import { parseNseBhavcopy, type NseBhavcopyParseResult } from "./nse-bhavcopy.js";

export type NseBhavcopyInputFile = { name: string; content: string };
export type NseBhavcopyInstrumentHistory = {
  symbol: string;
  candles: Candle[];
  firstDate: string;
  lastDate: string;
  sessionCount: number;
};

export type NseBhavcopyBatchResult = {
  status: "PASS" | "LIMITED" | "FAIL";
  startDate: string;
  endDate: string;
  files: NseBhavcopyParseResult[];
  archiveAudit: NseBhavcopyArchiveAudit;
  histories: NseBhavcopyInstrumentHistory[];
  totalRows: number;
  eqRows: number;
  nonEqRowsExcluded: number;
  sourceFiles: Array<{ name: string; fileDate: string | null; status: string }>;
  notes: string[];
};

/** Extract DDMMYYYY from NSE's published sec_bhavdata_full_DDMMYYYY.csv filename. */
export function nseBhavcopyDateFromFilename(filename: string): string | null {
  const match = /(?:^|\\/)sec_bhavdata_full_(\\d{2})(\\d{2})(\\d{4})\\.csv$/i.exec(filename.trim());
  if (!match) return null;
  const iso = match[3] + "-" + match[2] + "-" + match[1];
  const parsed = new Date(iso + "T00:00:00Z");
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === iso ? iso : null;
}

/**
 * Parse a user-supplied batch of official NSE cash-market EOD CSV files.
 * This is a deterministic ingestion stage only: it never downloads, silently
 * repairs, adjusts corporate actions, or marks incomplete universe coverage PASS.
 */
export function ingestNseBhavcopyBatch(
  inputs: readonly NseBhavcopyInputFile[],
  startDate: string,
  endDate: string
): NseBhavcopyBatchResult {
  const files = inputs.map((input) => {
    const expectedDate = nseBhavcopyDateFromFilename(input.name) ?? undefined;
    return parseNseBhavcopy(input.content, expectedDate);
  });
  const archiveAudit = auditNseBhavcopyArchive(startDate, endDate, files);
  const eqRows = files.flatMap((file) => file.rows.filter((row) => row.series === "EQ"));
  const bySymbol = new Map<string, Map<string, Candle>>();
  for (const row of eqRows) {
    const dateTime = Date.parse(row.date + "T12:00:00.000Z");
    const candles = bySymbol.get(row.symbol) ?? new Map<string, Candle>();
    // A symbol/date conflict is rejected by the parser for each file; this
    // guard prevents duplicate file inputs from overwriting one another.
    if (!candles.has(row.date)) {
      candles.set(row.date, {
        time: dateTime,
        open: row.open,
        high: row.high,
        low: row.low,
        close: row.close,
        volume: row.volumeShares
      });
    }
    bySymbol.set(row.symbol, candles);
  }
  const histories = [...bySymbol.entries()]
    .map(([symbol, byDate]) => {
      const candles = [...byDate.entries()]
        .sort(([dateA], [dateB]) => dateA.localeCompare(dateB))
        .map(([, candle]) => candle);
      return {
        symbol,
        candles,
        firstDate: new Date(candles[0]!.time).toISOString().slice(0, 10),
        lastDate: new Date(candles.at(-1)!.time).toISOString().slice(0, 10),
        sessionCount: candles.length
      };
    })
    .sort((a, b) => a.symbol.localeCompare(b.symbol));
  const totalRows = files.reduce((total, file) => total + file.acceptedRowCount, 0);
  const eqRowCount = eqRows.length;
  const status = archiveAudit.status === "FAIL" ? "FAIL" : "LIMITED";
  return {
    status,
    startDate,
    endDate,
    files,
    archiveAudit,
    histories,
    totalRows,
    eqRows: eqRowCount,
    nonEqRowsExcluded: totalRows - eqRowCount,
    sourceFiles: inputs.map((input, index) => ({
      name: input.name,
      fileDate: files[index]?.fileDate ?? null,
      status: files[index]?.status ?? "FAIL"
    })),
    notes: [
      "Only EQ-series rows are converted to equity candles; SME, BE, BZ and ST series are retained in the parsed source report but excluded from this standard-equity history.",
      "NSE bhavcopy prices are raw daily prices. Splits, bonuses, demergers, dividends and symbol continuity are not adjusted by this ingestion stage.",
      "The archive remains LIMITED until complete, independently verified expected-symbol membership is supplied for every session.",
      "This batch processor does not persist files or connect the resulting candles to the live backtest provider."
    ]
  };
}
