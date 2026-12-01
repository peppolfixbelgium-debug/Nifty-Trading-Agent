import type { PitMembershipChange } from "./point-in-time-membership.js";
import type { PitSourceFileHash } from "./point-in-time-membership-csv.js";

export type PitSourceReviewStatus = "REVIEWED" | "PENDING";
export type PitSourceEventImpact = "MEMBERSHIP_CHANGE" | "NO_MEMBERSHIP_CHANGE" | "METHODOLOGY_ONLY" | "OTHER";

export type PitSourceInventoryRecord = {
  sourceFileName: string;
  sourceTitle: string;
  sourceUrl: string;
  publishedDate: string;
  reviewStatus: PitSourceReviewStatus;
  eventImpact: PitSourceEventImpact;
  reviewNotes: string;
  sha256: string;
};

export type PitSourceInventoryIssue = {
  lineNumber: number | null;
  code: string;
  severity: "WARNING" | "ERROR";
  message: string;
};

export type PitSourceInventoryResult = {
  status: "PASS" | "LIMITED" | "FAIL";
  coverageStatus: "PASS" | "LIMITED" | "FAIL";
  sourceCount: number;
  reviewedCount: number;
  pendingCount: number;
  membershipChangeSourceCount: number;
  noChangeSourceCount: number;
  methodologySourceCount: number;
  otherSourceCount: number;
  records: PitSourceInventoryRecord[];
  issues: PitSourceInventoryIssue[];
};

type CsvGrid = { rows: string[][]; issues: PitSourceInventoryIssue[] };

function parseGrid(csv: string): CsvGrid {
  const text = csv.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  const issues: PitSourceInventoryIssue[] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  let lineNumber = 1;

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
      lineNumber += 1;
    } else {
      field += character;
    }
  }
  if (quoted) {
    issues.push({ lineNumber, code: "MALFORMED_CSV", severity: "ERROR", message: "Source inventory has an unterminated quoted field." });
    return { rows, issues };
  }
  row.push(field.trim());
  if (row.some((cell) => cell.trim() !== "")) rows.push(row);
  return { rows, issues };
}

const requiredColumns = [
  "SOURCE_FILE_NAME", "SOURCE_TITLE", "SOURCE_URL", "PUBLISHED_DATE",
  "REVIEW_STATUS", "EVENT_IMPACT", "REVIEW_NOTES"
];

function validDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(value + "T00:00:00Z");
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function officialUrl(value: string): boolean {
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase();
    return url.protocol === "https:" &&
      ["niftyindices.com", "nseindia.com"].some((domain) => host === domain || host.endsWith("." + domain));
  } catch {
    return false;
  }
}

/**
 * Reconcile every uploaded circular against a manually reviewed source inventory
 * and its corresponding transcribed event rows. This detects unindexed uploads
 * and declared membership-change documents without ledger events, but cannot
 * prove that the operator collected every notice from the official archive.
 */
