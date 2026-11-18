/* Mboineki LMS — Master Super Admin global record control.
   Uses a server-verified Edge Function; service-role credentials never reach the browser. */
(() => {
  "use strict";
  const app=()=>window.MboinekiLMS;
  const sb=()=>app()?.sb;
  const state=()=>app()?.state||{};
  const master=()=>state().profile?.platform_role==="MASTER_SUPER_ADMIN";
  const $=id=>document.getElementById(id);
  const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const notify=(m,t)=>window.toast?window.toast(m,t||"success"):window.alert(m);
  let activeTable="", rows=[], catalog=[];
  const protectedFields=new Set(["id","created_at","created_by","actor_id","updated_by"]);

  async function invoke(body){
    const {data,error}=await sb().functions.invoke("master-data-admin",{body});
    if(error)throw error;
    if(data?.error)throw new Error(data.error);
    return data||{};
  }
  function setArea(html){
    const target=$("lessonArea");if(target)target.innerHTML=html;
    else throw new Error("The LMS workspace is unavailable.");
  }
  const labelFor=table=>catalog.find(x=>x.key===table)?.label||table;
  function render(){
    const options=catalog.map(t=>'<option value="'+esc(t.key)+'" '+(activeTable===t.key?"selected":"")+'>'+esc(t.label)+'</option>').join("");
    const search='<div class="pm-dashboard-tools"><div class="pm-dashboard-grid"><div><label for="masterDataTable">Global data area</label><select id="masterDataTable"><option value="">Choose a data area…</option>'+options+'</select></div><div><label for="masterDataSearch">Find a record</label><input id="masterDataSearch" type="search" placeholder="Search visible record fields…"></div></div><p class="small muted">Platform-wide records across all schools. Up to 200 records are loaded per data area. Editing is performed through a server-verified Master Super Admin function.</p></div>';
    const list=rows.map(row=>{
      const title=row.title||row.name||row.label||row.code||row.id;
      const subtitle=Object.entries(row).filter(([k,v])=>!["id","title","name","label","code","content","description"].includes(k)&&v!==null&&typeof v!=="object").slice(0,3).map(([k,v])=>k+": "+String(v)).join(" · ");
      return '<article class="pm-card master-data-row" data-search="'+esc(JSON.stringify(row).toLowerCase())+'"><h4>'+esc(title)+'</h4><p>'+esc(subtitle||("Record ID: "+row.id))+'</p><small class="muted">'+esc(row.id)+'</small><div class="pm-dashboard-actions"><button class="btn primary" type="button" data-edit="'+esc(row.id)+'">Edit record</button><button class="btn danger" type="button" data-delete="'+esc(row.id)+'">Permanently delete</button></div></article>';
    }).join("");
    setArea('<div class="pm-wrap"><header class="pm-hero"><h2>🛡️ Global data control</h2><p>Master Super Admin control across the entire platform. Edit or permanently delete curriculum, subjects, course structures, lessons, learning resources, academic terms, assessments, weekly content and other registered academic records, irrespective of school ownership.</p><div class="pm-meta"><span class="pm-chip">Global scope · all schools</span><span class="pm-chip">Permanent database operations</span><span class="pm-chip">Server-side role verification</span></div></header>'+search+'<section class="pm-section"><div class="pm-section-head"><h3>'+esc(activeTable?labelFor(activeTable):"Choose a data area")+'</h3><p>'+rows.length+' record(s) loaded'+(rows.length===200?' · result limit reached; narrow your search in the selected data area.':'')+'</p></div><div class="pm-grid">'+(list||'<p class="muted">Select a data area to load its records.</p>')+'</div></section><div class="pm-footer"><button class="btn" type="button" onclick="window.openPlatformManagementConsole()">← Back to Platform Management</button></div></div>');
    $("masterDataTable")?.addEventListener("change",e=>load(e.target.value));
    $("masterDataSearch")?.addEventListener("input",e=>filter(e.target.value));
    document.querySelectorAll("[data-edit]").forEach(b=>b.addEventListener("click",()=>edit(b.dataset.edit)));
    document.querySelectorAll("[data-delete]").forEach(b=>b.addEventListener("click",()=>remove(b.dataset.delete)));
  }
  function filter(term){
    const q=String(term||"").toLowerCase();
    document.querySelectorAll(".master-data-row").forEach(el=>el.classList.toggle("hidden",!el.dataset.search.includes(q)));
  }
  async function load(table=activeTable){
    if(!master())return notify("Only the Master Super Admin can control global data.","err");
    if(!table){activeTable="";rows=[];render();return;}
    activeTable=table;
    try{const result=await invoke({action:"list",table});rows=result.rows||[];render();}
    catch(error){notify("Could not load "+labelFor(table)+": "+(error.message||error),"err");}
  }
  async function edit(id){
    const row=rows.find(x=>String(x.id)===String(id));if(!row)return notify("Record not found. Refresh the list.","err");
    const editable=Object.fromEntries(Object.entries(row).filter(([key])=>!protectedFields.has(key)));
    const html='<h2>Edit '+esc(labelFor(activeTable))+'</h2><p class="muted">Record ID: '+esc(id)+'</p><p class="notice">Edit the JSON fields below. Keep field names and data types valid. Leave fields unchanged unless you intend to modify them.</p><textarea id="masterDataJson" rows="18" spellcheck="false">'+esc(JSON.stringify(editable,null,2))+'</textarea><div class="toolbar"><button class="btn primary" id="masterDataSave">Save changes</button><button class="btn" id="masterDataCancel">Cancel</button></div>';
    window.openModalContent?.(html);
    $("masterDataCancel")?.addEventListener("click",()=>window.closeModal?.());
    $("masterDataSave")?.addEventListener("click",async()=>{
      try{
        const patch=JSON.parse($("masterDataJson")?.value||"{}");
        if(!patch||typeof patch!=="object"||Array.isArray(patch))throw new Error("Enter a JSON object.");
        for(const key of Object.keys(patch))if(protectedFields.has(key))delete patch[key];
        await invoke({action:"update",table:activeTable,id,patch});
        notify("Record updated successfully.");
        window.closeModal?.();await load(activeTable);
        if(["education_levels","classes","subjects","lessons"].includes(activeTable))await window.refreshData?.();
      }catch(error){notify("Could not save changes: "+(error.message||error),"err");}
    });
  }
  async function remove(id){
    const row=rows.find(x=>String(x.id)===String(id));if(!row)return notify("Record not found. Refresh the list.","err");
    const title=row.title||row.name||row.label||row.code||id;
    if(!window.confirm('PERMANENT DELETION\n\nDelete "'+title+'" from '+labelFor(activeTable)+'?\n\nThis cannot be undone. Related records may also be affected if the database has cascading delete rules.'))return;
    const phrase=window.prompt('Type DELETE to permanently remove "'+title+'".');
    if(phrase!=="DELETE")return notify("Deletion cancelled. The confirmation phrase did not match.","err");
    try{
      await invoke({action:"delete",table:activeTable,id});
      notify("Record permanently deleted.");
      await load(activeTable);
      if(["education_levels","classes","subjects","lessons"].includes(activeTable))await window.refreshData?.();
    }catch(error){notify("Permanent deletion failed: "+(error.message||error),"err");}
  }

  async function fetchRecord(table,id){
    const result=await invoke({action:"get",table,id});
    if(!result.row)throw new Error("The selected record could not be found.");
    return result.row;
  }
  async function refreshCourseContext(context){
    if(!context)return;
    await window.refreshData?.();
    if(context.level&&context.cls&&context.subject)window.filterBySubject?.(context.level,context.cls,context.subject);
    else if(context.level&&context.cls)window.filterByClass?.(context.level,context.cls);
  }
  async function editRecord(table,id,context){
    if(!master())return notify("Only the Master Super Admin can edit global records.","err");
    try{
      const row=await fetchRecord(table,id);
      const editable=Object.fromEntries(Object.entries(row).filter(([key])=>!protectedFields.has(key)));
      const html='<h2>Edit '+esc(labelFor(table))+'</h2><p class="muted">Global record · '+esc(id)+'</p><p class="notice">Changes apply to the shared LMS record. Preserve valid field names, data types and relationships.</p><textarea id="masterInlineJson" rows="18" spellcheck="false">'+esc(JSON.stringify(editable,null,2))+'</textarea><div class="toolbar"><button class="btn primary" id="masterInlineSave">Save changes</button><button class="btn" id="masterInlineCancel">Cancel</button></div>';
      window.openModalContent?.(html);
      $("masterInlineCancel")?.addEventListener("click",()=>window.closeModal?.());
      $("masterInlineSave")?.addEventListener("click",async()=>{
        const button=$("masterInlineSave");
        try{
          const patch=JSON.parse($("masterInlineJson")?.value||"{}");
          if(!patch||typeof patch!=="object"||Array.isArray(patch))throw new Error("Enter a valid JSON object.");
          for(const key of Object.keys(patch))if(protectedFields.has(key))delete patch[key];
          button.disabled=true;button.textContent="Saving…";
          await invoke({action:"update",table,id,patch});
          notify("Global record updated successfully.");
          window.closeModal?.();
          await refreshCourseContext(context);
        }catch(error){notify("Could not update record: "+(error.message||error),"err");}
        finally{if(button){button.disabled=false;button.textContent="Save changes";}}
      });
    }catch(error){notify("Could not open record for editing: "+(error.message||error),"err");}
  }
  async function deleteRecord(table,id,context){
    if(!master())return notify("Only the Master Super Admin can permanently delete global records.","err");
    try{
      const row=await fetchRecord(table,id);
      const title=row.title||row.name||row.label||row.code||id;
      if(!window.confirm("PERMANENT DELETION\n\nDelete '"+title+"' from "+labelFor(table)+"? This action cannot be undone."))return;
      if(window.prompt("Type DELETE to permanently remove '"+title+"'.")!=="DELETE")return notify("Deletion cancelled. Confirmation did not match.","err");
      await invoke({action:"delete",table,id});
      notify("Global record permanently deleted.");
      await refreshCourseContext(context);
    }catch(error){notify("Permanent deletion failed: "+(error.message||error),"err");}
  }
  async function findSubjectId(level,cls,subject){
    const {data:levelRow,error:levelError}=await sb().from("education_levels").select("id").eq("name",level).maybeSingle();
    if(levelError)throw levelError;
    if(!levelRow?.id)throw new Error("The selected education or programme level could not be found.");
    const {data:classRow,error:classError}=await sb().from("classes").select("id").eq("level_id",levelRow.id).eq("name",cls).maybeSingle();
    if(classError)throw classError;
    if(!classRow?.id)throw new Error("The selected class or department could not be found.");
    const {data:subjectRow,error:subjectError}=await sb().from("subjects").select("id").eq("class_id",classRow.id).eq("name",subject).maybeSingle();
    if(subjectError)throw subjectError;
    if(!subjectRow?.id)throw new Error("The selected subject/course could not be found.");
    return subjectRow.id;
  }
  window.masterEditSubjectFromCourse=async(level,cls,subject)=>{
    if(!master())return notify("Only the Master Super Admin can edit global courses and subjects.","err");
    try{const id=await findSubjectId(level,cls,subject);await editRecord("subjects",id,{level,cls});}
    catch(error){notify("Could not open subject/course: "+(error.message||error),"err");}
  };
  window.masterDeleteSubjectFromCourse=async(level,cls,subject)=>{
    if(!master())return notify("Only the Master Super Admin can delete global courses and subjects.","err");
    try{const id=await findSubjectId(level,cls,subject);await deleteRecord("subjects",id,{level,cls});}
    catch(error){notify("Could not delete subject/course: "+(error.message||error),"err");}
  };
  window.masterEditGlobalRecord=(table,id,level,cls,subject)=>editRecord(table,id,{level,cls,subject});
  window.masterDeleteGlobalRecord=(table,id,level,cls,subject)=>deleteRecord(table,id,{level,cls,subject});

  window.openMasterGlobalDataControl=async()=>{
    if(!master())return notify("Only the Master Super Admin can access global data control.","err");
    try{const result=await invoke({action:"catalog"});catalog=result.tables||[];activeTable="";rows=[];render();}
    catch(error){notify("Global data control is unavailable: "+(error.message||error),"err");}
  };
})();
