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


const unebExtractedExample = [
"UGANDA NATIONAL EXAMINATIONS BOARD",
"CONTINUOUS ASSESSMENT OBSERVATION CHECKLIST",
"545 CHEMISTRY",
"Senior 3, Term 3",
"Centre/CA No:",
"Year:",
"Learner's Name:",
"Learner ID:",
"Instructions to the facilitator:",
"1. This observation checklist contains one competency, which must be assessed by the",
"2. end of this term.",
"3. Please tick against the indicator(s) the learner has exhibited at every level assessed.",
"4. Record the number of indicators observed in the boxes provided at the end of each",
"5. level for Subject Competency (SC) and Generic Skill (GS).",
"6. Indicate N/A if the learner has not been assessed for a particular level(s).",
"7. Learning Outcome(s): 1. Understand and appreciate that chemical",
"8. reactions take place at different rates.",
"9. Understand the effect of various factors on",
"10. the rate of chemical reactions and recognise",
"11. that many reactions are reversible.",
"12. conditions on the rate of chemical reactions.",
"Theme:",
"Reactants and Products.",
"Topic:",
"Chemical reactions.",
"Subject Competency (SC):",
"Carries out investigation on the effect of external conditions on the rate of chemical reactions.",
"Generic Skill (GS):",
"Critical thinking and problem-solving.",
"Learning Domain:",
"Psychomotor.",
"Level 1: Imitation",
"Subject Competency (SC):",
"The learner follows a demonstrated procedure.",
"1. Sets up the apparatus as demonstrated.",
"Generic Skill (GS):",
"The learner demonstrates safe and orderly conduct.",
"1. Follows laboratory safety instructions.",
"Level 2: Manipulation",
"Subject Competency (SC):",
"The learner performs a procedure independently.",
"1. Measures reactants accurately.",
"Generic Skill (GS):",
"The learner solves a practical problem.",
"1. Selects appropriate apparatus.",
"Level 3: Precision",
"Subject Competency (SC):",
"The learner performs with accuracy.",
"1. Controls the reaction conditions.",
"Generic Skill (GS):",
"The learner evaluates evidence.",
"1. Records observations accurately.",
"Level 4: Articulation",
"Subject Competency (SC):",
"The learner coordinates several procedures.",
"1. Compares reaction rates under different conditions.",
"Generic Skill (GS):",
"The learner communicates findings.",
"1. Explains the observed differences.",
"Level 5: Naturalisation",
"Subject Competency (SC):",
"The learner performs fluently.",
"1. Repeats the investigation consistently.",
"Generic Skill (GS):",
"The learner applies problem-solving independently.",
"1. Suggests a suitable improvement."
].join("\n");

test("reconstructs the supplied UNEB-style PDF text into a complete structured checklist",()=>{
 const x=doc.parse(unebExtractedExample);
 assert.equal(x.organisation,"UGANDA NATIONAL EXAMINATIONS BOARD");
 assert.equal(x.title,"CONTINUOUS ASSESSMENT OBSERVATION CHECKLIST");
 assert.equal(x.subject,"545 CHEMISTRY");
 assert.equal(x.classTerm,"Senior 3, Term 3");
 assert.match(x.instructions[0],/one competency.*end of this term/i);
 assert.match(x.instructions[2],/number of indicators.*end of each level/i);
 assert.equal(x.instructions.length,4);
 assert.match(x.outcomes,/understand and appreciate.*different rates/i);
 assert.match(x.outcomes,/reactions are reversible/i);
 assert.equal(x.theme,"Reactants and Products.");
 assert.equal(x.topic,"Chemical reactions.");
 assert.match(x.competency,/external conditions/);
 assert.match(x.genericSkill,/Critical thinking and problem-solving/);
 assert.equal(x.domain,"Psychomotor.");
 assert.equal(x.levels.length,5);
 assert.deepEqual(x.levels.map(v=>v.title),["Imitation","Manipulation","Precision","Articulation","Naturalisation"]);
 assert.ok(x.levels.every(v=>v.scItems.length===1&&v.gsItems.length===1));
 const html=doc.documentHTML(x,"");
 for(const heading of ["UGANDA NATIONAL EXAMINATIONS BOARD","545 CHEMISTRY","Senior 3, Term 3","Reactants and Products.","Chemical reactions.","Psychomotor."])assert.ok(html.includes(heading),heading);
 assert.equal((html.match(/type="checkbox" data-kind=/g)||[]).length,10);
});


test("shows a clear warning instead of implying a blank 0/0 checklist can be ticked",()=>{
 const empty={organisation:"UGANDA NATIONAL EXAMINATIONS BOARD",title:"CONTINUOUS ASSESSMENT OBSERVATION CHECKLIST",subject:"545 CHEMISTRY",classTerm:"Senior 3, Term 3",instructions:[],levels:[1,2,3,4,5].map((num)=>({num,title:["Imitation","Manipulation","Precision","Articulation","Naturalisation"][num-1],scItems:[],gsItems:[],scDesc:"",gsDesc:""}))};
 const html=doc.documentHTML(empty,"");
 assert.match(html,/Level 5: Naturalisation/);
 assert.match(html,/data-total="all">0 \\/ 0/);
});
