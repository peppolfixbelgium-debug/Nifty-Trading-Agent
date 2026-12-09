import test from "node:test";
import assert from "node:assert/strict";
import {parseNseListings,searchListings,parseIpos} from "../src/lib/market-catalogue.js";
test("catalogue parses quoted fields, deduplicates and paginates",()=>{
 const rows=parseNseListings('SYMBOL, NAME OF COMPANY, SERIES\r\nABC,"ABC, Ltd",EQ\r\nABC,Duplicate,EQ\r\nXYZ,XYZ Ltd,BE\r\n');
 assert.equal(rows.length,2);assert.equal(rows[0].name,"ABC, Ltd");assert.equal(searchListings(rows,"xyz",1).total,1);assert.equal(searchListings(rows,"",2,1).rows[0].symbol,"XYZ");
});
test("IPO GMP must have attribution and timestamp",()=>{
 const base={name:"Fixture",exchange:"NSE",opens:"2026-12-01",closes:"2026-12-03",priceLow:100,priceHigh:110,gmp:20};
 assert.equal(parseIpos([base])[0].gmp,null);
 assert.equal(parseIpos([{...base,gmpSource:"Fixture source",gmpAsOf:"2026-12-02T10:00:00Z"}])[0].gmp,20);
 assert.equal(parseIpos([{...base,closes:"2025-01-01"}]).length,0);
});
import {parsePublicIpoIndex,parseGmpSample} from "../src/lib/market-catalogue.js";
test("public index filters non-IPOs and stale issues; sample preserves null and zero",()=>{
 const base={name:"Fixture",offer_type:"ipo",open:"2026-12-07",close:"2026-12-09",board:"sme",sub:0,band:"100-110"};
 const rows=parsePublicIpoIndex({issues:[base,{...base,offer_type:"fpo"},{...base,close:"2020-01-01"}]},"2026-12-08");
 assert.equal(rows.length,1);assert.equal(rows[0].status,"Open");assert.equal(rows[0].subscription,0);
 const sample=parseGmpSample({sample:true,updated_at:"2026-12-08T10:00:00Z",n_ipos_tracked:26,ipos:[{name:"Fixture",open_date:"2026-12-07",close_date:"2026-12-09",gmp_median:0}]});
 assert.equal(sample.rows[0].gmp,0);assert.equal(sample.tracked,26);assert.equal(sample.rows[0].subscription,null);
});
import {filterIpos} from "../src/lib/market-catalogue.js";
test("IPO filters combine company, board and status without mutating",()=>{
 const base={name:"Fixture",offer_type:"ipo",open:"2026-12-07",close:"2026-12-09",board:"sme"};
 const rows=parsePublicIpoIndex({issues:[base,{...base,name:"Other",board:"mainboard"}]},"2026-12-08");
 assert.equal(filterIpos(rows,"fixture","open","sme").length,1);
 assert.equal(filterIpos(rows,"fixture","listed","sme").length,0);
 assert.equal(rows.length,2);
});
test("reject contradictory historical listing date on a purported current IPO",()=>{
 const base={name:"Atul fixture",offer_type:"ipo",open:"2026-12-07",close:"2026-12-09",listing:"1998-05-06",board:"mainboard"};
 assert.equal(parsePublicIpoIndex({issues:[base]},"2026-12-08").length,0);
 assert.equal(parsePublicIpoIndex({issues:[{...base,listing:"2026-12-12"}]},"2026-12-08").length,1);
});

import {classifyIpoWindow} from "../src/lib/market-catalogue.js";
test("active IPO pipeline excludes closed and listed issues",()=>{
 const base={name:"Fixture",offer_type:"ipo",open:"2026-12-07",close:"2026-12-09",board:"sme"};
 const rows=parsePublicIpoIndex({issues:[base,{...base,name:"Future",open:"2026-12-10",close:"2026-12-12"},{...base,name:"Past",open:"2026-11-20",close:"2026-11-22",listing:"2026-11-25"}]},"2026-12-08");
 assert.deepEqual(filterIpos(rows,"","active","all").map(x=>x.name),["Fixture","Future"]);
 assert.equal(classifyIpoWindow("2026-12-07","2026-12-08","2026-12-08"),"Open");
 assert.equal(classifyIpoWindow("2026-12-07","2026-12-08","2026-12-09"),"Closed");
});
