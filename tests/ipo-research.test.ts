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


import {parseIssueProfile,matchesIssueProfile,isIssueProfile} from "../src/lib/ipo-research.js";
const offer={slug:"fixture",display:"Fixture Ltd",offer_type:"ipo",open_date:"2026-12-10",close_date:"2026-12-12",updated:"2026-12-09T10:00:00Z",price_band:{min:100,max:110},lot_size:50,issue_size_cr:80,issue_size_est:true,rhp_parsed:true,fin_revenue_cr:120,fin_pat_cr:-4,fin_networth_cr:50,fin_borrowings_cr:0,fin_eps:-1,fin_net_margin:-3.3,pe_at_issue:-10,objects:[{purpose:"Working capital",amount_cr:20}],documents:{rhp_detail:"https://www.sebi.gov.in/filings/public-issues/fixture.html",rhp:"https://evil.example/offer.pdf"}};
test("IPO offer profile preserves reported figures, negative profits and zero borrowings",()=>{
 const p=parseIssueProfile(offer,"fixture");
 assert.ok(isIssueProfile(p));assert.equal(isIssueProfile({...p,financials:null}),false);assert.equal(p.lotValue,5500);assert.equal(p.sizeEstimated,true);
 assert.equal(p.financials.profitCr,-4);assert.equal(p.financials.borrowingsCr,0);assert.equal(p.financials.pe,null);
 assert.equal(p.objects[0].amountCr,20);assert.equal(p.documents.length,1);
 assert.ok(matchesIssueProfile(p,{slug:"fixture",name:"Fixture Ltd",opens:"2026-12-10",closes:"2026-12-12"}));
 assert.equal(matchesIssueProfile(p,{slug:"fixture",name:"Fixture Ltd",opens:"2026-12-09",closes:"2026-12-12"}),false);
});
test("sparse current offers preserve missing fields and parse only unambiguous raw bands",()=>{
 const base={slug:"fixture",display:"Fixture Ltd",offer_type:"ipo",open_date:"2026-12-10",close_date:"2026-12-12"};
 const p=parseIssueProfile({...base,offer_type:undefined,price_band:{raw:"64.00 - 66.00"}},"fixture");
 assert.equal(p.priceLow,64);assert.equal(p.priceHigh,66);assert.equal(p.lotValue,null);assert.equal(p.financials.revenueCr,null);
 assert.equal(parseIssueProfile({...base,price_band:{raw:"TBA"}},"fixture").priceHigh,null);
 assert.equal(parseIssueProfile({...base,lot_size:1.5,price_band:{max:100}},"fixture").lotValue,null);
});
test("reject non-IPO, mismatched and contradictory dates; allow only official HTTPS links",()=>{
 assert.throws(()=>parseIssueProfile({...offer,offer_type:"fpo"},"fixture"));
 assert.throws(()=>parseIssueProfile({...offer,listing_date:"1998-05-06"},"fixture"));
 assert.throws(()=>parseIssueProfile({...offer,open_date:"2026-02-31"},"fixture"));
 assert.throws(()=>parseIssueProfile(offer,"other"));
 const p=parseIssueProfile({...offer,documents:{rhp:"https://www.sebi.gov.in.evil.example/a",anchor:"http://www.nseindia.com/a",rhp_detail:"https://www.sebi.gov.in@evil.example/a"}},"fixture");
 assert.equal(p.documents.length,0);
});