export function parsePitSourceInventoryCsv(
  csv: string,
  sourceFiles: readonly PitSourceFileHash[],
  changes: readonly PitMembershipChange[]
): PitSourceInventoryResult {
  const grid = parseGrid(csv);
  const result: PitSourceInventoryResult = {
    status: "FAIL",
    coverageStatus: "FAIL",
    sourceCount: 0,
    reviewedCount: 0,
    pendingCount: 0,
    membershipChangeSourceCount: 0,
    noChangeSourceCount: 0,
    methodologySourceCount: 0,
    otherSourceCount: 0,
    records: [],
    issues: [...grid.issues]
  };
  if (grid.issues.some((issue) => issue.severity === "ERROR") || grid.rows.length === 0) return result;

  const normalizedHeaders = grid.rows[0]!.map((cell) => cell.trim().toUpperCase().replace(/\s+/g, "_"));
  const duplicateHeaders = normalizedHeaders.filter((header, index) => normalizedHeaders.indexOf(header) !== index);
  if (duplicateHeaders.length > 0) {
    result.issues.push({ lineNumber: 1, code: "DUPLICATE_HEADER", severity: "ERROR", message: "Inventory contains duplicate columns: " + [...new Set(duplicateHeaders)].join(", ") + "." });
  }
  const header = new Map<string, number>();
  normalizedHeaders.forEach((name, index) => header.set(name, index));
  const missing = requiredColumns.filter((name) => !header.has(name));
  if (missing.length > 0) {
    result.issues.push({ lineNumber: 1, code: "MISSING_HEADER", severity: "ERROR", message: "Inventory is missing required columns: " + missing.join(", ") + "." });
  }
  if (duplicateHeaders.length > 0 || missing.length > 0) return result;

  const uploaded = new Map<string, PitSourceFileHash>();
  for (const file of sourceFiles) {
    const key = file.name.trim().toLowerCase();
    if (!key || uploaded.has(key)) {
      result.issues.push({ lineNumber: null, code: "DUPLICATE_UPLOAD_NAME", severity: "ERROR", message: "Uploaded circular filenames must be non-empty and unique." });
      continue;
    }
    uploaded.set(key, file);
  }

  const usedFiles = new Set<string>();
  const listedFiles = new Set<string>();
  for (let rowIndex = 1; rowIndex < grid.rows.length; rowIndex += 1) {
    const lineNumber = rowIndex + 1;
    const row = grid.rows[rowIndex]!;
    if (row.length !== normalizedHeaders.length) {
      result.issues.push({ lineNumber, code: "ROW_WIDTH_MISMATCH", severity: "ERROR", message: "Inventory row has " + row.length + " columns; expected " + normalizedHeaders.length + "." });
      continue;
    }
    const value = (name: string) => (row[header.get(name)!] ?? "").trim();
    const sourceFileName = value("SOURCE_FILE_NAME");
    const sourceTitle = value("SOURCE_TITLE");
    const sourceUrl = value("SOURCE_URL");
    const publishedDate = value("PUBLISHED_DATE");
    const reviewStatus = value("REVIEW_STATUS").toUpperCase();
    const eventImpact = value("EVENT_IMPACT").toUpperCase();
    const reviewNotes = value("REVIEW_NOTES");
    const key = sourceFileName.toLowerCase();
    let invalid = false;

    if (!sourceFileName || !sourceTitle || !sourceUrl) {
      result.issues.push({ lineNumber, code: "MISSING_SOURCE_METADATA", severity: "ERROR", message: "Source filename, title and official URL are required." });
      invalid = true;
    }
    if (!validDate(publishedDate)) {
      result.issues.push({ lineNumber, code: "INVALID_PUBLISHED_DATE", severity: "ERROR", message: "PUBLISHED_DATE must be a real YYYY-MM-DD date." });
      invalid = true;
    }
    if (reviewStatus !== "REVIEWED" && reviewStatus !== "PENDING") {
      result.issues.push({ lineNumber, code: "INVALID_REVIEW_STATUS", severity: "ERROR", message: "REVIEW_STATUS must be REVIEWED or PENDING." });
      invalid = true;
    }
    if (!["MEMBERSHIP_CHANGE", "NO_MEMBERSHIP_CHANGE", "METHODOLOGY_ONLY", "OTHER"].includes(eventImpact)) {
      result.issues.push({ lineNumber, code: "INVALID_EVENT_IMPACT", severity: "ERROR", message: "EVENT_IMPACT must be MEMBERSHIP_CHANGE, NO_MEMBERSHIP_CHANGE, METHODOLOGY_ONLY or OTHER." });
      invalid = true;
    }
    if (!officialUrl(sourceUrl)) {
      result.issues.push({ lineNumber, code: "UNTRUSTED_SOURCE_URL", severity: "ERROR", message: "Source URL must use HTTPS on an NSE or Nifty Indices official domain." });
      invalid = true;
    }
    if (listedFiles.has(key)) {
      result.issues.push({ lineNumber, code: "DUPLICATE_INVENTORY_SOURCE", severity: "ERROR", message: "Source document is listed more than once: " + sourceFileName + "." });
      invalid = true;
    }
    listedFiles.add(key);
    const uploadedFile = uploaded.get(key);
    if (!uploadedFile) {
      result.issues.push({ lineNumber, code: "INVENTORY_FILE_NOT_UPLOADED", severity: "ERROR", message: "Inventory row references a source document that was not uploaded: " + sourceFileName + "." });
      invalid = true;
    } else if (!/^[a-f0-9]{64}$/i.test(uploadedFile.sha256)) {
      result.issues.push({ lineNumber, code: "SOURCE_CHECKSUM_INVALID", severity: "ERROR", message: "Uploaded circular is missing a valid SHA-256 checksum: " + sourceFileName + "." });
      invalid = true;
    }

    if (invalid || !uploadedFile) continue;
    usedFiles.add(key);
    const eventCount = changes.filter((change) => change.source.sha256.toLowerCase() === uploadedFile.sha256.toLowerCase()).length;
    if (eventImpact === "MEMBERSHIP_CHANGE" && eventCount === 0) {
      result.issues.push({ lineNumber, code: "MISSING_EVENT_ROWS", severity: "ERROR", message: "Source is marked MEMBERSHIP_CHANGE but no ADD/REMOVE ledger row references it: " + sourceFileName + "." });
      continue;
    }
    if (eventImpact !== "MEMBERSHIP_CHANGE" && eventCount > 0) {
      result.issues.push({ lineNumber, code: "UNEXPECTED_EVENT_ROWS", severity: "ERROR", message: "Source is marked " + eventImpact + " but " + eventCount + " ADD/REMOVE ledger row(s) reference it: " + sourceFileName + "." });
      continue;
    }

    if (reviewStatus === "PENDING") {
      result.pendingCount += 1;
      result.issues.push({ lineNumber, code: "SOURCE_REVIEW_PENDING", severity: "WARNING", message: "Source document has not been fully reviewed: " + sourceFileName + "." });
    } else {
      result.reviewedCount += 1;
    }
    if (eventImpact === "MEMBERSHIP_CHANGE") result.membershipChangeSourceCount += 1;
    else if (eventImpact === "NO_MEMBERSHIP_CHANGE") result.noChangeSourceCount += 1;
    else if (eventImpact === "METHODOLOGY_ONLY") result.methodologySourceCount += 1;
    else result.otherSourceCount += 1;

    result.records.push({
      sourceFileName,
      sourceTitle,
      sourceUrl,
      publishedDate,
      reviewStatus: reviewStatus as PitSourceReviewStatus,
      eventImpact: eventImpact as PitSourceEventImpact,
      reviewNotes,
      sha256: uploadedFile.sha256.toLowerCase()
    });
  }

  for (const [fileName] of uploaded) {
    if (!usedFiles.has(fileName) && !listedFiles.has(fileName)) {
      result.issues.push({ lineNumber: null, code: "SOURCE_NOT_IN_INVENTORY", severity: "ERROR", message: "Uploaded circular is missing from the source inventory: " + fileName + "." });
    }
  }

  result.sourceCount = result.records.length;
  const hasErrors = result.issues.some((issue) => issue.severity === "ERROR");
  const hasWarnings = result.issues.some((issue) => issue.severity === "WARNING");
  result.coverageStatus = hasErrors ? "FAIL" : result.pendingCount > 0 ? "LIMITED" : "PASS";
  result.status = result.coverageStatus;
  return result;
}
