import test from "node:test";
import assert from "node:assert/strict";
import { resolveStockSearch } from "../src/lib/stock-search.js";

test("stock search accepts ticker, provider ticker, company and suggestions", () => {
  for (const input of [" reliance ", "RELIANCE.NS", "Reliance Industries", "RELIANCE · Reliance Industries"]) {
    assert.equal(resolveStockSearch(input), "RELIANCE");
  }
});
test("unknown or incomplete input cannot open an unrelated stock", () => {
  for (const input of ["", "unknown", "RELI", "RELIANCE · Other company"]) {
    assert.equal(resolveStockSearch(input), null);
  }
});
