import test from "node:test";
import assert from "node:assert/strict";
import {decodeNotebook,saveResearchNote} from "../src/lib/research-notebook.js";
test("notebook updates without duplicate entries and preserves other notes",()=>{
 const a=saveResearchNote([], "RELIANCE.NS","Thesis");
 const b=saveResearchNote(a,"INFY.NS","Evidence gap");
 const c=saveResearchNote(b,"RELIANCE.NS","Updated");
 assert.deepEqual(c.map(n=>n.note),["Updated","Evidence gap"]);
 assert.deepEqual(decodeNotebook(JSON.stringify(c)),c);
});
test("invalid storage never yields unsupported or corrupt records",()=>{
 assert.deepEqual(decodeNotebook("{"),[]);
 assert.deepEqual(saveResearchNote([],"UNKNOWN","note"),[]);
 const valid=saveResearchNote([],"INFY.NS","x".repeat(3000));
 assert.equal(valid[0].note.length,2000);
 assert.equal(decodeNotebook(JSON.stringify([...valid,...valid,{symbol:"INFY.NS",note:12,savedAt:"bad"}])).length,1);
});
