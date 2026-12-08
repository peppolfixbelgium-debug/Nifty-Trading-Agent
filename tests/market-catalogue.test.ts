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
