import {test} from "node:test";
import assert from "node:assert/strict";
import {financialProfiles} from "../src/lib/ipo-financial-profiles.js";
test("archived company profiles retain source, periods and peer column alignment",()=>{
 assert.equal(Object.keys(financialProfiles).length,5);
 for(const p of Object.values(financialProfiles)){assert.ok(p.periodLabel);assert.equal(new URL(p.sourceUrl).protocol,"https:");for(const m of p.metrics)assert.equal(m.values.length,p.peers.length+1);}
});
