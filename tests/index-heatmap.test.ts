import {test} from "node:test";
import assert from "node:assert/strict";
import {parseIndexHeatmap,HEATMAP_SCOPES} from "../src/lib/index-heatmap.js";
test("index constituent normalization excludes aggregate and duplicates, preserves missing and zero",()=>{
 const rows=parseIndexHeatmap({data:[{symbol:"NIFTY 50",pChange:1},{symbol:"ABC",pChange:0},{symbol:"ABC",pChange:2},{symbol:"DEF",pChange:null},{symbol:"XYZ",pChange:-2}]},"NIFTY 50");
 assert.deepEqual(rows.map(r=>[r.symbol,r.change]),[["ABC",0],["DEF",null],["XYZ",-2]]);
 assert.equal(new Set(HEATMAP_SCOPES).size,17);
 assert.throws(()=>parseIndexHeatmap({},"NIFTY 50"));
});
import {joinListingCoverage} from "../src/lib/index-heatmap.js";
test("all-listing coverage retains instruments without a quote and preserves zero",()=>{
 assert.deepEqual(joinListingCoverage([{symbol:"A",name:"A"},{symbol:"B",name:"B"}],[{symbol:"A",name:"A",change:0,volume:2}]).map(r=>r.change),[0,null]);
});
