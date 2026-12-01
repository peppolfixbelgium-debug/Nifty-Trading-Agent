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
  const basename = filename.trim().replaceAll("\\", "/").split("/").at(-1) ?? "";
  const match = /^sec_bhavdata_full_(\d{2})(\d{2})(\d{4})\.csv$/i.exec(basename);
  if (!match) return null;
  const iso = match[3] + "-" + match[2] + "-" + match[1];
  const parsed = new Date(iso + "T00:00:00Z");
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === iso ? iso : null;
}
