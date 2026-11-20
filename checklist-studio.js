/* Mboineki LMS Smart Checklist Studio — v1.
   PDF text extraction, editable checklist builder, interactive learner runner,
   local drafts and local learner records. Central database/AI processing is next. */
(() => {
  "use strict";
  if(window.mboinekiChecklistStudioLoaded)return;
  window.mboinekiChecklistStudioLoaded=true;
  const core=()=>window.MboinekiChecklistCore;
  const $=id=>document.getElementById(id);
  const api=()=>window.MboinekiLMS;
  const toast=(m,t)=>window.toast?window.toast(m,t||"success"):alert(m);
  let draft={title:"Untitled Checklist",subject:"",className:"",sections:[{id:"section-1",title:"Checklist Items",indicators:[]}]};
  let sourceName="";
  const esc=v=>core().esc(v);
  const draftKey="mboineki_checklist_drafts_v1",recordKey="mboineki_checklist_records_v1";\n  let assessmentAnswers={};
  function styles(){
    if($("checklistStudioStyles"))return;
    const s=document.createElement("style");s.id="checklistStudioStyles";
    s.textContent=`
      .cs-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:12px}
      .cs-panel{border:1px solid var(--line);background:var(--surface2);border-radius:12px;padding:14px;margin:12px 0}
      .cs-progress{height:8px;background:var(--surface3);border-radius:20px;overflow:hidden}.cs-progress span{display:block;height:100%;background:var(--success);transition:width .2s}
      .cs-item{display:flex;gap:10px;align-items:flex-start;padding:10px;border-bottom:1px solid var(--line)}
      .cs-item input[type=checkbox]{width:18px;height:18px;margin-top:2px}.cs-item label{flex:1;margin:0;color:var(--text)}
      .cs-muted{color:var(--muted);font-size:12px;line-height:1.6}.cs-textarea{width:100%;min-height:180px;white-space:pre-wrap}
      .cs-actions{display:flex;gap:8px;flex-wrap:wrap}.cs-table-wrap{overflow:auto}.cs-table{width:100%;border-collapse:collapse;min-width:500px}
      .cs-table td,.cs-table th{border:1px solid var(--line);padding:8px;text-align:left}.cs-table th{background:var(--surface3)}
      @media(max-width:640px){.cs-panel{padding:10px}.cs-actions button{flex:1}}
    `;document.head.appendChild(s);
  }
  function readStore(key){try{const v=JSON.parse(localStorage.getItem(key)||"[]");return Array.isArray(v)?v:[];}catch{return[];}}
  function parseLines(text){return String(text||"").split(/\r?\n/).map(x=>x.replace(/^\s*(?:[•●▪◦*\-]|\d+[.)])\s*/,"").trim()).filter(x=>x.length>3);}
  async function pdfText(file){
    if(!window.pdfjsLib){
      await new Promise((resolve,reject)=>{
        const s=document.createElement("script");s.src="https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js";
        s.onload=resolve;s.onerror=()=>reject(new Error("PDF reader could not be loaded."));document.head.appendChild(s);
      });
    }
    const lib=window.pdfjsLib;if(!lib)throw new Error("PDF reader unavailable. You may paste text manually.");
    lib.GlobalWorkerOptions.workerSrc="https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
    const pdf=await lib.getDocument({data:await file.arrayBuffer()}).promise;let text="";
    for(let p=1;p<=pdf.numPages;p++){
      const page=await pdf.getPage(p),items=(await page.getTextContent()).items,lines=[];
      items.forEach(item=>{if(!item.str?.trim())return;const y=Math.round(item.transform?.[5]||0);let row=lines.find(x=>x.y===y);if(!row){row={y,parts:[]};lines.push(row);}row.parts.push(item.str);});
      text+=lines.sort((a,b)=>b.y-a.y).map(x=>x.parts.join(" ").trim()).join("\n")+"\\n";
    }return text;
  }
  function libraryHtml(){
    const list=readStore(draftKey);
    return `<div class="cs-panel"><h3>Saved Checklist Drafts</h3>${list.length?'<div class="cs-table-wrap"><table class="cs-table"><thead><tr><th>Checklist</th><th>Indicators</th><th>Saved</th><th>Action</th></tr></thead><tbody>'+list.map((d,i)=>'<tr><td>'+esc(d.title)+'</td><td>'+((d.sections?.[0]?.indicators||[]).length)+'</td><td>'+esc(new Date(d.savedAt||Date.now()).toLocaleDateString())+'</td><td><button class="btn" data-load-draft="'+i+'">Open</button> <button class="btn danger" data-delete-draft="'+i+'">Delete</button></td></tr>').join("")+'</tbody></table></div>':'<p class="cs-muted">No drafts saved on this browser yet.</p>'}</div>`;
  }
  function open(){
    if(!api()?.sb||!api()?.state?.profile?.id){toast("Sign in to access Checklist Studio.","err");return;}
    const profile=api().state.profile||{},master=profile.platform_role==="MASTER_SUPER_ADMIN";
    if(!(master||(window.hasPermission&&window.hasPermission("manage_assessments")))){toast("You need assessment management permission to open Checklist Studio.","err");return;}
    styles();
    window.openModalContent(`
      <h2>☑️ Smart Checklist Studio</h2>
      <p class="muted">Upload a PDF or paste text. Review the checklist items, then build and use an interactive checklist. This first release saves drafts and records on this browser only.</p>
      ${libraryHtml()}
      <div class="cs-panel"><label>Checklist PDF<input id="csPdf" type="file" accept="application/pdf,.pdf"></label>
      <div class="cs-actions"><button class="btn primary" type="button" id="csExtract">Extract PDF text</button></div>
      <p id="csStatus" class="cs-muted" aria-live="polite">Text-based PDF extraction. Scanned PDFs require OCR, not yet supported in this version.</p></div>
      <div class="cs-grid"><div><label>Checklist title<input id="csTitle" value="${esc(draft.title)}"></label></div><div><label>Subject / Area<input id="csSubject" value="${esc(draft.subject)}"></label></div><div><label>Class / Level<input id="csClass" value="${esc(draft.className)}"></label></div></div>
      <div class="cs-panel"><label>Checklist text<textarea id="csSource" class="cs-textarea" placeholder="Paste extracted text or use Extract PDF text. One indicator per line."></textarea></label><p class="cs-muted">Edit extracted text as needed. One checklist indicator per line is best for this first version.</p><button class="btn" id="csGenerate" type="button">Build interactive checklist</button></div><div id="csPreview"></div>`);
    $("csExtract")?.addEventListener("click",async()=>{const file=$("csPdf")?.files?.[0];if(!file)return toast("Choose a PDF file first.","err");if(file.size>25*1024*1024)return toast("PDF too large (25 MB maximum).","err");$("csStatus").textContent="Extracting PDF text…";try{sourceName=file.name;const text=await pdfText(file);$("csSource").value=text;$("csStatus").textContent="Extracted from "+file.name+". Review and edit before building.";toast("Text extraction complete.","success");}catch(e){$("csStatus").textContent=e.message||"Extraction failed.";toast(e.message||"Extraction failed.","err");}});
    $("csGenerate")?.addEventListener("click",buildPreview);
    document.querySelectorAll("[data-load-draft]").forEach(b=>b.addEventListener("click",()=>{draft=readStore(draftKey)[Number(b.dataset.loadDraft)]||draft;sourceName=draft.sourceFile||"";open();if($("csSource"))$("csSource").value=draft.sourceText||draft.sections?.[0]?.indicators?.map(x=>x.text).join("\\n")||"";} ));
    document.querySelectorAll("[data-delete-draft]").forEach(b=>b.addEventListener("click",()=>{const items=readStore(draftKey);items.splice(Number(b.dataset.deleteDraft),1);localStorage.setItem(draftKey,JSON.stringify(items));open();}));
  }
  function buildPreview(){
    const title=$("csTitle")?.value.trim()||"Untitled Checklist",source=$("csSource")?.value||"",items=parseLines(source);
    if(!items.length)return toast("No checklist indicators detected. Add one item per line.","err");
    draft={id:"draft-"+Date.now(),title,subject:$("csSubject")?.value.trim()||"",className:$("csClass")?.value.trim()||"",sourceFile:sourceName,sourceText:source,sections:[{id:"section-1",title:"Checklist Items",indicators:items.map((text,i)=>({id:"indicator-"+(i+1),text}))}]};
    $("csPreview").innerHTML='<div class="cs-panel"><h3>Interactive checklist preview</h3><p class="muted">'+esc(draft.title)+' · '+items.length+' indicators</p><div id="csRunner"></div><div class="cs-actions" style="margin-top:12px"><button type="button" class="btn primary" id="csSaveDraft">Save checklist draft</button><button type="button" class="btn" id="csSaveRecord">Save learner record</button><button type="button" class="btn" id="csCsv">Export record CSV</button><button type="button" class="btn" id="csPrint">Print</button></div><div id="csRecords"></div></div>';
    renderRunner();$("csSaveDraft")?.addEventListener("click",saveDraft);$("csSaveRecord")?.addEventListener("click",saveRecord);$("csCsv")?.addEventListener("click",exportCsv);$("csPrint")?.addEventListener("click",()=>window.print());renderSavedRecords();
  }
  function renderRunner(){
    const root=$("csRunner");if(!root)return;
    root.innerHTML='<div class="cs-grid"><div><label>Learner name<input id="csLearnerName" placeholder="Learner name"></label></div><div><label>Learner ID<input id="csLearnerId" placeholder="Learner ID"></label></div></div><div class="cs-progress"><span id="csProgressFill" style="width:0%"></span></div><p id="csProgressText" class="cs-muted"></p><div id="csIndicators">'+draft.sections[0].indicators.map(i=>'<div class="cs-item"><input type="checkbox" id="'+esc(i.id)+'"><label for="'+esc(i.id)+'">'+esc(i.text)+'</label></div>').join("")+'</div>';
    root.querySelectorAll("#csIndicators input").forEach(input=>input.addEventListener("change",()=>{assessmentAnswers[input.id]=input.checked?"yes":"no";updateProgress();}));
    root.querySelectorAll("#csIndicators .cs-item").forEach((item,i)=>{const id=draft.sections[0].indicators[i].id;const group=document.createElement("div");group.className="cs-answer-group";group.style.cssText="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px";["SC","GS","NA"].forEach(answer=>{const button=document.createElement("button");button.type="button";button.className="btn";button.textContent=answer==="NA"?"N/A":answer;button.dataset.answer=answer;button.dataset.id=id;button.onclick=()=>{assessmentAnswers[id]=answer;group.querySelectorAll("button").forEach(b=>b.classList.toggle("active",b===button));updateProgress();};group.appendChild(button);});item.appendChild(group);});
    updateProgress();
  }
  function updateProgress(){const items=draft.sections[0].indicators,checked=items.filter(i=>assessmentAnswers[i.id]==="SC"||assessmentAnswers[i.id]==="yes"||(assessmentAnswers[i.id]===undefined&&$(i.id)?.checked)).length,na=items.filter(i=>assessmentAnswers[i.id]==="NA").length,percent=items.length?Math.round((checked+na)/items.length*100):0;if($("csProgressFill"))$("csProgressFill").style.width=percent+"%";if($("csProgressText"))$("csProgressText").textContent=checked+" SC · "+items.length+" total · "+na+" N/A · "+percent+"% scored complete (GS remaining).";}
  function saveDraft(){const arr=readStore(draftKey);arr.push({...draft,savedAt:new Date().toISOString()});localStorage.setItem(draftKey,JSON.stringify(arr));toast("Draft saved locally on this browser (not synced to LMS).","success");}
  function saveRecord(){
    const learner=$("csLearnerName")?.value.trim(),learnerId=$("csLearnerId")?.value.trim();if(!learner)return toast("Enter learner name before saving.","err");
    const indicators=draft.sections[0].indicators,answers={};indicators.forEach(i=>answers[i.id]=assessmentAnswers[i.id]||($(i.id)?.checked?"SC":"GS"));
    const checked=indicators.filter(i=>answers[i.id]==="SC"||answers[i.id]==="yes"||answers[i.id]===true).length,na=indicators.filter(i=>answers[i.id]==="NA").length,record={id:"record-"+Date.now(),checklistId:draft.id,title:draft.title,subject:draft.subject,className:draft.className,learner,learnerId,answers,checked,total:indicators.length,na,gs:indicators.filter(i=>answers[i.id]==="GS").length,percent:indicators.length?Math.round((checked+na)/indicators.length*100):0,createdAt:new Date().toISOString()};
    const arr=readStore(recordKey);arr.push(record);localStorage.setItem(recordKey,JSON.stringify(arr));renderSavedRecords();toast("Learner record saved on this browser.","success");
  }
  function renderSavedRecords(){
    const root=$("csRecords");if(!root)return;const records=readStore(recordKey).filter(r=>r.checklistId===draft.id||r.title===draft.title);
    root.innerHTML='<h3>Saved learner records</h3>'+ (records.length?'<div class="cs-table-wrap"><table class="cs-table"><thead><tr><th>Learner</th><th>ID</th><th>Completed</th><th>Percent</th><th>Date</th></tr></thead><tbody>'+records.map(r=>'<tr><td>'+esc(r.learner)+'</td><td>'+esc(r.learnerId)+'</td><td>'+r.checked+'/'+r.total+'</td><td>'+r.percent+'%</td><td>'+esc(new Date(r.createdAt).toLocaleString())+'</td></tr>').join("")+'</tbody></table></div>':'<p class="cs-muted">No learner records saved yet.</p>');
  }
  function exportCsv(){const rows=[["Checklist","Subject","Class","Learner","Learner ID","Completed","Total","Percent","Date"],...readStore(recordKey).filter(r=>r.checklistId===draft.id||r.title===draft.title).map(r=>[r.title,r.subject,r.className,r.learner,r.learnerId,r.checked,r.total,r.percent,r.createdAt])];const csv=core().toCsv(rows),blob=new Blob([csv],{type:"text/csv;charset=utf-8"}),url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download="checklist-records.csv";a.click();URL.revokeObjectURL(url);}
  window.openChecklistStudio=open;
  function addButton(){if(!$("roleBadge")||$("checklistStudioButton"))return;const b=document.createElement("button");b.id="checklistStudioButton";b.className="btn";b.type="button";b.textContent="☑️ Checklist Studio";b.addEventListener("click",open);$("roleBadge").parentNode.insertBefore(b,$("roleBadge"));}
  const boot=window.bootUI;if(typeof boot==="function")window.bootUI=function(...a){const r=boot.apply(this,a);addButton();return r;};
  document.addEventListener("DOMContentLoaded",addButton,{once:true});
  const apply=window.applyPermissionsToUI;if(typeof apply==="function")window.applyPermissionsToUI=function(...a){const r=apply.apply(this,a);addButton();return r;};
})();