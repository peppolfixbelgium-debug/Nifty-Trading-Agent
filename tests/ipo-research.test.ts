import {test} from "node:test";
import assert from "node:assert/strict";
import {parseSubscription,validIssueSlug} from "../src/lib/ipo-research.js";
test("subscription distinguishes lower bounds and missing data",()=>{
 const r=parseSubscription({slug:"abc",name:"ABC",basis:"lower_bound",total_times:99,lower_bound_times:2,categories:{RII:{times:0,bid:0}}},"abc");
 assert.equal(r.total,2);assert.equal(r.categories[0].times,0);
 assert.equal(parseSubscription({slug:"abc",name:"ABC",basis:"bids_only",total_times:9},"abc").total,null);
 assert.throws(()=>parseSubscription({slug:"other",name:"Other"},"abc"));
 assert.equal(validIssueSlug("../bad"),false);
});

test("partial books never claim a consolidated multiple",()=>{for(const flag of ["subscription_pending","bse_exchange_only"]){const b=parseSubscription({slug:"abc",name:"ABC",basis:"exact",total_times:9,[flag]:true,categories:{RII:{applications:0}}},"abc");assert.equal(b.pending,true);assert.equal(b.total,null);assert.equal(b.categories[0].applications,0);}});
