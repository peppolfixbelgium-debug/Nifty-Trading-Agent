import {test} from "node:test";
import assert from "node:assert/strict";
import {selectPlacement} from "../src/lib/select-placement.js";
test("dropdown remains inside a narrow viewport and opens upward near bottom",()=>{
 const p=selectPlacement({top:650,bottom:694,left:290,width:120},{width:320,height:740});
 assert.equal(p.left,128); assert.equal(p.width,180); assert.equal(p.bottom,96); assert.equal(p.top,undefined); assert.equal(p.maxHeight,330);
});
test("dropdown opens downward if space is available",()=>{
 const p=selectPlacement({top:100,bottom:144,left:20,width:220},{width:390,height:844});
 assert.equal(p.top,150); assert.equal(p.bottom,undefined); assert.equal(p.maxHeight,330);
});
