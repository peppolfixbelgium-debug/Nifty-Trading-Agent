import test from "node:test";
import assert from "node:assert/strict";
import {CORE_UNIVERSE,UNIVERSE} from "../src/lib/universe.js";
import {resolveStockSearch} from "../src/lib/stock-search.js";
test("expanded screening universe has 50 unique equities and preserves validated core",()=>{
 assert.equal(UNIVERSE.length,50);
 assert.equal(new Set(UNIVERSE.map(s=>s.symbol)).size,50);
 assert.deepEqual(UNIVERSE.slice(0,25),CORE_UNIVERSE);
 assert.equal(resolveStockSearch("HCLTECH"),"HCLTECH");
});
