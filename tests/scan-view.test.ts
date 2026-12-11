import { test } from "node:test";
import assert from "node:assert/strict";
import { filterScanResults, scanCoverage } from "../src/lib/scan-view.js";
import type { ScanResult } from "../src/lib/types.js";
const rows = [
  { symbol: "ABC.NS", name: "Alpha", action: "ERROR", relativeVolume: null },
  { symbol: "XYZ.NS", name: "Beta", action: "WATCH", relativeVolume: 2 },
  { symbol: "DEF.NS", name: "Delta", action: "INSUFFICIENT_DATA", relativeVolume: null }
] as ScanResult[];
test("scanner coverage distinguishes unavailable instruments from usable observations", () => {
  assert.equal(scanCoverage(rows).usable, 1);
  assert.equal(scanCoverage(rows).counts.ERROR, 1);
  assert.equal(scanCoverage(rows).counts.INSUFFICIENT_DATA, 1);
  assert.equal(scanCoverage([]).usable, 0);
});
test("scanner can isolate provider errors, search case-insensitively, and preserves source order", () => {
  assert.deepEqual(filterScanResults(rows, "ERROR", "").map(r => r.symbol), ["ABC.NS"]);
  assert.deepEqual(filterScanResults(rows, "ALL", " beta ").map(r => r.symbol), ["XYZ.NS"]);
  assert.deepEqual(filterScanResults(rows, "ALL", "").map(r => r.symbol), ["XYZ.NS", "DEF.NS", "ABC.NS"]);
  assert.equal(rows[0]?.symbol, "ABC.NS");
});
