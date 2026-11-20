const test = require("node:test");
const assert = require("node:assert/strict");
const core = require("../../checklist-studio-v2-core.js");
test("SC full, GS zero, N/A excluded from denominator", () => { const r=core.calculate([{id:"a",text:"A",max:4},{id:"b",text:"B",max:3},{id:"c",text:"C",max:2}],{a:{outcome:"SC"},b:{outcome:"GS"},c:{outcome:"NA"}}); assert.equal(r.earned,4); assert.equal(r.maximum,7); assert.equal(r.na,1); assert.equal(r.percent,57.14); });
test("partial marks and decimals work",()=>{const r=core.calculate([{id:"q",text:"Q",max:2.5}],{q:{outcome:"PART",awarded:1.25}});assert.equal(r.earned,1.25);assert.equal(r.maximum,2.5);assert.equal(r.percent,50);});
test("all N/A yields a safe zero denominator",()=>{const r=core.calculate([{id:"x",text:"X",max:1}],{x:{outcome:"NA"}});assert.equal(r.maximum,0);assert.equal(r.earned,0);assert.equal(r.percent,0);});
test("reject invalid maxima and out-of-range partials",()=>{assert.throws(()=>core.calculate([{id:"x",max:0}],{}));assert.throws(()=>core.calculate([{id:"x",max:1}],{x:{outcome:"PART",awarded:2}}));});
test("saved snapshot is deep copied",()=>{const src={items:[{text:"Question",max:3}],answers:{q:{outcome:"SC"}}};const saved=core.snapshot(src);src.items[0].max=10;src.answers.q.outcome="GS";assert.equal(saved.items[0].max,3);assert.equal(saved.answers.q.outcome,"SC");});
