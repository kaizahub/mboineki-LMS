const test = require("node:test");
const assert = require("node:assert/strict");
const core = require("../../checklist-studio-v2-core.js");

test("SC and GS earn full marks; N/A is excluded from the denominator", () => {
  const r = core.calculate([
    {id:"a",text:"SC item",max:4},
    {id:"b",text:"GS item",max:3},
    {id:"c",text:"Not applicable",max:2}
  ], {a:{outcome:"SC"},b:{outcome:"GS"},c:{outcome:"NA"}});
  assert.equal(r.earned,7);
  assert.equal(r.maximum,7);
  assert.equal(r.na,1);
  assert.equal(r.percent,100);
  assert.deepEqual(r.items.map(i=>i.awarded),[4,3,null]);
});

test("GS contributes to the applicable maximum and full score", () => {
  const r=core.calculate([{id:"a",max:5},{id:"b",max:5}],{a:{outcome:"SC"},b:{outcome:"GS"}});
  assert.equal(r.earned,10);
  assert.equal(r.maximum,10);
  assert.equal(r.percent,100);
});

test("PART is automatically awarded half marks without manual mark entry",()=>{
  const r=core.calculate([{id:"q",text:"Q",max:2.5}],{q:{outcome:"PART"}});
  assert.equal(r.earned,1.25);
  assert.equal(r.maximum,2.5);
  assert.equal(r.percent,50);
});

test("all N/A yields a safe zero denominator",()=>{
  const r=core.calculate([{id:"x",text:"X",max:1}],{x:{outcome:"NA"}});
  assert.equal(r.maximum,0);assert.equal(r.earned,0);assert.equal(r.percent,0);
});

test("every scored item requires an explicit outcome",()=>{
  assert.throws(()=>core.calculate([{id:"x",max:1}],{}),/Select an outcome/);
});

test("automatic grade uses the configured school scale",()=>{
  const rules=[{min:80,grade:"A",remark:"Excellent"},{min:60,grade:"B",remark:"Good"},{min:0,grade:"F",remark:"Needs improvement"}];
  assert.deepEqual(core.gradeForPercent(82,rules),{grade:"A",remark:"Excellent",minimum:80});
  assert.deepEqual(core.gradeForPercent(61,rules),{grade:"B",remark:"Good",minimum:60});
  assert.deepEqual(core.gradeForPercent(59,rules),{grade:"F",remark:"Needs improvement",minimum:0});
});

test("grade rules require a unique 0% band",()=>{
  assert.throws(()=>core.normalizeGradeRules([{min:50,grade:"P"},{min:50,grade:"F"}]),/unique thresholds/);
});

test("reject invalid maxima and invalid partial-credit settings",()=>{
  assert.throws(()=>core.calculate([{id:"x",max:0}],{}));
  assert.throws(()=>core.calculate([{id:"x",max:1}],{x:{outcome:"PART"}},{partialCreditRate:1.2}));
});

test("saved snapshot is deep copied",()=>{
  const src={items:[{text:"Question",max:3}],answers:{q:{outcome:"SC"}}};
  const saved=core.snapshot(src);
  src.items[0].max=10;src.answers.q.outcome="GS";
  assert.equal(saved.items[0].max,3);assert.equal(saved.answers.q.outcome,"SC");
});
