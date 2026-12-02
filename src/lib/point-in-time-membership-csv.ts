import type { PitMembershipChange, PitSourceReference } from "./point-in-time-membership.js";

export type PitSourceFileHash = { name: string; sha256: string };
export type PitCsvIssue = {
  lineNumber: number | null;
  code: string;
  severity: "WARNING" | "ERROR";
  message: string;
};

export type PitBaselineCsvResult = {
  symbols: string[];
  sourceRows: number;
  acceptedRows: number;
  ignoredNonEquityRows: number;
  issues: PitCsvIssue[];
};

export type PitChangeLedgerCsvResult = {
  changes: PitMembershipChange[];
  sourceRows: number;
  acceptedRows: number;
  issues: PitCsvIssue[];
};

type CsvGridResult = { rows: string[][]; issues: PitCsvIssue[] };

function parseCsvGrid(csv: string): CsvGridResult {
  const text = csv.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  const issues: PitCsvIssue[] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  let rowNumber = 1;

  for (let index = 0; index < text.length; index += 1) {
    const character = text[index]!;
    if (character === '"') {
      if (quoted && text[index + 1] === '"') {
        field += '"';
        index += 1;
      } else {
        quoted = !quoted;
      }
    } else if (character === "," && !quoted) {
      row.push(field.trim());
      field = "";
    } else if ((character === "\n" || character === "\r") && !quoted) {
      if (character === "\r" && text[index + 1] === "\n") index += 1;
      row.push(field.trim());
      if (row.some((cell) => cell.trim() !== "")) rows.push(row);
      row = [];
      field = "";
      rowNumber += 1;
    } else {
      field += character;
    }
  }

  if (quoted) {
    issues.push({
      lineNumber: rowNumber,
      code: "MALFORMED_CSV",
      severity: "ERROR",
      message: "CSV contains an unterminated quoted field."
    });
    return { rows, issues };
  }
  row.push(field.trim());
  if (row.some((cell) => cell.trim() !== "")) rows.push(row);
  return { rows, issues };
}

function buildHeader(rows: string[][], required: string[]): {
  header: Map<string, number> | null;
  issues: PitCsvIssue[];
} {
  const issues: PitCsvIssue[] = [];
  if (rows.length === 0) {
    return {
      header: null,
      issues: [{ lineNumber: 1, code: "EMPTY_CSV", severity: "ERROR", message: "CSV has no header or data rows." }]
    };
  }
  const normalized = rows[0]!.map((cell) => cell.trim().toUpperCase().replace(/\s+/g, "_"));
  const duplicate = normalized.filter((name, index) => normalized.indexOf(name) !== index);
  if (duplicate.length > 0) {
    issues.push({
      lineNumber: 1,
      code: "DUPLICATE_HEADER",
      severity: "ERROR",
      message: "CSV contains duplicate column names: " + [...new Set(duplicate)].join(", ") + "."
    });
  }
  const header = new Map<string, number>();
  normalized.forEach((name, index) => header.set(name, index));
  const missing = required.filter((name) => !header.has(name));
  if (missing.length > 0) {
    issues.push({
      lineNumber: 1,
      code: "MISSING_HEADER",
      severity: "ERROR",
      message: "CSV is missing required columns: " + missing.join(", ") + "."
    });
  }
  return { header: issues.length > 0 ? null : header, issues };
}

