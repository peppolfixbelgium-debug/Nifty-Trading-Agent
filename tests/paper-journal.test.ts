import { test } from "node:test";
import assert from "node:assert/strict";
import { parsePaise, parseQuantity, decodePaper, closePaper, realizedPaise, paperSummary, paperPositionValid, type PaperPosition } from "../src/lib/paper-journal.js";

const entry: PaperPosition = {id:"test-1",symbol:"RELIANCE",quantity:10,entryPaise:10000,entryFeePaise:500,openedAt:"2026-12-09T08:00:00Z",thesis:"Research hypothesis"};
test("manual money inputs use exact paise and reject malformed amounts",()=>{
  assert.equal(parsePaise("123.45"),12345);
  assert.equal(parsePaise("0.1"),10);
  assert.equal(parsePaise("0",true),0);
  for (const val of ["0","-1","1.234","1e3","NaN","Infinity","1000001","1,000",""]) assert.equal(parsePaise(val),null);
  for (const val of ["0","1.5","-2","1e3","100001",""]) assert.equal(parseQuantity(val),null);
  assert.equal(parseQuantity("100000"),100000);
});
test("open record never has a marked or realized result; fees deducted at close",()=>{
  assert.equal(realizedPaise(entry),null);
  assert.deepEqual(paperSummary([entry]),{open:1,closed:0,entryExposurePaise:100000,netPaise:0,feesPaise:500});
  const closed=closePaper(entry,11000,200,"2026-12-09T09:00:00Z");
  assert.equal(realizedPaise(closed),9300);
  assert.equal(realizedPaise(closePaper(entry,9500,200,"2026-12-09T09:00:00Z")),-5700);
  assert.deepEqual(paperSummary([closed]),{open:0,closed:1,entryExposurePaise:0,netPaise:9300,feesPaise:700});
  assert.equal(entry.closedAt,undefined);
  assert.throws(()=>closePaper(closed,12000,0,"2026-12-09T10:00:00Z"));
  assert.throws(()=>closePaper(entry,0,0,"2026-12-09T09:00:00Z"));
  assert.throws(()=>closePaper(entry,11000,0,"2026-12-08T09:00:00Z"));
});
test("storage rejects malformed, duplicated or partial records without silent data loss",()=>{
  assert.deepEqual(decodePaper(null),[]);
  assert.deepEqual(decodePaper(JSON.stringify([entry])),[entry]);
  for(const raw of ["{","null",JSON.stringify([entry,entry]),JSON.stringify([{...entry,exitPaise:12000}]),JSON.stringify([{...entry,entryPaise:1.5}]),JSON.stringify([{...entry,symbol:"^NSEI"}])]) assert.throws(()=>decodePaper(raw));
  assert.equal(paperPositionValid({...entry,quantity:100001}),false);
});
