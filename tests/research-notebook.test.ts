import test from "node:test";
import assert from "node:assert/strict";
import {decodeNotebook,saveResearchNote,pinDirectoryNote,filterNotebook,notebookName} from "../src/lib/research-notebook.js";
const listing={symbol:"NEWCO",name:"New Company Fixture",exchange:"NSE" as const,series:"EQ"};
const asOf="2026-12-09T10:00:00Z";
test("notebook updates without duplicate entries and preserves other notes",()=>{
 const a=saveResearchNote([], "RELIANCE.NS","Thesis");
 const b=saveResearchNote(a,"INFY.NS","Evidence gap");
 const c=saveResearchNote(b,"RELIANCE.NS","Updated");
 assert.deepEqual(c.map(n=>n.note),["Updated","Evidence gap"]);
 assert.deepEqual(decodeNotebook(JSON.stringify(c)),c);
});
test("invalid storage is rejected rather than silently overwritten",()=>{
 assert.throws(()=>decodeNotebook("{"));
 assert.deepEqual(saveResearchNote([],"UNKNOWN.NS","note"),[]);
 const valid=saveResearchNote([],"INFY.NS","x".repeat(3000));
 assert.equal(valid[0].note.length,2000);
 assert.throws(()=>decodeNotebook(JSON.stringify([...valid,...valid])));
 assert.throws(()=>decodeNotebook(JSON.stringify([...valid,{symbol:"INFY.NS",note:12,savedAt:"bad"}])));
});
test("directory NSE EQ notes preserve listing identity after edit and reload",()=>{
 const a=pinDirectoryNote([],listing,asOf);
 assert.equal(a[0].symbol,"NEWCO.NS");
 assert.equal(notebookName(a[0]),listing.name);
 const b=saveResearchNote(a,a[0].symbol,"Check source filings");
 assert.deepEqual(b[0].directory,a[0].directory);
 assert.deepEqual(decodeNotebook(JSON.stringify(b)),b);
 assert.equal(pinDirectoryNote(b,listing,asOf),b);
});
test("unsupported listings and invalid catalogue timestamps cannot be saved",()=>{
 for(const r of [{...listing,series:"BE"},{...listing,exchange:"BSE" as const},{...listing,symbol:"BAD.X"},{...listing,name:""}]) assert.deepEqual(pinDirectoryNote([],r,asOf),[]);
 assert.deepEqual(pinDirectoryNote([],listing,"bad"),[]);
 assert.throws(()=>decodeNotebook(JSON.stringify([{symbol:"NEWCO.NS",note:"",savedAt:asOf}])));
});
test("review filters distinguish blank theses and match company names",()=>{
 const notes=saveResearchNote(pinDirectoryNote([],listing,asOf),"INFY.NS","Evidence");
 assert.equal(filterNotebook(notes,"New Company","todo").length,1);
 assert.equal(filterNotebook(notes,"","recorded").length,1);
 assert.equal(filterNotebook(notes,"New Company","recorded").length,0);
});
