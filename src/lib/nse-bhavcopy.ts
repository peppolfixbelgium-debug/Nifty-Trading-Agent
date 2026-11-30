export const NSE_CASH_MARKET_SERIES = ["EQ", "SM", "BE", "BZ", "ST"] as const;

export type NseCashMarketSeries = typeof NSE_CASH_MARKET_SERIES[number];

export type NseBhavcopyRow = {
  symbol: string;
  series: NseCashMarketSeries;
  date: string;
  previousClose: number | null;
  open: number;
  high: number;
  low: number;
  close: number;
  last: number | null;
  averagePrice: number | null;
  volumeShares: number;
  turnoverInr: number;
  numberOfTrades: number;
  deliveryQuantity: number | null;
  deliveryPct: number | null;
};

export type NseBhavcopyIssue = {
  code:
    | "EMPTY_FILE"
    | "INVALID_HEADER"
    | "INVALID_CSV"
    | "INVALID_ROW"
    | "FILE_DATE_MISMATCH"
    | "DUPLICATE_ROW"
    | "CONFLICTING_DUPLICATE"
    | "NO_SUPPORTED_ROWS";
  lineNumber: number | null;
  message: string;
  severity: "WARNING" | "ERROR";
};

export type NseBhavcopyParseResult = {
  status: "PASS" | "LIMITED" | "FAIL";
  fileDate: string | null;
  sourceRowCount: number;
  acceptedRowCount: number;
  ignoredSeriesRowCount: number;
  rejectedRowCount: number;
  duplicateRowCount: number;
  rows: NseBhavcopyRow[];
  issues: NseBhavcopyIssue[];
};

const REQUIRED_COLUMNS = [
  "SYMBOL",
  "SERIES",
  "DATE1",
  "OPEN_PRICE",
  "HIGH_PRICE",
  "LOW_PRICE",
  "CLOSE_PRICE",
  "TTL_TRD_QNTY",
  "TURNOVER_LACS",
  "NO_OF_TRADES"
] as const;

const MONTHS: Record<string, string> = {
  JAN: "01", FEB: "02", MAR: "03", APR: "04",
  MAY: "05", JUN: "06", JUL: "07", AUG: "08",
  SEP: "09", OCT: "10", NOV: "11", DEC: "12"
};

function parseCsvLine(line: string): string[] {
  const values: string[] = [];
  let value = "";
  let quoted = false;

  for (let index = 0; index < line.length; index += 1) {
    const character = line[index]!;
    if (character === '"') {
      if (quoted && line[index + 1] === '"') {
        value += '"';
        index += 1;
      } else {
        quoted = !quoted;
      }
    } else if (character === "," && !quoted) {
      values.push(value);
      value = "";
    } else {
      value += character;
    }
  }

  if (quoted) throw new Error("Unterminated quoted CSV field.");
  values.push(value);
  return values.map((item) => item.trim());
}

function parseNseDate(value: string): string | null {
  const match = /^(\d{1,2})-([A-Z]{3})-(\d{4})$/i.exec(value.trim());
  if (!match) return null;
  const month = MONTHS[match[2]!.toUpperCase()];
  if (!month) return null;
  const day = match[1]!.padStart(2, "0");
  const iso = match[3] + "-" + month + "-" + day;
  const parsed = new Date(iso + "T00:00:00Z");
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === iso ? iso : null;
}

function parseRequiredNumber(value: string | undefined, field: string): number {
  const cleaned = (value ?? "").replace(/,/g, "").trim();
  if (!cleaned || cleaned === "-") throw new Error(field + " is missing.");
  const number = Number(cleaned);
  if (!Number.isFinite(number)) throw new Error(field + " is not a finite number.");
  return number;
}

function parseOptionalNumber(value: string | undefined, field: string): number | null {
  const cleaned = (value ?? "").replace(/,/g, "").trim();
  if (!cleaned || cleaned === "-") return null;
  const number = Number(cleaned);
  if (!Number.isFinite(number)) throw new Error(field + " is not a finite number.");
  return number;
}

