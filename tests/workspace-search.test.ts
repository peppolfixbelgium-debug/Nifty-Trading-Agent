import test from "node:test";
import assert from "node:assert/strict";
import {exactSearchItem,workspaceSearch} from "../src/lib/workspace-search.js";
import type {Listing} from "../src/lib/market-catalogue.js";
const pages=[{id:"heatmap",label:"Market heatmaps"},{id:"ipo",label:"IPO intelligence"}];
const listing=(symbol:string,name:string):Listing=>({symbol,name,series:"EQ",exchange:"NSE"});
test("directory stock searches extend beyond curated universe and prioritize exact symbol",()=>{
  const rows=[listing("NEWCO","New Company"),listing("NEWCO2","New Company Two"),listing("NEW.CO"," unsupported ticker")];
  const result=workspaceSearch("newco",pages,rows);
  assert.deepEqual(result.map(r=>r.id),["NEWCO","NEWCO2"]);
  assert.equal(exactSearchItem("NEWCO.NS",result)?.id,"NEWCO");
  assert.equal(exactSearchItem("new",result),undefined);
});
test("curated fallback and workspace routing are available without directory",()=>{
  assert.equal(workspaceSearch("reliance",pages,[])[0].id,"RELIANCE");
  assert.equal(workspaceSearch("heatmap",pages,[])[0].id,"heatmap");
  assert.equal(workspaceSearch("",pages,[]).length,2);
  assert.equal(workspaceSearch("no matching thing",pages,[]).length,0);
});
test("deduplicates symbols and refuses unsupported and ambiguous results",()=>{
  const rows=[listing("RELIANCE","Reliance Industries"),listing("BAD.TICKER","Bad"),listing("ABC","Similar"),listing("XYZ","Similar")];
  assert.equal(workspaceSearch("reliance",pages,rows).filter(r=>r.id==="RELIANCE").length,1);
  assert.equal(workspaceSearch("bad",pages,rows).length,0);
  assert.equal(exactSearchItem("Similar",workspaceSearch("Similar",pages,rows)),undefined);
});
