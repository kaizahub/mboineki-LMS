/* Mboineki LMS Smart Checklist Studio — first working slice.
   Upload PDF, extract text, convert lines into editable indicators, preview and run.
   AI extraction, central persistence and advanced assessment features will follow. */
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
  function styles(){
    if($("checklistStudioStyles"))return;
    const s=document.createElement("style");s.id="checklistStudioStyles";
    s.textContent=`
      .cs-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:12px}
      .cs-panel{border:1px solid var(--line);background:var(--surface2);border-radius:12px;padding:14px;margin:12px 0}
      .cs-progress{height:8px;background:var(--surface3);border-radius:20px;overflow:hidden}.cs-progress span{display:block;height:100%;background:var(--success);transition:width .2s}
      .cs-item{display:flex;gap:10px;align-items:flex-start;padding:10px;border-bottom:1px solid var(--line)}
      .cs-item input[type=checkbox]{width:18px;height:18px;margin-top:2px}.cs-item label{flex:1;margin:0;color:var(--text)}
      .cs-item small{color:var(--muted)}.cs-muted{color:var(--muted);font-size:12px;line-height:1.6}
      .cs-textarea{width:100%;min-height:180px;white-space:pre-wrap}.cs-actions{display:flex;gap:8px;flex-wrap:wrap}
      @media(max-width:640px){.cs-panel{padding:10px}.cs-actions button{flex:1}}
    `;document.head.appendChild(s);
  }
  function parseLines(text){
    return String(text||"").split(/\r?\n/).map(x=>x.replace(/^\s*(?:[•●▪◦*\-]|\d+[.)])\s*/,"").trim()).filter(x=>x.length>3);
  }
  async function pdfText(file){
    if(!window.pdfjsLib){
      await new Promise((resolve,reject)=>{
        const s=document.createElement("script");s.src="https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js";s.type="text/javascript";
        s.onload=resolve;s.onerror=()=>reject(new Error("PDF text reader could not be loaded."));
        document.head.appendChild(s);
      });
    }
    const lib=window.pdfjsLib;
    if(!lib)throw new Error("PDF reading library is unavailable. Try a text-based PDF or paste its content.");
    const data=await file.arrayBuffer(),pdf=await lib.getDocument({data}).promise;
    let text="";
    for(let i=1;i<=pdf.numPages;i++){const page=await pdf.getPage(i),content=await page.getTextContent();text+=content.items.map(x=>x.str).join(" ")+"\n";}
    return text;
  }
  function open(){
    if(!api()?.sb||!api()?.state?.profile?.id){toast("Sign in to access Checklist Studio.","err");return;}
    const profile=api().state.profile||{},master=profile.platform_role==="MASTER_SUPER_ADMIN";
    const allowed=master||(window.hasPermission&&window.hasPermission("manage_assessments"));
    if(!allowed){toast("You need assessment management permission to open Checklist Studio.","err");return;}
    styles();
    window.openModalContent(`
      <h2>☑️ Smart Checklist Studio</h2>
      <p class="muted">Upload a checklist PDF, extract its text, and review the indicators before creating an interactive checklist.</p>
      <div class="cs-panel">
        <label>Checklist PDF<input id="csPdf" type="file" accept="application/pdf,.pdf"></label>
        <div class="cs-actions"><button class="btn primary" type="button" id="csExtract">Extract PDF text</button></div>
        <p id="csStatus" class="cs-muted" aria-live="polite">Text-based PDF extraction is supported in this first version. Scanned PDFs will need OCR in a later upgrade.</p>
      </div>
      <div class="cs-grid">
        <div><label>Checklist title<input id="csTitle" value="${esc(draft.title)}"></label></div>
        <div><label>Subject / Area<input id="csSubject" value="${esc(draft.subject)}"></label></div>
        <div><label>Class / Level<input id="csClass" value="${esc(draft.className)}"></label></div>
      </div>
      <div class="cs-panel"><label>Extracted / pasted checklist content<textarea id="csSource" class="cs-textarea" placeholder="Paste extracted PDF text here or use the Extract PDF text button."></textarea></label><p class="cs-muted">One checklist indicator per line. You can edit the extracted text before generating.</p><button class="btn" id="csGenerate" type="button">Build interactive checklist</button></div>
      <div id="csPreview"></div>
    `);
    $("csExtract")?.addEventListener("click",async()=>{
      const file=$("csPdf")?.files?.[0];if(!file)return toast("Choose a PDF file first.","err");
      if(file.size>25*1024*1024)return toast("PDF is too large. Maximum 25 MB.","err");
      $("csStatus").textContent="Reading PDF…";
      try{sourceName=file.name;const text=await pdfText(file);$("csSource").value=text;$("csStatus").textContent=`Extracted text from ${file.name}. Review and edit before building.`;toast("PDF text extracted. Review it before building.","success");}
      catch(e){$("csStatus").textContent=e.message||"Could not extract PDF text.";toast(e.message||"PDF extraction failed.","err");}
    });
    $("csGenerate")?.addEventListener("click",buildPreview);
  }
  function buildPreview(){
    const title=$("csTitle")?.value.trim()||"Untitled Checklist";
    const source=$("csSource")?.value||"",items=parseLines(source);
    if(!items.length)return toast("No checklist items found. Add one indicator per line.","err");
    draft={title,subject:$("csSubject")?.value.trim()||"",className:$("csClass")?.value.trim()||"",sourceFile:sourceName,sections:[{id:"section-1",title:"Checklist Items",indicators:items.map((text,i)=>({id:"item-"+(i+1),text}))}]};
    const preview=$("csPreview");if(!preview)return;
    preview.innerHTML=`<div class="cs-panel"><h3>Checklist preview</h3><p class="muted">${esc(draft.title)} · ${items.length} items</p><div id="csRunner"></div><div class="cs-actions" style="margin-top:12px"><button type="button" class="btn primary" id="csSaveDraft">Save draft locally</button><button type="button" class="btn" id="csPrint">Print preview</button></div></div>`;
    renderRunner();
    $("csSaveDraft")?.addEventListener("click",saveDraft);
    $("csPrint")?.addEventListener("click",()=>window.print());
  }
  function renderRunner(){
    const root=$("csRunner");if(!root)return;
    root.innerHTML=`<div class="cs-grid"><div><label>Learner name<input id="csLearnerName" placeholder="Learner name"></label></div><div><label>Learner ID<input id="csLearnerId" placeholder="Learner ID"></label></div></div><div class="cs-progress"><span id="csProgressFill" style="width:0%"></span></div><p id="csProgressText" class="cs-muted">0 of ${draft.sections[0].indicators.length} completed</p><div id="csIndicators">${draft.sections[0].indicators.map(i=>`<div class="cs-item"><input type="checkbox" id="${esc(i.id)}" aria-label="Complete: ${esc(i.text)}"><label for="${esc(i.id)}">${esc(i.text)}</label></div>`).join("")}</div>`;
    root.querySelectorAll("#csIndicators input").forEach(input=>input.addEventListener("change",updateProgress));
    updateProgress();
  }
  function updateProgress(){
    const indicators=draft.sections[0].indicators,done=indicators.filter(i=>$(i.id)?.checked).length,percent=indicators.length?Math.round(done/indicators.length*100):0;
    if($("csProgressFill"))$("csProgressFill").style.width=percent+"%";
    if($("csProgressText"))$("csProgressText").textContent=`${done} of ${indicators.length} completed · ${percent}%`;
  }
  function saveDraft(){
    try{
      const records=JSON.parse(localStorage.getItem("mboineki_checklist_drafts")||"[]");
      records.push({...draft,savedAt:new Date().toISOString()});
      localStorage.setItem("mboineki_checklist_drafts",JSON.stringify(records));
      toast("Checklist draft saved on this browser. It is not yet shared or stored in the LMS database.","success");
    }catch(e){toast("Could not save draft in this browser.","err");}
  }
  window.openChecklistStudio=open;
  function addButton(){
    if(!$("roleBadge")||$("checklistStudioButton"))return;
    const b=document.createElement("button");b.id="checklistStudioButton";b.className="btn";b.type="button";b.textContent="☑️ Checklist Studio";b.addEventListener("click",open);
    $("roleBadge").parentNode.insertBefore(b,$("roleBadge"));
  }
  const oldBoot=window.bootUI;
  if(typeof oldBoot==="function")window.bootUI=function(...args){const r=oldBoot.apply(this,args);addButton();return r;};
  document.addEventListener("DOMContentLoaded",addButton,{once:true});
  const oldPermissions=window.applyPermissionsToUI;
  if(typeof oldPermissions==="function")window.applyPermissionsToUI=function(...args){const r=oldPermissions.apply(this,args);addButton();return r;};
})();