const SYMBOL = /^[A-Z0-9&.\-]+$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function validIsoDate(value: string): boolean {
  if (!ISO_DATE.test(value)) return false;
  const parsed = new Date(value + "T00:00:00Z");
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export function parsePitBaselineCsv(csv: string): PitBaselineCsvResult {
  const grid = parseCsvGrid(csv);
  const result: PitBaselineCsvResult = {
    symbols: [],
    sourceRows: Math.max(0, grid.rows.length - 1),
    acceptedRows: 0,
    ignoredNonEquityRows: 0,
    issues: [...grid.issues]
  };
  if (grid.issues.some((issue) => issue.severity === "ERROR")) return result;

  const built = buildHeader(grid.rows, ["SYMBOL"]);
  result.issues.push(...built.issues);
  const header = built.header;
  if (!header) return result;
  const symbolIndex = header.get("SYMBOL")!;
  const seriesIndex = header.get("SERIES");
  const symbols = new Set<string>();

  for (let index = 1; index < grid.rows.length; index += 1) {
    const lineNumber = index + 1;
    const row = grid.rows[index]!;
    if (row.length !== header.size) {
      result.issues.push({
        lineNumber,
        code: "ROW_WIDTH_MISMATCH",
        severity: "ERROR",
        message: "Row has " + row.length + " columns; expected " + header.size + "."
      });
      continue;
    }
    const symbol = (row[symbolIndex] ?? "").trim().toUpperCase();
    const series = seriesIndex === undefined ? "EQ" : (row[seriesIndex] ?? "").trim().toUpperCase();
    if (series && series !== "EQ") {
      result.ignoredNonEquityRows += 1;
      result.issues.push({
        lineNumber,
        code: "NON_EQUITY_SERIES",
        severity: "WARNING",
        message: "Excluded " + symbol + " because its series is " + series + ", not EQ."
      });
      continue;
    }
    if (!SYMBOL.test(symbol)) {
      result.issues.push({
        lineNumber,
        code: "INVALID_SYMBOL",
        severity: "ERROR",
        message: "Constituent row has an empty or invalid symbol."
      });
      continue;
    }
    if (symbols.has(symbol)) {
      result.issues.push({
        lineNumber,
        code: "DUPLICATE_SYMBOL",
        severity: "ERROR",
        message: "Constituent snapshot contains duplicate symbol " + symbol + "."
      });
      continue;
    }
    symbols.add(symbol);
  }

  result.symbols = [...symbols].sort();
  result.acceptedRows = result.symbols.length;
  if (result.symbols.length === 0) {
    result.issues.push({
      lineNumber: null,
      code: "NO_CONSTITUENTS",
      severity: "ERROR",
      message: "No valid EQ constituent symbols were found in the baseline CSV."
    });
  }
  return result;
}

export function parsePitChangeLedgerCsv(
  csv: string,
  sourceFiles: readonly PitSourceFileHash[]
): PitChangeLedgerCsvResult {
  const grid = parseCsvGrid(csv);
  const result: PitChangeLedgerCsvResult = {
    changes: [],
    sourceRows: Math.max(0, grid.rows.length - 1),
    acceptedRows: 0,
    issues: [...grid.issues]
  };
  if (grid.issues.some((issue) => issue.severity === "ERROR")) return result;

  const required = [
    "INDEX_ID", "EFFECTIVE_DATE", "ACTION", "SYMBOL",
    "SOURCE_FILE_NAME", "SOURCE_TITLE", "SOURCE_URL", "PUBLISHED_DATE"
  ];
  const built = buildHeader(grid.rows, required);
  result.issues.push(...built.issues);
  const header = built.header;
  if (!header) return result;

  const sourceMap = new Map<string, PitSourceFileHash>();
  const referencedSourceFiles = new Set<string>();
  for (const file of sourceFiles) {
    const key = file.name.trim().toLowerCase();
    if (!key || sourceMap.has(key)) {
      result.issues.push({
        lineNumber: null,
        code: "DUPLICATE_SOURCE_FILE",
        severity: "ERROR",
        message: "Uploaded source documents must have unique filenames."
      });
      continue;
    }
    sourceMap.set(key, file);
  }

  for (let index = 1; index < grid.rows.length; index += 1) {
    const lineNumber = index + 1;
    const row = grid.rows[index]!;
    if (row.length !== header.size) {
      result.issues.push({
        lineNumber,
        code: "ROW_WIDTH_MISMATCH",
        severity: "ERROR",
        message: "Row has " + row.length + " columns; expected " + header.size + "."
      });
      continue;
    }
    const value = (name: string) => (row[header.get(name)!] ?? "").trim();
    const indexId = value("INDEX_ID").toUpperCase();
    const effectiveDate = value("EFFECTIVE_DATE");
    const action = value("ACTION").toUpperCase();
    const symbol = value("SYMBOL").toUpperCase();
    const sourceFileName = value("SOURCE_FILE_NAME");
    const sourceTitle = value("SOURCE_TITLE");
    const sourceUrl = value("SOURCE_URL");
    const publishedDate = value("PUBLISHED_DATE") || null;

    let invalid = false;
    if (!/^[A-Z0-9_\-]+$/.test(indexId)) {
      result.issues.push({ lineNumber, code: "INVALID_INDEX_ID", severity: "ERROR", message: "INDEX_ID is empty or invalid." });
      invalid = true;
    }
    if (!validIsoDate(effectiveDate)) {
      result.issues.push({ lineNumber, code: "INVALID_EFFECTIVE_DATE", severity: "ERROR", message: "EFFECTIVE_DATE must be a real YYYY-MM-DD date." });
      invalid = true;
    }
    if (action !== "ADD" && action !== "REMOVE") {
      result.issues.push({ lineNumber, code: "INVALID_ACTION", severity: "ERROR", message: "ACTION must be ADD or REMOVE." });
      invalid = true;
    }
    if (!SYMBOL.test(symbol)) {
      result.issues.push({ lineNumber, code: "INVALID_SYMBOL", severity: "ERROR", message: "SYMBOL is empty or invalid." });
      invalid = true;
    }
    if (!sourceFileName || !sourceTitle || !sourceUrl) {
      result.issues.push({ lineNumber, code: "MISSING_SOURCE_REFERENCE", severity: "ERROR", message: "SOURCE_FILE_NAME, SOURCE_TITLE and SOURCE_URL are required for every event." });
      invalid = true;
    }
    if (publishedDate !== null && !validIsoDate(publishedDate)) {
      result.issues.push({ lineNumber, code: "INVALID_PUBLISHED_DATE", severity: "ERROR", message: "PUBLISHED_DATE must be blank or a real YYYY-MM-DD date." });
      invalid = true;
    }
    const sourceFile = sourceMap.get(sourceFileName.toLowerCase());
    if (!sourceFile) {
      result.issues.push({
        lineNumber,
        code: "SOURCE_DOCUMENT_NOT_UPLOADED",
        severity: "ERROR",
        message: "The referenced original source document was not uploaded: " + sourceFileName + "."
      });
      invalid = true;
    } else if (!/^[a-f0-9]{64}$/i.test(sourceFile.sha256)) {
      result.issues.push({
        lineNumber,
        code: "SOURCE_CHECKSUM_INVALID",
        severity: "ERROR",
        message: "The uploaded source document does not have a valid SHA-256 checksum."
      });
      invalid = true;
    }
    if (invalid || !sourceFile) continue;

    const source: PitSourceReference = {
      title: sourceTitle,
      url: sourceUrl,
      publishedDate,
      sha256: sourceFile.sha256
    };
    referencedSourceFiles.add(sourceFileName.toLowerCase());
    result.changes.push({
      indexId,
      effectiveDate,
      action: action as "ADD" | "REMOVE",
      symbol,
      source
    });
  }

  for (const [fileName] of sourceMap) {
    if (!referencedSourceFiles.has(fileName)) {
      result.issues.push({
        lineNumber: null,
        code: "UNREFERENCED_SOURCE_DOCUMENT",
        severity: "WARNING",
        message: "Uploaded circular " + fileName + " is not referenced by any accepted ADD/REMOVE ledger row. Review whether it documents an event that was omitted from the ledger."
      });
    }
  }

  result.acceptedRows = result.changes.length;
  return result;
}
