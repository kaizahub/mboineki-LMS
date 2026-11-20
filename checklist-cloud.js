/* Smart Checklist Studio cloud sync v1 — Supabase persistence for flat checklist definitions/records. */
(() => {
  "use strict";
  if (window.mboinekiChecklistCloudLoaded) return;
  window.mboinekiChecklistCloudLoaded = true;
  const $ = id => document.getElementById(id);
  const lms = () => window.MboinekiLMS;
  const toast = (msg,type) => window.toast ? window.toast(msg,type||"success") : alert(msg);
  let cloudDefinitionId = null;
  let latestCloudRecords = [];
  const esc = s => window.MboinekiChecklistCore?.esc(String(s??"")) ?? String(s??"");
  function sourceToItems(text){ return String(text||"").split(/\r?\n/).map(line=>line.replace(/^\s*(?:[•●▪◦*\-]|\d+[.)])\s*/,"").trim()).filter(x=>x.length>3); }
  function answerForIndicator(item){
    const active=document.querySelector('[data-id="'+CSS.escape(item.id)+'"].active[data-answer]');
    if(active)return active.dataset.answer;
    return $(item.id)?.checked?"SC":"GS";
  }
  function exportCloudRecords(){
    if(!latestCloudRecords.length)return toast("Load cloud learner records before exporting.","err");
    const rows=[["Learner","Identifier","Class","Subject","SC","Total","N/A","Completion %","Recorded"],...latestCloudRecords.map(r=>[r.learner_name,r.learner_identifier,r.class_name,r.subject,r.completed_count,r.total_count,Object.values(r.answers||{}).filter(v=>v==="NA"||v==="N/A").length,r.completion_percent,r.recorded_at])];
    const csv=window.MboinekiChecklistCore?.toCsv(rows)||"",blob=new Blob([csv],{type:"text/csv;charset=utf-8"}),url=URL.createObjectURL(blob),a=document.createElement("a");
    a.href=url;a.download="checklist-cloud-records.csv";a.click();URL.revokeObjectURL(url);toast("Cloud records CSV exported.","success");
  }
  function buildDefinition(){
    const title=$("csTitle")?.value.trim()||"Untitled Checklist";
    const items=sourceToItems($("csSource")?.value||"");
    return {title,subject:$("csSubject")?.value.trim()||"",class_name:$("csClass")?.value.trim()||"",source_filename:"",definition:{title,subject:$("csSubject")?.value.trim()||"",className:$("csClass")?.value.trim()||"",sections:[{id:"section-1",title:"Checklist Items",indicators:items.map((text,i)=>({id:"indicator-"+(i+1),text}))}]}};
  }
  async function saveDefinition(){
    const client=lms()?.sb, profile=lms()?.state?.profile;
    if(!client||!profile?.id) throw new Error("Please sign in first.");
    const data=buildDefinition(); if(!data.definition.sections[0].indicators.length) throw new Error("Add checklist indicators first.");
    const payload={owner_id:profile.id,school_id:profile.school_id||null,title:data.title,subject:data.subject,class_name:data.class_name,source_filename:data.source_filename,definition:data.definition};
    let query;
    if(cloudDefinitionId) query=await client.from("checklist_definitions").update(payload).eq("id",cloudDefinitionId).select("id").single();
    else query=await client.from("checklist_definitions").insert(payload).select("id").single();
    if(query.error) throw query.error;
    cloudDefinitionId=query.data.id;
    return {id:cloudDefinitionId,data};
  }
  async function cloudPanel(){
    if(!$("csPreview")) return;
    if($("csCloudPanel")) return;
    const panel=document.createElement("div"); panel.id="csCloudPanel"; panel.className="cs-panel";
    panel.innerHTML='<h3>☁️ Cloud storage</h3><p class="cs-muted">Save checklist definitions and learner records to Supabase. Your school administrator can view shared school records; other schools remain isolated.</p><div class="cs-actions"><button type="button" class="btn success" id="csCloudSaveDefinition">Save / Update checklist online</button><button type="button" class="btn" id="csCloudLoad">Load my cloud checklists</button><button type="button" class="btn" id="csCloudRecords">View cloud learner records</button><button type="button" class="btn" id="csCloudExport">Export CSV</button></div><div id="csCloudStatus" class="cs-muted" aria-live="polite"></div><div id="csCloudList"></div>';
    $("csPreview").prepend(panel);
    $("csCloudSaveDefinition").onclick=async()=>{try{const result=await saveDefinition();$("csCloudStatus").textContent="Saved checklist in cloud (ID: "+result.id+").";toast("Checklist saved to Supabase.","success");}catch(e){$("csCloudStatus").textContent=e.message||"Cloud save failed.";toast(e.message||"Cloud save failed.","err");}};
    $("csCloudLoad").onclick=loadDefinitions;
    $("csCloudRecords").onclick=loadRecords;
    $("csCloudExport").onclick=exportCloudRecords;
  }
  async function loadDefinitions(){
    const client=lms()?.sb,profile=lms()?.state?.profile;if(!client||!profile?.id)return toast("Sign in to load cloud checklists.","err");
    const {data,error}=await client.from("checklist_definitions").select("id,title,subject,class_name,source_filename,definition,updated_at").order("updated_at",{ascending:false});
    if(error)return toast(error.message,"err");
    const root=$("csCloudList");if(!root)return;
    root.innerHTML=data?.length?'<h4>Your cloud checklists</h4>'+data.map((row,i)=>'<div class="item"><div><strong>'+esc(row.title)+'</strong><small class="cs-muted">'+esc(row.subject)+' · '+esc(row.class_name)+' · '+new Date(row.updated_at).toLocaleDateString()+'</small></div><button class="btn" data-cloud-open="'+i+'">Open</button></div>').join(""):'<p class="cs-muted">No cloud checklists found.</p>';
    root.querySelectorAll("[data-cloud-open]").forEach(btn=>btn.onclick=()=>{const row=data[Number(btn.dataset.cloudOpen)];cloudDefinitionId=row.id;$("csTitle").value=row.title||"";$("csSubject").value=row.subject||"";$("csClass").value=row.class_name||"";const indicators=row.definition?.sections?.flatMap(s=>s.indicators||[])||[];$("csSource").value=indicators.map(i=>i.text).join("\n");$("csGenerate").click();toast("Loaded cloud checklist. Review and build the preview.","success");});
  }
  async function loadRecords(){
    const client=lms()?.sb;if(!client)return toast("Supabase connection unavailable.","err");
    const {data,error}=await client.from("checklist_learner_records").select("learner_name,learner_identifier,subject,class_name,completed_count,total_count,completion_percent,recorded_at,answers").order("recorded_at",{ascending:false}).limit(100);
    if(error)return toast(error.message,"err");
    const root=$("csCloudList");if(!root)return;
    latestCloudRecords=data||[];
    root.innerHTML='<h4>Cloud learner records (latest 100)</h4>'+(data?.length?'<div class="cs-table-wrap"><table class="cs-table"><thead><tr><th>Learner</th><th>ID</th><th>Class</th><th>Subject</th><th>Score</th><th>Date</th></tr></thead><tbody>'+data.map(r=>'<tr><td>'+esc(r.learner_name)+'</td><td>'+esc(r.learner_identifier)+'</td><td>'+esc(r.class_name)+'</td><td>'+esc(r.subject)+'</td><td>'+r.completed_count+'/'+r.total_count+' ('+r.completion_percent+'%)</td><td>'+esc(new Date(r.recorded_at).toLocaleString())+'</td></tr>').join("")+'</tbody></table></div>':'<p class="cs-muted">No cloud learner records yet.</p>');
  }
  async function saveCloudRecord(){
    const client=lms()?.sb,profile=lms()?.state?.profile;if(!client||!profile?.id)return toast("Sign in to save records online.","err");
    const learner=$("csLearnerName")?.value.trim();if(!learner)return toast("Enter learner name first.","err");
    try{
      const saved=await saveDefinition();
      const items=saved.data.definition.sections[0].indicators;
      const answers={};items.forEach(i=>answers[i.id]=answerForIndicator(i));
      const completed=items.filter(i=>answers[i.id]==="SC"||answers[i.id]==="yes"||answers[i.id]===true).length,na=items.filter(i=>answers[i.id]==="NA"||answers[i.id]==="N/A").length,total=items.length;
      const payload={owner_id:profile.id,school_id:profile.school_id||null,definition_id:saved.id,definition_snapshot:saved.data.definition,learner_name:learner,learner_identifier:$("csLearnerId")?.value.trim()||"",class_name:saved.data.class_name,subject:saved.data.subject,answers,completed_count:completed,total_count:total,completion_percent:total?Math.round((completed+na)/total*100):0};
      const {error}=await client.from("checklist_learner_records").insert(payload);if(error)throw error;
      toast("Learner record saved to cloud.","success");if($("csCloudStatus"))$("csCloudStatus").textContent="Cloud record saved: "+completed+"/"+total+" indicators SC · "+na+" N/A · "+payload.completion_percent+"% complete.";
    }catch(e){toast(e.message||"Cloud record save failed.","err");}
  }
  function attach(){
    const original=window.openChecklistStudio;if(typeof original!=="function"||window.openChecklistStudio.__cloudWrapped)return;
    function wrapped(...args){const result=original.apply(this,args);cloudDefinitionId=null;setTimeout(()=>{const buildButton=$("csGenerate");if(buildButton&&!buildButton.dataset.cloudAttached){buildButton.dataset.cloudAttached="1";buildButton.addEventListener("click",()=>setTimeout(cloudPanel,0));}cloudPanel();const recordButton=$("csSaveRecord");if(recordButton&&!recordButton.dataset.cloudAttached){recordButton.dataset.cloudAttached="1";recordButton.addEventListener("click",saveCloudRecord);}},0);return result;}
    wrapped.__cloudWrapped=true;window.openChecklistStudio=wrapped;
  }
  attach();const boot=window.bootUI;if(typeof boot==="function")window.bootUI=function(...args){const r=boot.apply(this,args);attach();return r;};
  document.addEventListener("DOMContentLoaded",attach);
})();
