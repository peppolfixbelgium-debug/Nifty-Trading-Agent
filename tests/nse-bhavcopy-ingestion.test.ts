import test from "node:test";
import assert from "node:assert/strict";
import { ingestNseBhavcopyBatch, nseBhavcopyDateFromFilename } from "../src/lib/nse-bhavcopy-ingestion.js";

const header = "SYMBOL,SERIES,DATE1,PREV_CLOSE,OPEN_PRICE,HIGH_PRICE,LOW_PRICE,LAST_PRICE,CLOSE_PRICE,AVG_PRICE,TTL_TRD_QNTY,TURNOVER_LACS,NO_OF_TRADES,DELIV_QTY,DELIV_PER";
function row(symbol: string, series: string, date: string, close: number) {
  return `${symbol},${series},${date},99,100,${close + 2},98,${close},${close},101,1000,10,20,500,50`;
}
function file(date: string, rows: string[]) {
  return header + "\\n" + rows.join("\\n") + "\\n";
}

test("extracts only valid NSE DDMMYYYY archive filename dates", () => {
  assert.equal(nseBhavcopyDateFromFilename("sec_bhavdata_full_01122026.csv"), "2026-12-01");
  assert.equal(nseBhavcopyDateFromFilename("/archive/sec_bhavdata_full_20012024.csv"), "2024-01-20");
  assert.equal(nseBhavcopyDateFromFilename("sec_bhavdata_full_32132026.csv"), null);
  assert.equal(nseBhavcopyDateFromFilename("random.csv"), null);
});

test("ingests multiple sessions into sorted EQ histories and excludes other series", () => {
  const result = ingestNseBhavcopyBatch([
    { name: "sec_bhavdata_full_04012024.csv", content: file("04-JAN-2024", [row("ABC", "EQ", "04-JAN-2024", 104), row("ABC", "BE", "04-JAN-2024", 105)]) },
    { name: "sec_bhavdata_full_03012024.csv", content: file("03-JAN-2024", [row("ABC", "EQ", "03-JAN-2024", 103)]) }
  ], "2024-01-03", "2024-01-04");
  assert.equal(result.status, "LIMITED", "universe completeness is deliberately not inferred");
  assert.equal(result.archiveAudit.sessionFileStatus, "PASS");
  assert.equal(result.archiveAudit.universeCoverageStatus, "NOT_ASSESSED");
  assert.equal(result.histories.length, 1);
  assert.deepEqual(result.histories[0]?.candles.map((candle) => candle.close), [103, 104]);
  assert.equal(result.eqRows, 2);
  assert.equal(result.nonEqRowsExcluded, 1);
  assert.equal(new Date(result.histories[0]!.candles[0]!.time).toISOString(), "2024-01-03T12:00:00.000Z");
});

test("missing exchange session fails the archive batch", () => {
  const result = ingestNseBhavcopyBatch([
    { name: "sec_bhavdata_full_03012024.csv", content: file("03-JAN-2024", [row("ABC", "EQ", "03-JAN-2024", 103)]) }
  ], "2024-01-03", "2024-01-04");
  assert.equal(result.status, "FAIL");
  assert.deepEqual(result.archiveAudit.missingSessionDates, ["2024-01-04"]);
});

test("filename date mismatch is not silently accepted", () => {
  const result = ingestNseBhavcopyBatch([
    { name: "sec_bhavdata_full_04012024.csv", content: file("03-JAN-2024", [row("ABC", "EQ", "03-JAN-2024", 103)]) }
  ], "2024-01-03", "2024-01-04");
  assert.equal(result.files[0]?.status, "FAIL");
  assert.equal(result.archiveAudit.status, "FAIL");
});
