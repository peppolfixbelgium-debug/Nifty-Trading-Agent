import {
  auditNseDailySessionCoverage,
  expectedNseDailySessions,
  type NseSessionCoverage
} from "./nse-session-calendar.js";
import type { NseBhavcopyParseResult } from "./nse-bhavcopy.js";

export type NseBhavcopyArchiveIssue = {
  code:
    | "UNSUPPORTED_CALENDAR"
    | "MISSING_SESSION_FILE"
    | "UNEXPECTED_FILE_DATE"
    | "DUPLICATE_FILE_DATE"
    | "MISSING_FILE_DATE"
    | "FILE_PARSE_FAILED"
    | "FILE_PARSE_LIMITED"
    | "UNIVERSE_EXPECTATIONS_INCOMPLETE"
    | "SYMBOL_SET_MISMATCH";
  date: string | null;
  message: string;
};

export type NseBhavcopyArchiveAudit = {
  status: "PASS" | "LIMITED" | "FAIL";
  sessionFileStatus: "PASS" | "LIMITED" | "FAIL";
  universeCoverageStatus: "PASS" | "NOT_ASSESSED" | "FAIL";
  calendarVersion: string;
  supportedCalendarRange: boolean;
  startDate: string;
  endDate: string;
  expectedSessionCount: number;
  receivedFileCount: number;
  receivedUniqueSessionCount: number;
  acceptedRowCount: number;
  rejectedRowCount: number;
  missingSessionDates: string[];
  unexpectedFileDates: string[];
  duplicateFileDates: string[];
  filesWithoutDate: number;
  failedFileDates: string[];
  limitedFileDates: string[];
  missingSymbolsByDate: Array<{ date: string; symbols: string[] }>;
  unexpectedSymbolsByDate: Array<{ date: string; symbols: string[] }>;
  sessionCoverage: NseSessionCoverage;
  issues: NseBhavcopyArchiveIssue[];
};

