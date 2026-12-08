import {test} from "node:test";
import assert from "node:assert/strict";
import {optionOiMetrics} from "../src/lib/option-view.js";
test("missing OI cannot masquerade as zero or produce max pain", () => {
  assert.deepEqual(optionOiMetrics([{strike:100,call:{oi:10},put:null}]), {complete:0,pcr:null,maxPain:null});
  assert.deepEqual(optionOiMetrics([{strike:100,call:{oi:0},put:{oi:0}}]), {complete:1,pcr:null,maxPain:null});
});
test("complete OI produces descriptive PCR and minimum payout strike", () => {
  assert.deepEqual(optionOiMetrics([{strike:100,call:{oi:10},put:{oi:20}},{strike:110,call:{oi:30},put:{oi:10}}]), {complete:2,pcr:.75,maxPain:100});
});
