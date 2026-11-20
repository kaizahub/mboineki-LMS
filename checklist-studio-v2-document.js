/* Checklist Studio V2 — structured assessment document preview and export.
   Browser/Node compatible parser. Rendering is isolated from LMS modules. */
(function(root){"use strict";
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const clean=v=>String(v||"").replace(/\s+/g," ").trim();
const sourceText=source=>{
 const raw=String(source||"").replace(/\r/g,"");
 if(!/<\/?[a-z][\s\S]*>/i.test(raw)||typeof DOMParser==="undefined")return raw;
 const parsed=new DOMParser().parseFromString(raw,"text/html");
 const blockTags=new Set(["ADDRESS","ARTICLE","ASIDE","BLOCKQUOTE","DIV","DL","DT","DD","FIELDSET","FIGCAPTION","FIGURE","FOOTER","FORM","H1","H2","H3","H4","H5","H6","HEADER","HR","LI","MAIN","NAV","OL","P","PRE","SECTION","TABLE","TBODY","TD","TH","THEAD","TR","UL"]);
 const read=node=>{
  if(node.nodeType===3)return node.nodeValue||"";
  if(node.nodeType!==1)return Array.from(node.childNodes||[]).map(read).join("");
  const tag=node.tagName;
  if(["SCRIPT","STYLE","NOSCRIPT","TEMPLATE","SVG"].includes(tag))return "";
  if(tag==="BR")return "\n";
  if(tag==="INPUT"&&String(node.type||"").toLowerCase()==="checkbox")return "☐ ";
  const value=Array.from(node.childNodes).map(read).join("");
  return blockTags.has(tag)?"\n"+value+"\n":value;
 };
 return read(parsed.body).replace(/[\t ]+\n/g,"\n").replace(/\n{3,}/g,"\n\n");
};
function extractEmbeddedLevels(source){
 const text=String(source||"");
 const match=text.match(/(?:const|let|var)\s+levelDefs\s*=\s*\[/);
 if(!match)return [];
 const start=match.index+match[0].lastIndexOf("[");
 let i=start;
 const skip=()=>{while(i<text.length&&/\s|,/.test(text[i]))i++};
 const string=()=>{
  const quote=text[i++];let out="";
  while(i<text.length){const ch=text[i++];if(ch===quote)return out;if(ch==="\\"){const next=text[i++];const map={n:"\n",r:"\r",t:"\t",b:"\b",f:"\f"};out+=Object.prototype.hasOwnProperty.call(map,next)?map[next]:next}else out+=ch}
  throw Error("Unterminated levelDefs string");
 };
 const value=()=>{
  skip();const ch=text[i];
  if(ch==="'"||ch==='"')return string();
  if(ch==="["){i++;const a=[];skip();while(text[i]!=="]"){a.push(value());skip();if(text[i]===","){i++;skip()}else if(text[i]!=="]")throw Error("Invalid levelDefs array")}i++;return a}
  if(ch==="{"){i++;const o={};skip();while(text[i]!=="}"){let key;if(text[i]==="'"||text[i]==='"')key=string();else{const m=text.slice(i).match(/^[A-Za-z_$][\w$]*/);if(!m)throw Error("Invalid levelDefs key");key=m[0];i+=key.length}skip();if(text[i++]!==":")throw Error("Invalid levelDefs property");o[key]=value();skip();if(text[i]===","){i++;skip()}else if(text[i]!=="}")throw Error("Invalid levelDefs object")}i++;return o}
  const num=text.slice(i).match(/^-?\d+(?:\.\d+)?/);if(num){i+=num[0].length;return Number(num[0])}
  const ident=text.slice(i).match(/^(?:true|false|null)\b/);if(ident){i+=ident[0].length;return ident[0]==="true"?true:ident[0]==="false"?false:null}
  throw Error("Unsupported levelDefs value");
 };
 try{const result=value();return Array.isArray(result)?result.map((lv,index)=>({num:Number(lv.num||index+1),title:clean(lv.title||""),scDesc:clean(lv.scDesc||""),gsDesc:clean(lv.gsDesc||""),scItems:Array.isArray(lv.scItems)?lv.scItems.map(clean):[],gsItems:Array.isArray(lv.gsItems)?lv.gsItems.map(clean):[]})):[]}catch(_){return []}
}
const numbered=s=>/^(?:(?:\d{1,2}[.)])|[•●▪◦*\-]|[☐□☑✓])\s*/.test(s);
const strip=s=>clean(s).replace(/^(?:(?:\d{1,2}[.)])|[•●▪◦*\-]|[☐□☑✓])\s*/,"").trim();
function parse(source){
 const raw=sourceText(source).split("\n").map(x=>clean(x.replace(/\*\*/g,""))).filter(Boolean);
 const lines=[];
 raw.forEach(line=>{
  const last=lines[lines.length-1];
  // PDF extraction sometimes splits a heading's label from its value.
  if(last&&/^(?:Theme|Topic|Learning Outcome(?:s|\(s\))?|Subject Competency(?: \(SC\))?|Generic Skill(?: \(GS\))?|Learning Domain)\s*[:：]$/i.test(last)){
   lines.push(line);return;
  }
  lines.push(line);
 });
 const doc={organisation:"",title:"",subject:"",classTerm:"",theme:"",topic:"",outcomes:"",competency:"",genericSkill:"",domain:"",instructions:[],levels:[]};
 const embeddedLevels=extractEmbeddedLevels(source);
 let level=null,section="",collectInstructions=false,collectOutcome=false,pendingField="",header=[];
 const labels=[
  ["theme","Theme"],["topic","Topic"],["outcomes","Learning\\s+Outcome\\s*(?:s|\\(\\s*s\\s*\\))?"],["competency","Subject Competency(?:\\s*\\(SC\\))?"],["genericSkill","Generic Skill(?:\\s*\\(GS\\))?"],["domain","Learning Domain"]
 ];
 const labelMatch=line=>{for(const [key,label] of labels){const m=line.match(new RegExp("^"+label+"\\s*[:：]\\s*(.*)$","i"));if(m)return {key,value:m[1]}}return null};
 const labelOnly=line=>{for(const [key,label] of labels)if(new RegExp("^"+label+"\\s*[:：]?$","i").test(line))return key;return ""};
 const addInstruction=line=>{
  const value=strip(line);if(!value)return;
  const prev=doc.instructions.length-1;
  if(prev>=0&&!/[.!?;:]$/.test(doc.instructions[prev]))doc.instructions[prev]=clean(doc.instructions[prev]+" "+value);
  else doc.instructions.push(value);
 };
 const startLevel=line=>{const m=line.match(/^level\s*(\d+)\s*[:—-]\s*(.*)$/i);if(!m)return false;level={num:Number(m[1]),title:clean(m[2]),scDesc:"",gsDesc:"",scItems:[],gsItems:[]};doc.levels.push(level);section="";collectInstructions=false;collectOutcome=false;pendingField="";return true};
 for(let i=0;i<lines.length;i++){
  const line=lines[i],normalized=strip(line);
  if(/^page\s+\d+\s+of\s+\d+$/i.test(line))continue;
  if(/^level\s+\d+\s+indicators$/i.test(line)||/^SC\s+GS$/i.test(line))continue;
  if(startLevel(normalized))continue;
  if(/^instructions?\s*(?:to the facilitator)?\s*[:：]?$/i.test(line)){collectInstructions=true;collectOutcome=false;section="";continue}
  const lm=labelMatch(normalized);
  const only=labelOnly(normalized);
  if(lm||only){
   const key=lm?.key||only,value=lm?.value||"";
   collectInstructions=false;collectOutcome=key==="outcomes";section="";pendingField=value?"":key;
   if(level&&(key==="competency"||key==="genericSkill")){
    section=key==="competency"?"SC":"GS";
    const target=section==="SC"?"scDesc":"gsDesc";
    if(value)level[target]=clean(value);
   }else if(value)doc[key]=key==="outcomes"?clean(value):clean(value);
   continue;
  }
  if(pendingField){
   const key=pendingField;pendingField="";
   if(level&&(key==="competency"||key==="genericSkill")){
    const kind=key==="competency"?"SC":"GS",items=kind==="SC"?"scItems":"gsItems";
    if(numbered(line))level[items].push(strip(line));
    else{const target=kind==="SC"?"scDesc":"gsDesc";level[target]=clean((level[target]+" "+line))}
   }else doc[key]=clean((doc[key]+" "+strip(line)));
   continue;
  }
  if(collectOutcome){doc.outcomes=clean(doc.outcomes+" "+strip(line));continue}
  if(collectInstructions){addInstruction(line);continue}
  const scHeading=level&&line.match(/^subject competency\s*\(SC\)\s*[:：]?\s*(.*)$/i);
  const gsHeading=level&&line.match(/^generic skill\s*\(GS\)\s*[:：]?\s*(.*)$/i);
  if(scHeading){section="SC";if(scHeading[1])level.scDesc=clean((level.scDesc+" "+scHeading[1]));continue}
  if(gsHeading){section="GS";if(gsHeading[1])level.gsDesc=clean((level.gsDesc+" "+gsHeading[1]));continue}
  if(/^subject competency\s*\(SC\)\s*[:：]?\s*$/i.test(line)){section="SC";continue}
  if(/^generic skill\s*\(GS\)\s*[:：]?\s*$/i.test(line)){section="GS";continue}
  if(level){
   if(section==="SC"||section==="GS"){
    const target=section==="SC"?"scItems":"gsItems";
    if(numbered(line))level[target].push(strip(line));
    else if(!level[target].length){const key=section==="SC"?"scDesc":"gsDesc";level[key]=clean(level[key]+" "+line)}
    else{const arr=level[target];arr[arr.length-1]=clean(arr[arr.length-1]+" "+line)}
   }else if(!level.title)level.title=line;
   continue;
  }
  if(/^\d{3,}\s+[A-Za-z]/.test(line)){doc.subject=line;continue}
  if(/^(senior|s\.?\s*\d|year\s*\d|grade\s*\d)/i.test(line)){doc.classTerm=line;continue}
  if(/^(uganda national examinations board|uneb|school|college|institution)/i.test(line)&&!doc.organisation){doc.organisation=line;continue}
  if(/checklist|assessment|observation|continuous/i.test(line)&&!doc.title){doc.title=line;continue}
  if(header.length<10)header.push(line);
 }
 if(!doc.organisation)doc.organisation=header.find(x=>/uganda national examinations board|uneb/i.test(x))||"";
 if(!doc.title)doc.title=header.find(x=>/checklist|assessment|observation|continuous/i.test(x))||"CONTINUOUS ASSESSMENT OBSERVATION CHECKLIST";
 if(!doc.subject)doc.subject=header.find(x=>/^\d{3,}\s+[A-Za-z]/.test(x))||header.find(x=>/\b(chemistry|physics|biology|mathematics|english|geography|history)\b/i.test(x))||"";
 if(!doc.classTerm)doc.classTerm=header.find(x=>/^(senior|s\.?\s*\d|year\s*\d|grade\s*\d)/i.test(x))||"";
 if(!doc.levels.length&&embeddedLevels.length)doc.levels=embeddedLevels;
 if(!doc.levels.length){
  const fallback={num:1,title:"Assessment indicators",scDesc:"",gsDesc:"",scItems:[],gsItems:[]};let active="SC";
  for(const line of lines){if(/^generic skill/i.test(line)){active="GS";continue}if(/^subject competency/i.test(line)){active="SC";continue}if(numbered(line))fallback[active==="SC"?"scItems":"gsItems"].push(strip(line))}
  if(fallback.scItems.length||fallback.gsItems.length)doc.levels.push(fallback);
 }
 doc.levels.forEach((lv,i)=>{if(!lv.num)lv.num=i+1;lv.scItems=lv.scItems.filter(Boolean);lv.gsItems=lv.gsItems.filter(Boolean)});
 return doc;
}
function totals(doc,state){
 let sc=0,gs=0,maxSC=0,maxGS=0;
 doc.levels.forEach(lv=>{const na=!!state.na[lv.num];if(na)return;const a=lv.scItems.length,b=lv.gsItems.length;maxSC+=a;maxGS+=b;lv.scItems.forEach((_,i)=>{if(state.checked[lv.num+"_SC_"+i])sc++});lv.gsItems.forEach((_,i)=>{if(state.checked[lv.num+"_GS_"+i])gs++})});
 const max=maxSC+maxGS,observed=sc+gs;return {sc,gs,maxSC,maxGS,observed,max,percent:max?Math.round(observed/max*100):0};
}
function documentHTML(doc,logo,opts={}){
 const state=opts.state||{checked:{},na:{},fields:{}},fields=opts.fields||state.fields||{},t=totals(doc,state);
 const title=doc.title||"CONTINUOUS ASSESSMENT OBSERVATION CHECKLIST";
 const levels=doc.levels.map(lv=>{
  const sc=lv.scItems.map((text,i)=>{const id="indicator_L"+lv.num+"_SC_"+i;return '<div class="indicator-item"><input id="'+id+'" type="checkbox" data-kind="SC" data-level="'+lv.num+'" data-index="'+i+'"'+(state.checked[lv.num+"_SC_"+i]?" checked":"")+(state.na[lv.num]?" disabled":"")+'><label for="'+id+'">'+esc(text)+'</label></div>'}).join("");
  const gs=lv.gsItems.map((text,i)=>{const id="indicator_L"+lv.num+"_GS_"+i;return '<div class="indicator-item"><input id="'+id+'" type="checkbox" data-kind="GS" data-level="'+lv.num+'" data-index="'+i+'"'+(state.checked[lv.num+"_GS_"+i]?" checked":"")+(state.na[lv.num]?" disabled":"")+'><label for="'+id+'">'+esc(text)+'</label></div>'}).join("");
  const scCount=state.na[lv.num]?"N/A":lv.scItems.filter((_,i)=>!!state.checked[lv.num+"_SC_"+i]).length;
  const gsCount=state.na[lv.num]?"N/A":lv.gsItems.filter((_,i)=>!!state.checked[lv.num+"_GS_"+i]).length;
  return '<section class="level-block" data-level-block="'+lv.num+'"><div class="level-header-row"><div class="level-title-group"><h3>Level '+lv.num+': '+esc(lv.title)+'</h3><label class="na-label"><input type="checkbox" data-na="'+lv.num+'"'+(state.na[lv.num]?" checked":"")+'> <b>N/A — Level Not Assessed</b></label></div><table class="indicator-score-table"><tr><th colspan="2">Level '+lv.num+' Indicators</th></tr><tr><td>SC</td><td class="thick-border-left">GS</td></tr><tr><td><output data-count="'+lv.num+'_SC">'+scCount+'</output></td><td class="thick-border-left"><output data-count="'+lv.num+'_GS">'+gsCount+'</output></td></tr></table></div>'+(lv.scItems.length?'<div class="section-box"><div class="section-title">Subject Competency (SC):</div>'+(lv.scDesc?'<div class="section-desc">'+esc(lv.scDesc)+'</div>':"")+sc+'</div>':"")+(lv.gsItems.length?'<div class="section-box"><div class="section-title">Generic Skill (GS):</div>'+(lv.gsDesc?'<div class="section-desc">'+esc(lv.gsDesc)+'</div>':"")+gs+'</div>':"")+'</section>';
 }).join("");
 const instructions=doc.instructions.length?'<div class="instructions-block"><h4>Instructions to the facilitator:</h4><ol>'+doc.instructions.map(x=>'<li>'+esc(x)+'</li>').join("")+'</ol></div>':"";
 const metadata=[["Theme",doc.theme],["Topic",doc.topic],["Learning Outcome(s)",doc.outcomes],["Subject Competency (SC)",doc.competency],["Generic Skill (GS)",doc.genericSkill],["Learning Domain",doc.domain]].filter(x=>x[1]);
 const meta=metadata.length?'<table class="meta-table">'+metadata.map(x=>'<tr><td class="label">'+esc(x[0])+':</td><td>'+esc(x[1])+'</td></tr>').join("")+'</table>':"";
 return '<div class="container" id="mainContainer"><header class="uneb-header">'+(logo?'<img class="uneb-official-logo" alt="Assessment logo" src="'+logo+'">':"")+'<div class="uneb-title">'+esc(doc.organisation||"")+'</div><div class="uneb-title">'+esc(title)+'</div><div class="uneb-subject">'+esc(doc.subject||"")+'</div><div class="uneb-class-term">'+esc(doc.classTerm||"")+'</div></header><div class="info-grid"><div class="info-field"><label>Centre/CA No:</label><input class="doc-field" data-field="centreNo" value="'+esc(fields.centreNo||"")+'"></div><div class="info-field"><label>Year:</label><input class="doc-field" data-field="year" value="'+esc(fields.year||new Date().getFullYear())+'"></div><div class="info-field"><label>Learner’s Name:</label><input class="doc-field" data-field="learnerName" value="'+esc(fields.learnerName||"")+'"></div><div class="info-field"><label>Learner ID:</label><input class="doc-field" data-field="learnerId" value="'+esc(fields.learnerId||"")+'"></div></div>'+instructions+meta+'<div id="levelsContainer">'+levels+'</div><div class="summary-bar"><div><span>SC Total</span><b data-total="sc">'+t.sc+' / '+t.maxSC+'</b></div><div><span>GS Total</span><b data-total="gs">'+t.gs+' / '+t.maxGS+'</b></div><div><span>Total Observed</span><b data-total="all">'+t.observed+' / '+t.max+'</b></div><div><span>Progress</span><b data-total="percent">'+t.percent+'%</b><div class="progress-track"><div class="progress-fill" data-total="fill" style="width:'+t.percent+'%"></div></div></div></div><div class="print-summary-box"><table class="print-summary-table"><caption>Final Assessment Marks Summary</caption><thead><tr><th>Subject Competency (SC)</th><th>Generic Skill (GS)</th><th>Total Indicators Observed</th><th>Overall Progress (%)</th></tr></thead><tbody><tr><td data-print="sc">'+t.sc+' / '+t.maxSC+'</td><td data-print="gs">'+t.gs+' / '+t.maxGS+'</td><td data-print="all">'+t.observed+' / '+t.max+'</td><td data-print="percent">'+t.percent+'%</td></tr></tbody></table></div><footer>'+esc(doc.organisation||"Assessment Checklist")+' • Continuous Assessment Observation Checklist</footer></div>';
}
function css(){return ':root{--primary:#1457a6;--text:#000;--muted:#475569}*{box-sizing:border-box}body{margin:0;padding:20px;font-family:"Times New Roman",Times,Georgia,serif;background:#fff;color:#000}.container{max-width:950px;margin:0 auto;background:#fff;padding:10px}.uneb-header{text-align:center;margin-bottom:25px}.uneb-official-logo{display:block;margin:0 auto 12px;max-height:80px;max-width:200px;width:auto;object-fit:contain}.uneb-title{font-size:1.15rem;font-weight:bold;text-transform:uppercase;margin:4px 0;letter-spacing:.5px}.uneb-subject,.uneb-class-term{font-size:1.1rem;font-weight:bold;margin:4px 0}.uneb-class-term{margin-bottom:25px}.info-grid{display:grid;grid-template-columns:1fr 1fr;gap:16px 40px;margin-bottom:30px}.info-field{display:flex;align-items:baseline;font-size:1rem;font-weight:bold}.info-field label{white-space:nowrap;margin-right:8px}.doc-field{flex:1;min-width:80px;border:0;border-bottom:1.5px dotted #000;border-radius:0;background:transparent;color:#000;padding:0 4px;font:inherit;font-weight:bold;outline:0}.instructions-block{margin-bottom:25px;font-size:.95rem}.instructions-block h4{margin:0 0 6px;font-size:1rem}.instructions-block ol{margin:0;padding-left:20px}.instructions-block li{margin-bottom:4px;line-height:1.35}.meta-table{width:100%;border-collapse:collapse;margin-bottom:30px;font-size:.95rem}.meta-table td{padding:6px 0;vertical-align:top;border:0}.meta-table td.label{font-weight:bold;width:28%;padding-right:10px}.level-block{margin-bottom:35px;break-inside:avoid}.level-header-row{display:flex;justify-content:space-between;align-items:flex-start;gap:15px;margin-bottom:15px}.level-title-group{display:flex;flex-direction:column;gap:6px}.level-title-group h3{margin:0;font-size:1.15rem}.na-label{font-size:.9rem;font-weight:normal;cursor:pointer}.indicator-score-table{border-collapse:collapse;text-align:center;background:#fff}.indicator-score-table td,.indicator-score-table th{border:1px solid #000;padding:2px 10px;font-size:.9rem;font-weight:bold}.thick-border-left{border-left:3px solid #000!important}.section-box{margin-bottom:18px}.section-title{font-size:1rem;font-weight:bold;margin-bottom:4px}.section-desc{font-style:italic;font-size:.93rem;margin-bottom:10px;line-height:1.35}.indicator-item{display:flex;align-items:flex-start;gap:10px;padding:3px 0;font-size:.95rem}.indicator-item input{width:auto;margin-top:3px;accent-color:#1457a6}.indicator-item label{line-height:1.35;cursor:pointer;flex:1}.summary-bar{position:sticky;bottom:10px;background:#0f172a;color:#fff;border-radius:8px;padding:12px 18px;margin-top:30px;display:grid;grid-template-columns:repeat(4,1fr);gap:10px;z-index:5;font-family:Arial,sans-serif}.summary-bar div{text-align:center}.summary-bar span{font-size:.72rem;text-transform:uppercase;color:#94a3b8;font-weight:700}.summary-bar b{display:block;font-size:1.2rem;color:#38bdf8;margin-top:2px}.progress-track{height:6px;background:#334155;border-radius:99px;overflow:hidden;margin-top:5px}.progress-fill{height:100%;background:#38bdf8;width:0}.print-summary-box{display:none;margin-top:30px;break-inside:avoid}.print-summary-table{width:100%;border-collapse:collapse}.print-summary-table caption{text-align:left;font-weight:bold;text-transform:uppercase;padding-bottom:8px;border-bottom:2px solid #000}.print-summary-table th,.print-summary-table td{border:1px solid #000;padding:8px 12px;text-align:center;font-weight:bold}.print-summary-table th{background:#f8fafc;text-transform:uppercase;font-size:.85rem}.actions-bar{display:flex;gap:10px;flex-wrap:wrap;margin:20px auto;max-width:950px}.actions-bar button{border:0;border-radius:6px;padding:10px 16px;font-weight:bold;cursor:pointer}footer{text-align:center;color:#475569;padding:20px 0 10px;font: .82rem Arial,sans-serif}@page{size:A4 portrait;margin:12mm 12mm 15mm}@media(max-width:650px){body{padding:5px}.info-grid{grid-template-columns:1fr}.level-header-row{flex-direction:column}.summary-bar{grid-template-columns:repeat(2,1fr)}}@media print{body{padding:0}.container{max-width:none;width:100%;padding:0}.summary-bar{display:none!important}.print-summary-box{display:block!important}.level-block{break-inside:avoid}.indicator-item{break-inside:avoid}.na-label input,.indicator-item input{print-color-adjust:exact}}';}
function exportHTML(doc,logo,state={checked:{},na:{},fields:{}}){
 const body=documentHTML(doc,logo,{state,fields:state.fields});
 const script='<script>(function(){function update(){let sc=0,gs=0,maxSC=0,maxGS=0;document.querySelectorAll("[data-level-block]").forEach(block=>{const n=block.dataset.levelBlock,na=!!block.querySelector("[data-na]")?.checked;["SC","GS"].forEach(kind=>{const inputs=[...block.querySelectorAll("[data-kind=\\""+kind+"\\"]")],count=inputs.filter(x=>x.checked).length,out=block.querySelector("[data-count=\\""+n+"_"+kind+"\\"]");if(out)out.textContent=na?"N/A":String(count);if(!na){if(kind==="SC"){sc+=count;maxSC+=inputs.length}else{gs+=count;maxGS+=inputs.length}}})});const all=sc+gs,max=maxSC+maxGS,pct=max?Math.round(all/max*100):0,values={sc:sc+" / "+maxSC,gs:gs+" / "+maxGS,all:all+" / "+max,percent:pct+"%"};Object.keys(values).forEach(k=>document.querySelectorAll("[data-total=\\""+k+"\\"],[data-print=\\""+k+"\\"]").forEach(el=>el.textContent=values[k]));const fill=document.querySelector("[data-total=\\"fill\\"]");if(fill)fill.style.width=pct+"%"}document.addEventListener("change",e=>{const el=e.target;if(el.matches("[data-na]")){const n=el.dataset.na;document.querySelectorAll("[data-level=\\""+n+"\\"]").forEach(x=>{x.disabled=el.checked;if(el.checked)x.checked=false})}update()});document.addEventListener("input",e=>{if(e.target.matches("[data-field]"))e.target.setAttribute("value",e.target.value)});update()})();<\/script>';
 return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+esc(doc.title||"Assessment checklist")+'</title><style>'+css()+'</style></head><body>'+body+script+'</body></html>';
}
function mount(host,doc,logo,initialState={}){
 if(!host)throw Error("Document preview container not found.");
 const state={checked:{...(initialState.checked||{})},na:{...(initialState.na||{})},fields:{year:String(new Date().getFullYear()),...(initialState.fields||{})}};const indicatorCount=doc.levels.reduce((n,lv)=>n+lv.scItems.length+lv.gsItems.length,0);const warning=indicatorCount?"":'<div class="cs2-document-warning" role="status"><strong>No SC/GS indicator statements were extracted.</strong> The five levels and score boxes can be displayed, but there are no indicator checkboxes to tick yet. Re-extract the original text-based PDF or correct the extracted text so each level includes its Subject Competency (SC) and Generic Skill (GS) indicator statements. The system will not invent missing indicators.</div>';host.innerHTML='<div class="cs2-document-actions"><button type="button" data-doc-print>Print Learner Checklist</button><button type="button" data-doc-html>Export Clickable HTML</button><button type="button" data-doc-reset>Reset Checklist</button></div>'+warning+'<div class="cs2-document-preview">'+documentHTML(doc,logo,{state,fields:state.fields})+'</div>';
 const preview=host.querySelector(".cs2-document-preview");const styleEl=document.createElement("style");const scoped=css().replace(/(^|[{}])\s*([^@{}][^{}]*)\{/g,(all,sep,selectors)=>sep+selectors.split(",").map(sel=>{const x=sel.trim();if(x===":root"||x==="body")return ".cs2-document-preview";if(x==="*")return ".cs2-document-preview *";return ".cs2-document-preview "+x}).join(",")+"{");styleEl.textContent='.cs2-document-warning{margin:10px 0;padding:12px 14px;border:1px solid #d97706;border-left:4px solid #d97706;border-radius:6px;background:#fffbeb;color:#78350f;font:14px/1.45 Arial,sans-serif}.cs2-document-preview{background:#fff;color:#000;padding:12px;border-radius:8px;overflow:auto}.cs2-document-actions{display:flex;gap:8px;flex-wrap:wrap;margin:12px 0}.cs2-document-actions button{border:0;border-radius:7px;padding:9px 13px;background:#1457a6;color:#fff;font-weight:700;cursor:pointer}'+scoped;host.prepend(styleEl);
 const update=()=>{const t=totals(doc,state);doc.levels.forEach(lv=>{["SC","GS"].forEach(kind=>{const n=lv[kind==="SC"?"scItems":"gsItems"].filter((_,i)=>!!state.checked[lv.num+"_"+kind+"_"+i]).length;const o=preview.querySelector('[data-count="'+lv.num+"_"+kind+'"]');if(o)o.textContent=state.na[lv.num]?"N/A":String(n)})});const values={sc:t.sc+" / "+t.maxSC,gs:t.gs+" / "+t.maxGS,all:t.observed+" / "+t.max,percent:t.percent+"%"};Object.entries(values).forEach(([k,v])=>{preview.querySelectorAll('[data-total="'+k+'"],[data-print="'+k+'"]').forEach(el=>el.textContent=v)});const fill=preview.querySelector('[data-total="fill"]');if(fill)fill.style.width=t.percent+"%"};
 preview.addEventListener("input",e=>{const el=e.target;if(el.matches("[data-field]"))state.fields[el.dataset.field]=el.value});
 preview.addEventListener("change",e=>{const el=e.target;if(el.matches("[data-na]")){const n=el.dataset.na;state.na[n]=el.checked;preview.querySelectorAll('[data-level="'+n+'"]').forEach(c=>{c.disabled=el.checked;if(el.checked){c.checked=false;state.checked[n+"_"+c.dataset.kind+"_"+c.dataset.index]=false}})}else if(el.matches("[data-kind]"))state.checked[el.dataset.level+"_"+el.dataset.kind+"_"+el.dataset.index]=el.checked;update()});
 host.querySelector("[data-doc-print]").onclick=()=>{const w=window.open("","_blank");if(!w){alert("Allow pop-ups to print or save as PDF.");return}w.document.write('<!doctype html><html><head><meta charset="utf-8"><title>'+esc(doc.title)+'</title><style>'+css()+'</style></head><body>'+documentHTML(doc,logo,{state})+'</body></html>');w.document.close();w.onload=()=>w.print()};
 const htmlButton=host.querySelector("[data-doc-html]");if(htmlButton)htmlButton.onclick=()=>{const html=exportHTML(doc,logo,state);const blob=new Blob([html],{type:"text/html;charset=utf-8"}),url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download="formatted-assessment-checklist.html";a.click();setTimeout(()=>URL.revokeObjectURL(url),1500)};
 const resetButton=host.querySelector("[data-doc-reset]");if(resetButton)resetButton.onclick=()=>{Object.keys(state.checked).forEach(k=>state.checked[k]=false);Object.keys(state.na).forEach(k=>state.na[k]=false);preview.querySelectorAll('input[type="checkbox"]').forEach(x=>{x.checked=false;x.disabled=false});Object.keys(state.fields).forEach(k=>{if(k!=="year")state.fields[k]=""});state.fields.year=String(new Date().getFullYear());preview.querySelectorAll("[data-field]").forEach(el=>{el.value=state.fields[el.dataset.field]||""});update()};update();return {doc,state,update};
}
const api={parse,totals,documentHTML,exportHTML,mount,css};if(typeof module!=="undefined"&&module.exports)module.exports=api;root.ChecklistStudioV2Document=api;
})(typeof window!=="undefined"?window:globalThis);