export function auditNseBhavcopyArchive(
  startDate: string,
  endDate: string,
  files: readonly NseBhavcopyParseResult[],
  expectedSymbolsByDate?: Readonly<Record<string, readonly string[]>>
): NseBhavcopyArchiveAudit {
  const dates = files.map((file) => file.fileDate).filter((date): date is string => date !== null);
  const dateCounts = new Map<string, number>();
  for (const date of dates) dateCounts.set(date, (dateCounts.get(date) ?? 0) + 1);
  const duplicateFileDates = [...dateCounts.entries()]
    .filter(([, count]) => count > 1)
    .map(([date]) => date)
    .sort();
  const uniqueDates = [...dateCounts.keys()].sort();
  const sessionCoverage = auditNseDailySessionCoverage(startDate, endDate, uniqueDates);
  const expectedSessions = expectedNseDailySessions(startDate, endDate);
  const expectedSet = new Set(expectedSessions);
  const missingSessionDates = sessionCoverage.missingSessionDates;
  const unexpectedFileDates = uniqueDates.filter((date) => !expectedSet.has(date));
  const filesWithoutDate = files.filter((file) => file.fileDate === null).length;
  const failedFileDates = files
    .filter((file) => file.status === "FAIL")
    .map((file) => file.fileDate ?? "UNKNOWN")
    .sort();
  const limitedFileDates = files
    .filter((file) => file.status === "LIMITED")
    .map((file) => file.fileDate ?? "UNKNOWN")
    .sort();

  const missingSymbolsByDate: Array<{ date: string; symbols: string[] }> = [];
  const unexpectedSymbolsByDate: Array<{ date: string; symbols: string[] }> = [];
  let universeCoverageStatus: "PASS" | "NOT_ASSESSED" | "FAIL" = "NOT_ASSESSED";
  const normalizedExpectedSymbols = new Map<string, string[]>();
  if (expectedSymbolsByDate && sessionCoverage.supported && expectedSessions.length > 0) {
    const expectedDatesComplete = expectedSessions.every((date) => {
      const provided = expectedSymbolsByDate[date];
      if (!Array.isArray(provided) || provided.length === 0) return false;
      const normalized = provided.map((symbol) => typeof symbol === "string" ? symbol.trim().toUpperCase() : "");
      if (normalized.some((symbol) => !/^[A-Z0-9&.\\-]+$/.test(symbol))) return false;
      if (new Set(normalized).size !== normalized.length) return false;
      normalizedExpectedSymbols.set(date, normalized);
      return true;
    });
    if (expectedDatesComplete) {
      universeCoverageStatus = "PASS";
      for (const date of expectedSessions) {
        const file = files.find((item) => item.fileDate === date);
        const expected = new Set(normalizedExpectedSymbols.get(date) ?? []);
        const actual = new Set((file?.rows ?? []).map((row) => row.symbol));
        const missing = [...expected].filter((symbol) => !actual.has(symbol)).sort();
        const unexpected = [...actual].filter((symbol) => !expected.has(symbol)).sort();
        if (missing.length > 0) missingSymbolsByDate.push({ date, symbols: missing });
        if (unexpected.length > 0) unexpectedSymbolsByDate.push({ date, symbols: unexpected });
      }
      if (missingSymbolsByDate.length > 0 || unexpectedSymbolsByDate.length > 0) {
        universeCoverageStatus = "FAIL";
      }
    }
  }

  const issues: NseBhavcopyArchiveIssue[] = [];
  if (!sessionCoverage.supported) {
    issues.push({
      code: "UNSUPPORTED_CALENDAR",
      date: null,
      message: "The requested archive period is outside the bundled NSE Capital Market calendar; completeness cannot be certified."
    });
  }
  for (const date of missingSessionDates) {
    issues.push({
      code: "MISSING_SESSION_FILE",
      date,
      message: "No parsed bhavcopy file is available for expected NSE session " + date + "."
    });
  }
  for (const date of unexpectedFileDates) {
    issues.push({
      code: "UNEXPECTED_FILE_DATE",
      date,
      message: "A bhavcopy file exists for " + date + ", which is not an expected session in the bundled calendar."
    });
  }
  for (const date of duplicateFileDates) {
    issues.push({
      code: "DUPLICATE_FILE_DATE",
      date,
      message: "More than one bhavcopy file was supplied for " + date + "."
    });
  }
  if (filesWithoutDate > 0) {
    issues.push({
      code: "MISSING_FILE_DATE",
      date: null,
      message: filesWithoutDate + " parsed file(s) have no valid session date."
    });
  }
  for (const date of failedFileDates) {
    issues.push({
      code: "FILE_PARSE_FAILED",
      date: date === "UNKNOWN" ? null : date,
      message: "Bhavcopy file for " + date + " failed its row/header validation."
    });
  }
  for (const date of limitedFileDates) {
    issues.push({
      code: "FILE_PARSE_LIMITED",
      date: date === "UNKNOWN" ? null : date,
      message: "Bhavcopy file for " + date + " contains rejected rows or duplicate records."
    });
  }
  if (expectedSymbolsByDate && universeCoverageStatus === "NOT_ASSESSED") {
    issues.push({
      code: "UNIVERSE_EXPECTATIONS_INCOMPLETE",
      date: null,
      message: "A complete, unique and valid expected-symbol list was not supplied for every supported scheduled session; full row-universe coverage remains unverified."
    });
  }
  for (const item of missingSymbolsByDate) {
    issues.push({
      code: "SYMBOL_SET_MISMATCH",
      date: item.date,
      message: "Expected symbols are missing on " + item.date + ": " + item.symbols.slice(0, 10).join(", ") + (item.symbols.length > 10 ? "…" : "") + "."
    });
  }
  for (const item of unexpectedSymbolsByDate) {
    issues.push({
      code: "SYMBOL_SET_MISMATCH",
      date: item.date,
      message: "Unexpected symbols are present on " + item.date + ": " + item.symbols.slice(0, 10).join(", ") + (item.symbols.length > 10 ? "…" : "") + "."
    });
  }

  const acceptedRowCount = files.reduce((total, file) => total + file.acceptedRowCount, 0);
  const rejectedRowCount = files.reduce((total, file) => total + file.rejectedRowCount, 0);
  const sessionFileStatus = (
    !sessionCoverage.supported ||
    missingSessionDates.length > 0 ||
    unexpectedFileDates.length > 0 ||
    duplicateFileDates.length > 0 ||
    filesWithoutDate > 0 ||
    failedFileDates.length > 0 ||
    files.length === 0
  ) ? "FAIL" : limitedFileDates.length > 0 ? "LIMITED" : "PASS";
  const status = sessionFileStatus === "FAIL" || universeCoverageStatus === "FAIL"
    ? "FAIL"
    : sessionFileStatus === "LIMITED" || universeCoverageStatus === "NOT_ASSESSED"
      ? "LIMITED"
      : "PASS";

  return {
    status,
    sessionFileStatus,
    universeCoverageStatus,
    calendarVersion: sessionCoverage.calendarVersion,
    supportedCalendarRange: sessionCoverage.supported,
    startDate,
    endDate,
    expectedSessionCount: expectedSessions.length,
    receivedFileCount: files.length,
    receivedUniqueSessionCount: uniqueDates.length,
    acceptedRowCount,
    rejectedRowCount,
    missingSessionDates,
    unexpectedFileDates,
    duplicateFileDates,
    filesWithoutDate,
    failedFileDates,
    limitedFileDates,
    missingSymbolsByDate,
    unexpectedSymbolsByDate,
    sessionCoverage,
    issues
  };
}
