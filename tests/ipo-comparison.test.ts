import {test} from "node:test";
import assert from "node:assert/strict";
import {activeComparableIpos,compareOffer} from "../src/lib/ipo-comparison.js";
import {parseIssueProfile} from "../src/lib/ipo-research.js";
import type {PublicIpo} from "../src/lib/market-catalogue.js";
const issue={slug:"fixture",name:"Fixture Ltd",exchange:"NSE",board:"sme",status:"Open",opens:"2026-12-10",closes:"2026-12-13",priceBand:"100–110",priceLow:100,priceHigh:110,subscription:0,gmp:0,gmpSource:"Fixture source",gmpAsOf:"2026-12-12T00:00:00Z"} satisfies PublicIpo;
const now=Date.parse("2026-12-12T05:00:00Z");
test("comparison excludes expired, duplicate, malformed and historical issues without fuzzy merging",()=>{
 const second={...issue,slug:"fixture-two",name:"Fixture Limited"};
 assert.deepEqual(activeComparableIpos([issue,second,{...issue,slug:"expired",closes:"2026-12-11"},{...issue,slug:"historic",status:"Listed"},{...issue,slug:"broken",opens:"2026-02-31"},{...issue,slug:"dup"},{...issue,slug:"dup"}],"2026-12-12"),[issue,second]);
});
test("comparison uses matching offer evidence only and preserves zeros and negative figures",()=>{
 const profile=parseIssueProfile({slug:"fixture",display:"Fixture Ltd",offer_type:"ipo",open_date:issue.opens,close_date:issue.closes,price_band:{min:100,max:110},lot_size:50,fin_pat_cr:-2,fin_borrowings_cr:0},"fixture");
 const metrics=Object.fromEntries(compareOffer(issue,profile,now).map(m=>[m.label,m]));
 assert.equal(metrics["One lot at upper band"].value,"₹5,500");
 assert.equal(metrics["Reported profit after tax"].value,"₹-2 Cr");
 assert.equal(metrics["Reported borrowings"].value,"₹0 Cr");
 assert.equal(metrics["Reported revenue"].value,"Unavailable");
 assert.equal(metrics["Unofficial GMP"].value,"₹0");
 assert.equal(metrics["Reported subscription"].value,"0×");
 assert.equal(compareOffer({...issue,name:"Other"},profile,now).find(m=>m.label==="Shares per lot")?.value,"Unavailable");
});
test("stale, unattributed and future GMP is withheld including attribution note",()=>{
 for(const r of [{...issue,gmpAsOf:"2026-12-01T00:00:00Z"},{...issue,gmpSource:null},{...issue,gmpAsOf:"2026-12-13T00:00:00Z"}]){
  const m=compareOffer(r,null,now).find(m=>m.label==="Unofficial GMP");assert.equal(m?.value,"Unavailable");assert.equal(m?.note,undefined);
 }
});
test("comparison uses compact calendar dates and IST attribution with no raw timestamp",()=>{
 const metrics=compareOffer(issue,null,now);
 assert.equal(metrics.find(m=>m.label==="Offer window")?.value,"10 Dec 2026 – 13 Dec 2026");
 const gmp=metrics.find(m=>m.label==="Unofficial GMP");
 assert.ok(gmp?.note?.includes("IST"));
 assert.ok(!gmp?.note?.includes("T00:00:00"));
});
