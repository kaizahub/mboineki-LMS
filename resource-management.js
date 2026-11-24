/* Mboineki LMS — secure uploaded-resource administration.
   Master Super Admin sees every school and global resource. Delegated school
   administrators are restricted to their own school's non-global resources. */
(() => {
  "use strict";
  const app=()=>window.MboinekiLMS, sb=()=>app()?.sb, state=()=>app()?.state||{};
  const master=()=>state().profile?.platform_role==="MASTER_SUPER_ADMIN";
  const schoolAdmin=()=>state().profile?.platform_role==="SCHOOL_ADMIN"&&String(state().profile?.role||"").toUpperCase()==="ADMIN";
  const has=k=>master()||(typeof window.hasPermission==="function"&&window.hasPermission(k));
  const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const notify=(m,t)=>window.toast?window.toast(m,t||"success"):window.alert(m);
  const invoke=async(action,payload={})=>{
    const {data,error}=await sb().functions.invoke("tenant-admin",{body:{action,...payload}});
    if(error){
      let message=error.message||"Secure resource service error.";
      try{const body=await error.context?.clone?.().json?.();if(body?.error)message=body.error}catch{}
      throw new Error(message);
    }
    if(data?.error)throw new Error(data.error);
    return data||{};
  };
  const formatDate=value=>{
    if(!value)return "Date unavailable";
    const date=new Date(value);
    return Number.isNaN(date.getTime())?"Date unavailable":date.toLocaleString(undefined,{dateStyle:"medium",timeStyle:"short"});
  };
  const size=value=>{
    const n=Number(value)||0;
    return n<1048576?Math.max(1,Math.round(n/1024))+" KB":(n/1048576).toFixed(2)+" MB";
  };
  function show(html,options={}){
    const gcc=options.global&&document.getElementById("gccContent");
    if(gcc){gcc.innerHTML=html;return;}
    if(typeof window.openModalContent==="function")window.openModalContent(html);
    else{
      const box=document.getElementById("modalBox"),modal=document.getElementById("modal");
      if(!box||!modal)throw new Error("The LMS modal is unavailable.");
      box.innerHTML=html;modal.classList.add("open");
    }
  }
  function root(options={}){return (options.global&&document.getElementById("gccContent"))||document.getElementById("modalBox")||document.getElementById("modal");}
  function canView(){return master()||(schoolAdmin()&&["manage_school_content","view_uploaded_resources","edit_uploaded_resources","toggle_uploaded_resources","delete_uploaded_resources"].some(has));}
  function styles(){
    if(document.getElementById("uploadedResourceManagerStyles"))return;
    const style=document.createElement("style");style.id="uploadedResourceManagerStyles";
    style.textContent=".urm-wrap{display:grid;gap:12px;color:var(--text)}.urm-toolbar{display:grid;grid-template-columns:minmax(180px,2fr) repeat(2,minmax(140px,1fr));gap:8px}.urm-toolbar input,.urm-toolbar select{min-width:0;width:100%;padding:9px;border:1px solid var(--line);border-radius:8px;background:var(--surface2);color:var(--text)}.urm-card{border:1px solid var(--line);border-radius:11px;padding:12px;margin:8px 0;background:var(--surface)}.urm-meta{display:flex;gap:6px 14px;flex-wrap:wrap;color:var(--muted);font-size:11px}.urm-actions{display:flex;gap:7px;flex-wrap:wrap;margin-top:10px}.urm-actions .btn{font-size:12px}.urm-badge{display:inline-block;border:1px solid var(--line);border-radius:20px;padding:3px 8px;font-size:10px}.urm-disabled{opacity:.72}.urm-editor{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}.urm-editor .full{grid-column:1/-1}.urm-editor label{display:grid;gap:5px}.urm-editor input,.urm-editor select,.urm-editor textarea{width:100%;min-width:0;padding:9px;border:1px solid var(--line);border-radius:8px;background:var(--surface2);color:var(--text)}@media(max-width:620px){.urm-toolbar,.urm-editor{grid-template-columns:1fr}.urm-editor .full{grid-column:auto}}";
    document.head.appendChild(style);
  }
  function resourceCard(r){
    const editable=master()||has("edit_uploaded_resources")||has("manage_school_content");
    const toggle=master()||has("toggle_uploaded_resources")||has("manage_school_content");
    const deletable=master()||has("delete_uploaded_resources")||has("manage_school_content");
    const active=r.is_enabled!==false;
    const type=r.resource_type==="FILE"?"Uploaded file":"Online resource";
    const location=r.school_id?esc(r.school_name||"School"):"Global — all schools";
    const uploader=(r.uploader_name||(r.uploader_id?"Unavailable uploader · "+r.uploader_id:"Uploader not recorded"))+(r.uploader_email?" · "+r.uploader_email:"");
    const detail=r.resource_type==="FILE"
      ?[r.file_name,size(r.file_size),r.mime_type].filter(Boolean).join(" · ")
      :esc(r.url||"Online link");
    return '<article class="urm-card '+(active?"":"urm-disabled")+'"><div style="display:flex;justify-content:space-between;gap:10px;align-items:flex-start;flex-wrap:wrap"><div style="min-width:180px;flex:1"><strong>'+esc(r.title||"Untitled resource")+'</strong><div class="urm-meta" style="margin-top:5px"><span>'+type+'</span><span>'+esc(r.category||"GENERAL")+'</span><span>'+esc(r.status||"APPROVED")+'</span><span>'+(active?"Enabled":"Disabled")+'</span></div></div><span class="urm-badge">'+location+'</span></div><p class="small muted" style="overflow-wrap:anywhere;margin:8px 0">'+esc(r.description||"No description provided.")+'</p><div class="urm-meta"><span><strong>Uploaded by:</strong> '+esc(uploader)+'</span><span><strong>Date & time:</strong> '+esc(formatDate(r.uploaded_at))+'</span><span><strong>Learning space:</strong> '+esc(r.space_name||"Not assigned")+'</span><span><strong>Resource ID:</strong> '+esc(r.resource_id)+'</span></div><div class="urm-meta" style="margin-top:5px"><span>'+esc(detail)+'</span></div><div class="urm-actions">'+(r.resource_type==="FILE"?'<button class="btn" type="button" data-open="'+esc(r.resource_id)+'">Open / download</button>':'<a class="btn" href="'+esc(r.url)+'" target="_blank" rel="noopener noreferrer">Open link ↗</a>')+(editable?'<button class="btn primary" type="button" data-edit="'+esc(r.resource_id)+'">Edit details</button>':"")+(toggle?'<button class="btn '+(active?"warn":"success")+'" type="button" data-toggle="'+esc(r.resource_id)+'">'+(active?"Disable":"Enable")+'</button>':"")+(deletable?'<button class="btn danger" type="button" data-delete="'+esc(r.resource_id)+'">Permanently delete</button>':"")+'</div></article>';
  }
  async function openUploadedResourceManager(options={}){
    if(!canView())return notify("The Master Super Admin has not granted uploaded-resource management access.","err");
    styles();
    const global=master()&&options.global!==false;
    show('<div class="urm-wrap"><div style="display:flex;justify-content:space-between;gap:10px;align-items:flex-start;flex-wrap:wrap"><div><h2 style="margin:0">Uploaded Resource Management</h2><p class="muted small">Files and online resources · uploader identity · upload date and time · school ownership · availability and audit controls</p></div><button class="btn" id="urmRefresh" type="button">Refresh</button></div><div class="notice">Disabled resources are retained, not deleted. Existing resources are included after the resource-management migration is applied. Permanent deletion removes the Storage file and catalogue entry.</div><div class="urm-toolbar"><input id="urmSearch" type="search" placeholder="Search title, filename, uploader, school or subject"><select id="urmType"><option value="">All resource types</option><option value="FILE">Uploaded files</option><option value="LINK">Online links</option></select><select id="urmState"><option value="">All availability</option><option value="enabled">Enabled</option><option value="disabled">Disabled</option></select></div><div id="urmCount" class="small muted"></div><div id="urmRows"><p class="muted">Loading resources…</p></div></div>',options);
    const panel=root(options);
    if(!panel)return;
    try{
      const result=await invoke("list_uploaded_resources");
      const resources=result.resources||[];
      const search=panel.querySelector("#urmSearch"),type=panel.querySelector("#urmType"),availability=panel.querySelector("#urmState"),rows=panel.querySelector("#urmRows");
      const render=()=>{
        const term=String(search.value||"").trim().toLowerCase();
        const filtered=resources.filter(r=>{
          const text=[r.title,r.description,r.file_name,r.uploader_name,r.uploader_email,r.school_name,r.space_name,r.category,r.status,r.url].join(" ").toLowerCase();
          return (!term||text.includes(term))&&(!type.value||r.resource_type===type.value)&&(!availability.value||(availability.value==="enabled"?r.is_enabled!==false:r.is_enabled===false));
        });
        panel.querySelector("#urmCount").textContent="Showing "+filtered.length+" of "+resources.length+" resources"+(global?" across all schools and global workspaces": " in your school")+".";
        rows.innerHTML=filtered.map(resourceCard).join("")||'<div class="urm-card muted">No resources match these filters.</div>';
        rows.querySelectorAll("[data-open]").forEach(btn=>btn.onclick=()=>window.openLearningResource?.(btn.dataset.open));
        rows.querySelectorAll("[data-edit]").forEach(btn=>btn.onclick=()=>editResource(resources.find(r=>r.resource_id===btn.dataset.edit),options));
        rows.querySelectorAll("[data-toggle]").forEach(btn=>btn.onclick=()=>toggleResource(resources.find(r=>r.resource_id===btn.dataset.toggle),options));
        rows.querySelectorAll("[data-delete]").forEach(btn=>btn.onclick=()=>deleteResource(resources.find(r=>r.resource_id===btn.dataset.delete),options));
      };
      search.oninput=render;type.onchange=render;availability.onchange=render;
      panel.querySelector("#urmRefresh").onclick=()=>openUploadedResourceManager(options);
      render();
    }catch(error){
      const target=root(options);if(target)target.innerHTML='<div class="urm-wrap"><h3>Uploaded resources could not be loaded</h3><p class="danger-text">'+esc(error.message)+'</p><p class="small muted">Confirm that the global uploaded-resource management SQL migration has been applied and the tenant-admin Edge Function has been redeployed.</p><button class="btn" type="button" id="urmRetry">Retry</button></div>';
      root(options)?.querySelector("#urmRetry")?.addEventListener("click",()=>openUploadedResourceManager(options));
    }
  }
  function editResource(resource,options){
    if(!resource)return;
    const isFile=resource.resource_type==="FILE";
    const categories=isFile
      ?[["GENERAL","Learning Materials"],["NOTES","Study Notes"],["WORKSHEET","Worksheets & Practice"],["ASSIGNMENT","Assignments"],["EXAM","Examinations & Past Papers"],["VIDEO","Video Lessons"],["AUDIO","Audio Learning"],["PODCAST","Podcasts"],["MAP","Maps & Geographic Resources"],["EXPERIMENT","Practical Experiments"],["SIMULATION_GUIDE","Simulations & Virtual Labs"],["PRESENTATION","Presentations"]]
      :[["REFERENCE","Reference resource"],["SIMULATION","Virtual simulation"],["VIRTUAL_LAB","Virtual laboratory"],["MAP","Interactive map"],["VIDEO","Video lesson"],["PODCAST","Podcast"]];
    show('<div class="urm-wrap"><h3>Edit uploaded resource</h3><p class="muted small">Changes apply to this existing resource. Its original uploader and upload timestamp remain unchanged.</p><form id="urmEditForm" class="urm-editor"><label class="full">Resource title<input id="urmEditTitle" maxlength="180" required value="'+esc(resource.title)+'"></label><label>Description<textarea id="urmEditDescription" rows="4" maxlength="2000">'+esc(resource.description||"")+'</textarea></label><label>Resource category / type<select id="urmEditCategory">'+categories.map(([value,label])=>'<option value="'+value+'" '+(resource.category===value?"selected":"")+'>'+label+'</option>').join("")+'</select></label>'+(isFile?"":'<label class="full">HTTPS resource URL<input id="urmEditUrl" type="url" required value="'+esc(resource.url||"")+'"></label>')+'<div class="full urm-actions"><button class="btn primary" type="submit">Save resource changes</button><button class="btn" type="button" id="urmEditCancel">Cancel</button></div></form></div>',options);
    const panel=root(options),form=panel?.querySelector("#urmEditForm");
    panel?.querySelector("#urmEditCancel")?.addEventListener("click",()=>openUploadedResourceManager(options));
    form?.addEventListener("submit",async event=>{
      event.preventDefault();
      const button=form.querySelector('button[type="submit"]');button.disabled=true;button.textContent="Saving…";
      try{
        await invoke("update_uploaded_resource",{
          resource_type:resource.resource_type,resource_id:resource.resource_id,
          title:panel.querySelector("#urmEditTitle").value,
          description:panel.querySelector("#urmEditDescription").value,
          category:panel.querySelector("#urmEditCategory").value,
          url:isFile?undefined:panel.querySelector("#urmEditUrl").value
        });
        notify("Resource details updated.");await openUploadedResourceManager(options);
      }catch(error){notify(error.message,"err");button.disabled=false;button.textContent="Save resource changes";}
    });
  }
  async function toggleResource(resource,options){
    if(!resource)return;
    const enabled=resource.is_enabled===false;
    const verb=enabled?"enable":"disable";
    if(!window.confirm("Are you sure you want to "+verb+" “"+resource.title+"”? The resource file and metadata will be preserved."))return;
    try{
      await invoke("set_uploaded_resource_enabled",{resource_type:resource.resource_type,resource_id:resource.resource_id,enabled});
      notify("Resource "+(enabled?"enabled":"disabled")+".");await openUploadedResourceManager(options);
    }catch(error){notify(error.message,"err");}
  }
  async function deleteResource(resource,options){
    if(!resource)return;
    const typed=window.prompt("Permanent deletion cannot be undone. Type the resource title exactly to continue:\n\n"+resource.title);
    if(typed!==String(resource.title||""))return;
    if(!window.confirm("Permanently delete “"+resource.title+"” and its uploaded file, if applicable?"))return;
    try{
      await invoke("delete_uploaded_resource",{resource_type:resource.resource_type,resource_id:resource.resource_id});
      notify("Resource permanently deleted.");await openUploadedResourceManager(options);
    }catch(error){notify(error.message,"err");}
  }
  function addToolbarButton(){
    if(!canView())return;
    const tools=document.getElementById("adminTools");
    if(!tools||document.getElementById("uploadedResourceManagementButton"))return;
    const button=document.createElement("button");button.id="uploadedResourceManagementButton";button.type="button";button.className="btn";
    button.textContent="🗃️ Uploaded Resources";
    button.addEventListener("click",()=>openUploadedResourceManager({global:master()}));
    tools.appendChild(button);
  }
  window.openUploadedResourceManager=openUploadedResourceManager;
  const originalBoot=window.bootUI;
  if(typeof originalBoot==="function")window.bootUI=function(...args){const result=originalBoot.apply(this,args);addToolbarButton();return result;};
  document.addEventListener("DOMContentLoaded",addToolbarButton,{once:true});
  new MutationObserver(addToolbarButton).observe(document.body,{childList:true,subtree:true});
})();