function toRow(
  fields: string[],
  columns: Map<string, number>,
  expectedDate?: string
): { row: NseBhavcopyRow | null; ignoredSeries: boolean } {
  const read = (name: string) => {
    const index = columns.get(name);
    return index === undefined ? undefined : fields[index];
  };

  const symbol = (read("SYMBOL") ?? "").trim().toUpperCase();
  if (!/^[A-Z0-9&.\-]+$/.test(symbol)) throw new Error("SYMBOL is missing or contains unsupported characters.");

  const series = (read("SERIES") ?? "").trim().toUpperCase();
  if (!(NSE_CASH_MARKET_SERIES as readonly string[]).includes(series)) {
    return { row: null, ignoredSeries: true };
  }

  const date = parseNseDate(read("DATE1") ?? "");
  if (!date) throw new Error("DATE1 is not a valid DD-MMM-YYYY date.");
  if (expectedDate && date !== expectedDate) {
    throw new Error("DATE1 " + date + " does not match expected file date " + expectedDate + ".");
  }

  const open = parseRequiredNumber(read("OPEN_PRICE"), "OPEN_PRICE");
  const high = parseRequiredNumber(read("HIGH_PRICE"), "HIGH_PRICE");
  const low = parseRequiredNumber(read("LOW_PRICE"), "LOW_PRICE");
  const close = parseRequiredNumber(read("CLOSE_PRICE"), "CLOSE_PRICE");
  const volumeShares = parseRequiredNumber(read("TTL_TRD_QNTY"), "TTL_TRD_QNTY");
  const turnoverLacs = parseRequiredNumber(read("TURNOVER_LACS"), "TURNOVER_LACS");
  const numberOfTrades = parseRequiredNumber(read("NO_OF_TRADES"), "NO_OF_TRADES");

  if (open <= 0 || high <= 0 || low <= 0 || close <= 0) {
    throw new Error("OHLC values must all be greater than zero.");
  }
  if (high < Math.max(open, low, close) || low > Math.min(open, high, close)) {
    throw new Error("OHLC relationship is invalid: high must cover open/low/close and low must not exceed them.");
  }
  if (!Number.isInteger(volumeShares) || volumeShares < 0) {
    throw new Error("TTL_TRD_QNTY must be a non-negative integer.");
  }
  if (turnoverLacs < 0) throw new Error("TURNOVER_LACS must be non-negative.");
  if (!Number.isInteger(numberOfTrades) || numberOfTrades < 0) {
    throw new Error("NO_OF_TRADES must be a non-negative integer.");
  }

  const previousClose = parseOptionalNumber(read("PREV_CLOSE"), "PREV_CLOSE");
  const last = parseOptionalNumber(read("LAST_PRICE"), "LAST_PRICE");
  const averagePrice = parseOptionalNumber(read("AVG_PRICE"), "AVG_PRICE");
  const deliveryQuantity = parseOptionalNumber(read("DELIV_QTY"), "DELIV_QTY");
  const deliveryPct = parseOptionalNumber(read("DELIV_PER"), "DELIV_PER");

  for (const [field, value] of [
    ["PREV_CLOSE", previousClose],
    ["LAST_PRICE", last],
    ["AVG_PRICE", averagePrice]
  ] as const) {
    if (value !== null && value <= 0) throw new Error(field + " must be greater than zero when present.");
  }
  if (deliveryQuantity !== null && (!Number.isInteger(deliveryQuantity) || deliveryQuantity < 0)) {
    throw new Error("DELIV_QTY must be a non-negative integer when present.");
  }
  if (deliveryPct !== null && (deliveryPct < 0 || deliveryPct > 100)) {
    throw new Error("DELIV_PER must be between zero and 100 when present.");
  }

  return {
    ignoredSeries: false,
    row: {
      symbol,
      series: series as NseCashMarketSeries,
      date,
      previousClose,
      open,
      high,
      low,
      close,
      last,
      averagePrice,
      volumeShares,
      turnoverInr: turnoverLacs * 100_000,
      numberOfTrades,
      deliveryQuantity,
      deliveryPct
    }
  };
}

function rowSignature(row: NseBhavcopyRow): string {
  return JSON.stringify(row);
}

