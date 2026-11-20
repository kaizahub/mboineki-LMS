const test = require("node:test");
const assert = require("node:assert/strict");
const doc = require("../../checklist-studio-v2-document.js");

const source = `
UGANDA NATIONAL EXAMINATIONS BOARD
CONTINUOUS ASSESSMENT OBSERVATION CHECKLIST
545 CHEMISTRY
Senior 3, Term 2
Instructions to the facilitator:
1. Tick indicators exhibited by the learner.
2. Record indicators observed for SC and GS.
Theme: Using Equations in Chemistry
Topic: Formulae, Stoichiometry, and Mole Concept
Learning Outcome(s): Practice scientific attitudes in investigating matter.
Subject Competency (SC): Appreciates scientific attitudes and values.
Generic Skill (GS): Cooperation and self-directed learning.
Learning Domain: Receiving / Affective
Level 1: Receiving
Subject Competency (SC):
The learner receives information through:
1. Listening to a teacher, peer or lab technician.
2. Watching a video clip.
3. Reading articles and books.
Generic Skill (GS):
The learner receives information through:
1. Listening to a teacher or peer.
2. Reading an article.
3. Consulting others.
Level 2: Responding
Subject Competency (SC):
The learner reacts to information by:
1. Asking relevant questions.
2. Responding to questions posed.
Generic Skill (GS):
The learner reacts to information by:
1. Asking relevant questions.
2. Making notes.
`;

test("extracts document heading, subject, class and assessment metadata",()=>{
 const x=doc.parse(source);
 assert.equal(x.organisation,"UGANDA NATIONAL EXAMINATIONS BOARD");
 assert.match(x.title,/CONTINUOUS ASSESSMENT OBSERVATION CHECKLIST/i);
 assert.equal(x.subject,"545 CHEMISTRY");
 assert.equal(x.classTerm,"Senior 3, Term 2");
 assert.equal(x.theme,"Using Equations in Chemistry");
 assert.equal(x.topic,"Formulae, Stoichiometry, and Mole Concept");
 assert.equal(x.instructions.length,2);
});

test("groups SC and GS indicators under the correct levels",()=>{
 const x=doc.parse(source);
 assert.equal(x.levels.length,2);
 assert.equal(x.levels[0].title,"Receiving");
 assert.equal(x.levels[0].scItems.length,3);
 assert.equal(x.levels[0].gsItems.length,3);
 assert.equal(x.levels[1].scItems.length,2);
 assert.equal(x.levels[1].gsItems.length,2);
 assert.match(x.levels[0].scDesc,/receives information through/i);
});

test("totals count SC and GS indicators and exclude not-assessed levels",()=>{
 const x=doc.parse(source),state={checked:{"1_SC_0":true,"1_GS_0":true,"2_SC_0":true},na:{2:true}};
 const t=doc.totals(x,state);
 assert.equal(t.sc,1);assert.equal(t.gs,1);
 assert.equal(t.maxSC,3);assert.equal(t.maxGS,3);
 assert.equal(t.observed,2);assert.equal(t.max,6);
 assert.equal(t.percent,33);
});

test("renders a print-ready assessment with logo, learner fields, metadata and print summary",()=>{
 const x=doc.parse(source),html=doc.documentHTML(x,"data:image/png;base64,AAAA");
 assert.match(html,/data:image\/png;base64,AAAA/);
 assert.match(html,/Learner’s Name/);
 assert.match(html,/Final Assessment Marks Summary/);
 assert.match(html,/Level 1: Receiving/);
 assert.match(html,/Generic Skill \(GS\)/);
});

test("export preserves learner identity, selected indicators, N/A and calculated totals",()=>{
 const x=doc.parse(source),state={checked:{"1_SC_0":true,"1_GS_0":true},na:{2:true},fields:{learnerName:"Test Learner",learnerId:"T-001",centreNo:"U1234",year:"2026"}};
 const html=doc.documentHTML(x,"data:image/png;base64,AAAA",{state,fields:state.fields});
 assert.match(html,/value="Test Learner"/);
 assert.match(html,/value="T-001"/);
 assert.match(html,/data-index="0" checked/);
 assert.match(html,/data-na="2" checked/);
 assert.match(html,/data-total="sc">1 \/ 3/);
 assert.match(html,/Overall Progress/);
});

test("standalone HTML export includes a live checklist update script and preserves state",()=>{
 const x=doc.parse(source),state={checked:{"1_SC_0":true},na:{2:true},fields:{learnerName:"Ada Learner",year:"2026"}};
 const html=doc.exportHTML(x,"data:image/png;base64,AAAA",state);
 assert.match(html,/<script>/);
 assert.match(html,/addEventListener\("change"/);
 assert.match(html,/value="Ada Learner"/);
 assert.match(html,/data-index="0" checked/);
 assert.match(html,/data-na="2" checked/);
});


test("renders valid, individually clickable SC and GS checkbox controls with valid count outputs",()=>{
 const x=doc.parse(source),html=doc.documentHTML(x,"");
 assert.equal((html.match(/<input type="checkbox" data-kind=/g)||[]).length,10);
 assert.match(html,/<output data-count="1_SC">0<\/output> \/ 3/);
 assert.match(html,/<output data-count="1_GS">0<\/output> \/ 3/);
 assert.doesNotMatch(html,/<output data-count="[^"]+"\d/);
});
