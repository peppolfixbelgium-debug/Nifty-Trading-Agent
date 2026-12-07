import test from "node:test";
import assert from "node:assert/strict";
import { auditNseBhavcopyArchive } from "../src/lib/nse-bhavcopy-archive.js";
import { parseNseBhavcopy } from "../src/lib/nse-bhavcopy.js";

const HEADER = "SYMBOL,SERIES,DATE1,PREV_CLOSE,OPEN_PRICE,HIGH_PRICE,LOW_PRICE,LAST_PRICE,CLOSE_PRICE,AVG_PRICE,TTL_TRD_QNTY,TURNOVER_LACS,NO_OF_TRADES,DELIV_QTY,DELIV_PER";
const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

function nseDate(isoDate: string): string {
  const [year, month, day] = isoDate.split("-");
  return day + "-" + MONTHS[Number(month) - 1] + "-" + year;
}

function dailyFile(isoDate: string, rows = 1) {
  const row = (index: number) => [
    "STOCK" + index, "EQ", nseDate(isoDate),
    "100", "101", "110", "99", "108", "109", "105",
    "1000", "123.45", "120", "500", "50"
  ].join(",");
  return parseNseBhavcopy([HEADER, ...Array.from({ length: rows }, (_, index) => row(index + 1))].join("\n"), isoDate);
}

test("archive audit accepts exactly one valid file for every scheduled session including Saturday live trading", () => {
  const result = auditNseBhavcopyArchive("2024-01-19", "2024-01-22", [
    dailyFile("2024-01-19"),
    dailyFile("2024-01-20"),
    dailyFile("2024-01-22")
  ]);
  assert.equal(result.status, "LIMITED");
  assert.equal(result.sessionFileStatus, "PASS");
  assert.equal(result.universeCoverageStatus, "NOT_ASSESSED");
  assert.equal(result.expectedSessionCount, 3);
  assert.equal(result.receivedFileCount, 3);
  assert.equal(result.receivedUniqueSessionCount, 3);
  assert.deepEqual(result.missingSessionDates, []);
  assert.deepEqual(result.unexpectedFileDates, []);
  assert.deepEqual(result.duplicateFileDates, []);
  assert.ok(result.issues.some((issue) => issue.code === "UNIVERSE_EXPECTATIONS_INCOMPLETE"));
});

test("archive audit reports PASS only when authoritative per-session symbol sets match exactly", () => {
  const files = [
    dailyFile("2024-01-19"),
    dailyFile("2024-01-20"),
    dailyFile("2024-01-22")
  ];
  const expected = {
    "2024-01-19": ["STOCK1"],
    "2024-01-20": ["STOCK1"],
    "2024-01-22": ["STOCK1"]
  };
  const result = auditNseBhavcopyArchive("2024-01-19", "2024-01-22", files, expected);
  assert.equal(result.status, "PASS");
  assert.equal(result.sessionFileStatus, "PASS");
  assert.equal(result.universeCoverageStatus, "PASS");
  assert.deepEqual(result.missingSymbolsByDate, []);
  assert.deepEqual(result.unexpectedSymbolsByDate, []);
});

test("archive audit fails when an expected security is absent from one daily file", () => {
  const expected = {
    "2024-01-19": ["STOCK1"],
    "2024-01-20": ["STOCK1", "MISSING"],
    "2024-01-22": ["STOCK1"]
  };
  const result = auditNseBhavcopyArchive("2024-01-19", "2024-01-22", [
    dailyFile("2024-01-19"),
    dailyFile("2024-01-20"),
    dailyFile("2024-01-22")
  ], expected);
  assert.equal(result.status, "FAIL");
  assert.equal(result.universeCoverageStatus, "FAIL");
  assert.deepEqual(result.missingSymbolsByDate, [{ date: "2024-01-20", symbols: ["MISSING"] }]);
  assert.ok(result.issues.some((issue) => issue.code === "SYMBOL_SET_MISMATCH"));
});