export function parseNseBhavcopy(
  csv: string,
  expectedDate?: string
): NseBhavcopyParseResult {
  const result: NseBhavcopyParseResult = {
    status: "FAIL",
    fileDate: expectedDate ?? null,
    sourceRowCount: 0,
    acceptedRowCount: 0,
    ignoredSeriesRowCount: 0,
    rejectedRowCount: 0,
    duplicateRowCount: 0,
    rows: [],
    issues: []
  };

  if (expectedDate) {
    const expected = new Date(expectedDate + "T00:00:00Z");
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(expectedDate) ||
      !Number.isFinite(expected.getTime()) ||
      expected.toISOString().slice(0, 10) !== expectedDate
    ) {
      result.issues.push({
        code: "FILE_DATE_MISMATCH",
        lineNumber: null,
        message: "Expected file date must be a valid ISO calendar date.",
        severity: "ERROR"
      });
      return result;
    }
  }

  const trimmed = csv.replace(/^\uFEFF/, "").trim();
  if (!trimmed) {
    result.issues.push({
      code: "EMPTY_FILE",
      lineNumber: null,
      message: "Bhavcopy file is empty.",
      severity: "ERROR"
    });
    return result;
  }

  const lines = trimmed.split(/\r?\n/);
  let header: string[];
  try {
    header = parseCsvLine(lines[0]!).map((value) => value.toUpperCase());
  } catch (error) {
    result.issues.push({
      code: "INVALID_CSV",
      lineNumber: 1,
      message: error instanceof Error ? error.message : "Could not parse CSV header.",
      severity: "ERROR"
    });
    return result;
  }

  const duplicateHeaders = header.filter((value, index) => header.indexOf(value) !== index);
  if (duplicateHeaders.length > 0) {
    result.issues.push({
      code: "INVALID_HEADER",
      lineNumber: 1,
      message: "Duplicate NSE bhavcopy columns: " + [...new Set(duplicateHeaders)].join(", ") + ".",
      severity: "ERROR"
    });
    return result;
  }
  const columns = new Map<string, number>();
  header.forEach((value, index) => columns.set(value, index));
  const missing = REQUIRED_COLUMNS.filter((name) => !columns.has(name));
  if (missing.length > 0) {
    result.issues.push({
      code: "INVALID_HEADER",
      lineNumber: 1,
      message: "Missing required NSE bhavcopy columns: " + missing.join(", ") + ".",
      severity: "ERROR"
    });
    return result;
  }

  const accepted = new Map<string, NseBhavcopyRow>();
  const conflicted = new Set<string>();
  let discoveredFileDate: string | null = null;

  for (let lineIndex = 1; lineIndex < lines.length; lineIndex += 1) {
    const line = lines[lineIndex]!.trim();
    if (!line) continue;
    result.sourceRowCount += 1;
    const lineNumber = lineIndex + 1;

    let fields: string[];
    try {
      fields = parseCsvLine(line);
    } catch (error) {
      result.rejectedRowCount += 1;
      result.issues.push({
        code: "INVALID_CSV",
        lineNumber,
        message: error instanceof Error ? error.message : "Could not parse CSV row.",
        severity: "WARNING"
      });
      continue;
    }

    if (fields.length !== header.length) {
      result.rejectedRowCount += 1;
      result.issues.push({
        code: "INVALID_ROW",
        lineNumber,
        message: "CSV row has " + fields.length + " columns; expected " + header.length + ".",
        severity: "WARNING"
      });
      continue;
    }

    try {
      const converted = toRow(fields, columns, expectedDate);
      if (converted.ignoredSeries) {
        result.ignoredSeriesRowCount += 1;
        continue;
      }
      const row = converted.row;
      if (!row) throw new Error("Supported series row was not produced.");
      if (discoveredFileDate === null) discoveredFileDate = row.date;
      else if (!expectedDate && discoveredFileDate !== row.date) {
        throw new Error("File contains more than one DATE1 value: " + discoveredFileDate + " and " + row.date + ".");
      }

      const key = row.symbol + "|" + row.series + "|" + row.date;
      if (conflicted.has(key)) {
        result.rejectedRowCount += 1;
        continue;
      }
      const existing = accepted.get(key);
      if (existing) {
        if (rowSignature(existing) === rowSignature(row)) {
          result.duplicateRowCount += 1;
          result.issues.push({
            code: "DUPLICATE_ROW",
            lineNumber,
            message: "Identical duplicate for " + key + "; kept one copy and marked the file LIMITED.",
            severity: "WARNING"
          });
        } else {
          accepted.delete(key);
          conflicted.add(key);
          result.duplicateRowCount += 1;
          result.rejectedRowCount += 2;
          result.issues.push({
            code: "CONFLICTING_DUPLICATE",
            lineNumber,
            message: "Conflicting prices for " + key + "; all rows for this key were excluded.",
            severity: "ERROR"
          });
        }
        continue;
      }
      accepted.set(key, row);
    } catch (error) {
      result.rejectedRowCount += 1;
      const message = error instanceof Error ? error.message : "Invalid NSE bhavcopy row.";
      const dateMismatch = message.startsWith("DATE1 ") || message.startsWith("File contains more than one DATE1");
      result.issues.push({
        code: dateMismatch ? "FILE_DATE_MISMATCH" : "INVALID_ROW",
        lineNumber,
        message,
        severity: dateMismatch ? "ERROR" : "WARNING"
      });
    }
  }

  result.rows = [...accepted.values()].sort((a, b) =>
    a.symbol.localeCompare(b.symbol) || a.series.localeCompare(b.series)
  );
  result.acceptedRowCount = result.rows.length;
  result.fileDate = expectedDate ?? discoveredFileDate;
  if (result.rows.length === 0) {
    result.issues.push({
      code: "NO_SUPPORTED_ROWS",
      lineNumber: null,
      message: "No supported NSE cash-market rows passed validation.",
      severity: "ERROR"
    });
  }

  const hasErrors = result.issues.some((issue) => issue.severity === "ERROR");
  const hasWarnings = result.issues.some((issue) => issue.severity === "WARNING");
  result.status = result.rows.length === 0 || hasErrors
    ? "FAIL"
    : hasWarnings
      ? "LIMITED"
      : "PASS";
  return result;
}
