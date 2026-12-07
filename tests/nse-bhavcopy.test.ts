import test from "node:test";
import assert from "node:assert/strict";
import { parseNseBhavcopy } from "../src/lib/nse-bhavcopy.js";

const HEADER = "SYMBOL,SERIES,DATE1,PREV_CLOSE,OPEN_PRICE,HIGH_PRICE,LOW_PRICE,LAST_PRICE,CLOSE_PRICE,AVG_PRICE,TTL_TRD_QNTY,TURNOVER_LACS,NO_OF_TRADES,DELIV_QTY,DELIV_PER";

function row(
  symbol: string,
  series = "EQ",
  values = ["100", "101", "110", "99", "108", "109", "105", "1000", "123.45", "120", "500", "50"]
): string {
  return [symbol, series, "01-JAN-2024", ...values].join(",");
}

test("parses supported NSE cash-market rows and converts turnover from lacs to rupees", () => {
  const csv = [
    "\uFEFF" + HEADER,
    row('"RELIANCE"'),
    row('"M&M"'),
    row("GOVTBOND", "GS")
  ].join("\r\n");

  const result = parseNseBhavcopy(csv, "2024-01-01");
  assert.equal(result.status, "PASS");
  assert.equal(result.sourceRowCount, 3);
  assert.equal(result.acceptedRowCount, 2);
  assert.equal(result.ignoredSeriesRowCount, 1);
  assert.equal(result.rejectedRowCount, 0);
  assert.equal(result.rows[0]?.symbol, "M&M");
  assert.equal(result.rows[1]?.turnoverInr, 12_345_000);
  assert.equal(result.rows[1]?.volumeShares, 1_000);
  assert.equal(result.rows[1]?.deliveryPct, 50);
});

test("rejects malformed OHLC rows but preserves valid rows with LIMITED status", () => {
  const invalid = row("BROKEN", "EQ", ["100", "101", "102", "99", "110", "109", "105", "1000", "1.5", "10", "500", "50"]);
  const result = parseNseBhavcopy([HEADER, row("VALID"), invalid].join("\n"), "2024-01-01");
  assert.equal(result.status, "LIMITED");
  assert.equal(result.acceptedRowCount, 1);
  assert.equal(result.rejectedRowCount, 1);
  assert.equal(result.issues[0]?.code, "INVALID_ROW");
  assert.match(result.issues[0]?.message ?? "", /OHLC relationship/i);
});

test("rejects file-date mismatches instead of accepting a wrong-session file", () => {
  const wrongDate = row("RELIANCE").replace("01-JAN-2024", "02-JAN-2024");
  const result = parseNseBhavcopy([HEADER, wrongDate].join("\n"), "2024-01-01");
  assert.equal(result.status, "FAIL");
  assert.equal(result.acceptedRowCount, 0);
  assert.ok(result.issues.some((issue) => issue.code === "FILE_DATE_MISMATCH"));
});

test("fails closed when the expected NSE bhavcopy schema is missing", () => {
  const result = parseNseBhavcopy("SYMBOL,SERIES,DATE1\nRELIANCE,EQ,01-JAN-2024", "2024-01-01");
  assert.equal(result.status, "FAIL");
  assert.equal(result.acceptedRowCount, 0);
  assert.equal(result.issues[0]?.code, "INVALID_HEADER");
  assert.match(result.issues[0]?.message ?? "", /OPEN_PRICE/);
});

test("rejects duplicated CSV headers and row-width mismatches", () => {
  const newline = String.fromCharCode(10);
  const duplicateHeader = parseNseBhavcopy([HEADER + ",CLOSE_PRICE", row("RELIANCE")].join(newline), "2024-01-01");
  assert.equal(duplicateHeader.status, "FAIL");
  assert.ok(duplicateHeader.issues.some((issue) => /duplicate NSE bhavcopy columns/i.test(issue.message)));

  const shiftedRow = row("BROKEN") + ",EXTRA";
  const result = parseNseBhavcopy([HEADER, row("VALID"), shiftedRow].join(newline), "2024-01-01");
  assert.equal(result.status, "LIMITED");
  assert.equal(result.acceptedRowCount, 1);
  assert.equal(result.rejectedRowCount, 1);
  assert.ok(result.issues.some((issue) => /expected 15/i.test(issue.message)));
});

test("identical duplicate rows are reported and make the file LIMITED", () => {
  const good = row("RELIANCE");
  const result = parseNseBhavcopy([HEADER, good, good].join("\n"), "2024-01-01");
  assert.equal(result.status, "LIMITED");
  assert.equal(result.acceptedRowCount, 1);
  assert.equal(result.duplicateRowCount, 1);
  assert.ok(result.issues.some((issue) => issue.code === "DUPLICATE_ROW"));
});

test("conflicting duplicate symbol-series-date rows are excluded and fail the file", () => {
  const first = row("RELIANCE");
  const second = row("RELIANCE", "EQ", ["100", "101", "115", "99", "108", "109", "105", "1000", "123.45", "120", "500", "50"]);
  const result = parseNseBhavcopy([HEADER, first, second].join("\n"), "2024-01-01");
  assert.equal(result.status, "FAIL");
  assert.equal(result.acceptedRowCount, 0);
  assert.equal(result.duplicateRowCount, 1);
  assert.ok(result.issues.some((issue) => issue.code === "CONFLICTING_DUPLICATE"));
});

test("rejects inconsistent session dates inside one daily file", () => {
  const otherDate = row("INFY").replace("01-JAN-2024", "02-JAN-2024");
  const result = parseNseBhavcopy([HEADER, row("RELIANCE"), otherDate].join("\n"));
  assert.equal(result.status, "FAIL");
  assert.equal(result.fileDate, "2024-01-01");
  assert.ok(result.issues.some((issue) => issue.code === "FILE_DATE_MISMATCH"));
});

test("rejects invalid date arguments and empty files", () => {
  const invalidExpected = parseNseBhavcopy([HEADER, row("RELIANCE")].join("\n"), "2024-02-31");
  assert.equal(invalidExpected.status, "FAIL");
  assert.equal(invalidExpected.issues[0]?.code, "FILE_DATE_MISMATCH");

  const empty = parseNseBhavcopy("  \n\t");
  assert.equal(empty.status, "FAIL");
  assert.equal(empty.issues[0]?.code, "EMPTY_FILE");
});

test("volume, turnover and trade-count anomalies are rejected", () => {
  const badVolume = row("BADVOL", "EQ", ["100", "101", "110", "99", "108", "109", "105", "1.5", "123.45", "120", "500", "50"]);
  const badTradeCount = row("BADTRADES", "EQ", ["100", "101", "110", "99", "108", "109", "105", "1000", "123.45", "-1", "500", "50"]);
  const result = parseNseBhavcopy([HEADER, badVolume, badTradeCount].join("\n"), "2024-01-01");
  assert.equal(result.status, "FAIL");
  assert.equal(result.acceptedRowCount, 0);
  assert.equal(result.rejectedRowCount, 2);
  assert.equal(result.issues.length, 3);
  assert.equal(result.issues.filter((issue) => issue.code === "INVALID_ROW").length, 2);
  assert.ok(result.issues.some((issue) => issue.code === "NO_SUPPORTED_ROWS"));
});