test("archive audit stays LIMITED when an expected-symbol list is incomplete or invalid", () => {
  const files = [
    dailyFile("2024-01-19"),
    dailyFile("2024-01-20"),
    dailyFile("2024-01-22")
  ];
  const missingDate = auditNseBhavcopyArchive("2024-01-19", "2024-01-22", files, {
    "2024-01-19": ["STOCK1"],
    "2024-01-20": ["STOCK1"]
  });
  assert.equal(missingDate.status, "LIMITED");
  assert.equal(missingDate.universeCoverageStatus, "NOT_ASSESSED");

  const blankSymbol = auditNseBhavcopyArchive("2024-01-19", "2024-01-22", files, {
    "2024-01-19": ["STOCK1"],
    "2024-01-20": ["   "],
    "2024-01-22": ["STOCK1"]
  });
  assert.equal(blankSymbol.status, "LIMITED");
  assert.equal(blankSymbol.universeCoverageStatus, "NOT_ASSESSED");

  const duplicateSymbol = auditNseBhavcopyArchive("2024-01-19", "2024-01-22", files, {
    "2024-01-19": ["STOCK1", "STOCK1"],
    "2024-01-20": ["STOCK1"],
    "2024-01-22": ["STOCK1"]
  });
  assert.equal(duplicateSymbol.status, "LIMITED");
  assert.equal(duplicateSymbol.universeCoverageStatus, "NOT_ASSESSED");
});

test("archive audit fails when the special weekend session file is missing", () => {
  const result = auditNseBhavcopyArchive("2024-01-19", "2024-01-22", [
    dailyFile("2024-01-19"),
    dailyFile("2024-01-22")
  ]);
  assert.equal(result.status, "FAIL");
  assert.deepEqual(result.missingSessionDates, ["2024-01-20"]);
  assert.ok(result.issues.some((issue) => issue.code === "MISSING_SESSION_FILE"));
});

test("archive audit rejects an unexpected weekend file and reports the missing live session", () => {
  const result = auditNseBhavcopyArchive("2024-01-19", "2024-01-22", [
    dailyFile("2024-01-19"),
    dailyFile("2024-01-21"),
    dailyFile("2024-01-22")
  ]);
  assert.equal(result.status, "FAIL");
  assert.deepEqual(result.missingSessionDates, ["2024-01-20"]);
  assert.deepEqual(result.unexpectedFileDates, ["2024-01-21"]);
});

test("archive audit fails when two files are supplied for the same session", () => {
  const result = auditNseBhavcopyArchive("2024-01-19", "2024-01-22", [
    dailyFile("2024-01-19"),
    dailyFile("2024-01-19"),
    dailyFile("2024-01-20"),
    dailyFile("2024-01-22")
  ]);
  assert.equal(result.status, "FAIL");
  assert.deepEqual(result.duplicateFileDates, ["2024-01-19"]);
});

test("archive audit remains LIMITED when all sessions exist but a file has rejected rows", () => {
  const repeatedRow = dailyFile("2024-01-19", 1);
  const csv = [
    HEADER,
    "STOCK1,EQ,19-JAN-2024,100,101,110,99,108,109,105,1000,123.45,120,500,50",
    "STOCK1,EQ,19-JAN-2024,100,101,110,99,108,109,105,1000,123.45,120,500,50"
  ].join("\n");
  const limitedFile = parseNseBhavcopy(csv, "2024-01-19");
  assert.equal(repeatedRow.status, "PASS");
  assert.equal(limitedFile.status, "LIMITED");
  const result = auditNseBhavcopyArchive("2024-01-19", "2024-01-22", [
    limitedFile,
    dailyFile("2024-01-20"),
    dailyFile("2024-01-22")
  ]);
  assert.equal(result.status, "LIMITED");
  assert.deepEqual(result.limitedFileDates, ["2024-01-19"]);
});

test("archive audit does not certify periods outside the bundled NSE calendar", () => {
  const result = auditNseBhavcopyArchive("2020-12-30", "2021-01-05", [
    dailyFile("2021-01-04")
  ]);
  assert.equal(result.status, "FAIL");
  assert.equal(result.supportedCalendarRange, false);
  assert.ok(result.issues.some((issue) => issue.code === "UNSUPPORTED_CALENDAR"));
});

test("an empty archive fails closed and exposes missing expected sessions", () => {
  const result = auditNseBhavcopyArchive("2024-01-19", "2024-01-22", []);
  assert.equal(result.status, "FAIL");
  assert.equal(result.receivedFileCount, 0);
  assert.deepEqual(result.missingSessionDates, ["2024-01-19", "2024-01-20", "2024-01-22"]);
});
