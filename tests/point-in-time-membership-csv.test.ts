import test from "node:test";
import assert from "node:assert/strict";
import {
  parsePitBaselineCsv,
  parsePitChangeLedgerCsv,
  type PitSourceFileHash
} from "../src/lib/point-in-time-membership-csv.js";

const sourceFiles: PitSourceFileHash[] = [
  { name: "replacement-2024-01.pdf", sha256: "a".repeat(64) },
  { name: "replacement-2024-02.pdf", sha256: "b".repeat(64) }
];

test("parses an official constituent CSV using SYMBOL and filters non-EQ rows", () => {
  const csv = [
    "Company Name,Industry,Symbol,Series,ISIN Code",
    '"Alpha, Limited",Technology,ABC,EQ,INE000A01001',
    "Beta Finance,Finance,XYZ,EQ,INE000B01001",
    "Beta SME,Finance,SMECO,BE,INE000C01001"
  ].join("\n");
  const result = parsePitBaselineCsv(csv);
  assert.deepEqual(result.symbols, ["ABC", "XYZ"]);
  assert.equal(result.acceptedRows, 2);
  assert.equal(result.ignoredNonEquityRows, 1);
  assert.ok(result.issues.some((issue) => issue.code === "NON_EQUITY_SERIES"));
  assert.equal(result.issues.some((issue) => issue.severity === "ERROR"), false);
});

test("rejects baseline files without SYMBOL, duplicate symbols or malformed rows", () => {
  assert.ok(parsePitBaselineCsv("Company Name,Industry\nAlpha,Technology").issues.some((issue) => issue.code === "MISSING_HEADER"));
  assert.ok(parsePitBaselineCsv("Symbol,Series\nABC,EQ\nABC,EQ").issues.some((issue) => issue.code === "DUPLICATE_SYMBOL"));
  assert.ok(parsePitBaselineCsv("Symbol,Series\nABC,EQ,EXTRA").issues.some((issue) => issue.code === "ROW_WIDTH_MISMATCH"));
});

test("parses membership changes and binds each event to the hash of an uploaded source document", () => {
  const csv = [
    "INDEX_ID,EFFECTIVE_DATE,ACTION,SYMBOL,SOURCE_FILE_NAME,SOURCE_TITLE,SOURCE_URL,PUBLISHED_DATE",
    "NIFTY_50,2024-01-05,ADD,ABC,replacement-2024-01.pdf,January index replacement,https://www.niftyindices.com/Press_Release/replacement-jan.pdf,2024-01-02",
    "NIFTY_50,2024-02-05,REMOVE,XYZ,replacement-2024-02.pdf,February index replacement,https://archives.nseindia.com/content/indices/replacement-feb.pdf,2024-02-01"
  ].join("\n");
  const result = parsePitChangeLedgerCsv(csv, sourceFiles);
  assert.equal(result.acceptedRows, 2);
  assert.deepEqual(result.issues, []);
  assert.equal(result.changes[0]?.source.sha256, "a".repeat(64));
  assert.equal(result.changes[1]?.source.sha256, "b".repeat(64));
  assert.equal(result.changes[0]?.action, "ADD");
  assert.equal(result.changes[1]?.action, "REMOVE");
});

test("refuses event rows when the referenced circular PDF has not been uploaded", () => {
  const csv = [
    "INDEX_ID,EFFECTIVE_DATE,ACTION,SYMBOL,SOURCE_FILE_NAME,SOURCE_TITLE,SOURCE_URL,PUBLISHED_DATE",
    "NIFTY_50,2024-01-05,ADD,ABC,missing.pdf,Official circular,https://www.niftyindices.com/Press_Release/a.pdf,2024-01-02"
  ].join("\n");
  const result = parsePitChangeLedgerCsv(csv, sourceFiles);
  assert.equal(result.changes.length, 0);
  assert.ok(result.issues.some((issue) => issue.code === "SOURCE_DOCUMENT_NOT_UPLOADED"));
});

test("rejects bad event dates, actions, published dates and row widths", () => {
  const csv = [
    "INDEX_ID,EFFECTIVE_DATE,ACTION,SYMBOL,SOURCE_FILE_NAME,SOURCE_TITLE,SOURCE_URL,PUBLISHED_DATE",
    "NIFTY_50,2024-02-30,JOIN,ABC,replacement-2024-01.pdf,Circular,https://www.niftyindices.com/Press_Release/a.pdf,not-a-date",
    "NIFTY_50,2024-01-05,ADD,ABC,replacement-2024-01.pdf"
  ].join("\n");
  const result = parsePitChangeLedgerCsv(csv, sourceFiles);
  assert.equal(result.changes.length, 0);
  assert.ok(result.issues.some((issue) => issue.code === "INVALID_EFFECTIVE_DATE"));
  assert.ok(result.issues.some((issue) => issue.code === "INVALID_ACTION"));
  assert.ok(result.issues.some((issue) => issue.code === "INVALID_PUBLISHED_DATE"));
  assert.ok(result.issues.some((issue) => issue.code === "ROW_WIDTH_MISMATCH"));
});

test("handles quoted commas and escaped quotes in source titles", () => {
  const csv = [
    "INDEX_ID,EFFECTIVE_DATE,ACTION,SYMBOL,SOURCE_FILE_NAME,SOURCE_TITLE,SOURCE_URL,PUBLISHED_DATE",
    'NIFTY_50,2024-01-05,ADD,ABC,replacement-2024-01.pdf,"Review, ""January"" replacement",https://www.niftyindices.com/Press_Release/a.pdf,2024-01-02'
  ].join("\n");
  const result = parsePitChangeLedgerCsv(csv, sourceFiles);
  assert.equal(result.changes[0]?.source.title, 'Review, "January" replacement');
});

test("warns when an uploaded circular is not referenced by any accepted membership event", () => {
  const csv = [
    "INDEX_ID,EFFECTIVE_DATE,ACTION,SYMBOL,SOURCE_FILE_NAME,SOURCE_TITLE,SOURCE_URL,PUBLISHED_DATE",
    "NIFTY_50,2024-01-05,ADD,ABC,replacement-2024-01.pdf,January index replacement,https://www.niftyindices.com/Press_Release/replacement-jan.pdf,2024-01-02"
  ].join("\\n");
  const result = parsePitChangeLedgerCsv(csv, sourceFiles);
  assert.equal(result.acceptedRows, 1);
  assert.ok(result.issues.some((issue) =>
    issue.code === "UNREFERENCED_SOURCE_DOCUMENT" &&
    issue.message.includes("replacement-2024-02.pdf")
  ));
  assert.equal(result.issues.some((issue) => issue.severity === "ERROR"), false);
});
