/* Mboineki LMS — school learning hubs and Master Super Admin control.
   Adds global departments/labs, per-school authorisation, dashboard controls,
   multimedia library workspaces and curated links without replacing LMS modules. */
(() => {
  "use strict";
  const app=()=>window.MboinekiLMS, sb=()=>app()?.sb, state=()=>app()?.state||{};
  const master=()=>state().profile?.platform_role==="MASTER_SUPER_ADMIN";
  const schoolAdmin=()=>state().profile?.platform_role==="SCHOOL_ADMIN"&&String(state().profile?.role||"").toUpperCase()==="ADMIN";
  const canDeleteResources=()=>master()||(schoolAdmin()&&(has("manage_school_content")||has("delete_uploaded_resources")));
  const schoolId=()=>master()?(state().activeSchoolId||""):(state().profile?.school_id||"");
  const has=k=>master()||(typeof window.hasPermission==="function"&&window.hasPermission(k));
  const $=id=>document.getElementById(id);
  const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const notify=(m,t)=>window.toast?window.toast(m,t||"success"):window.alert(m);
  const modal=h=>window.openModalContent?window.openModalContent(h):(($("modalBox").innerHTML=h),$("modal").classList.add("open"));
  const slugify=v=>String(v||"").normalize("NFKD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"").slice(0,60);
  const iconFor=t=>({LIBRARY:"📚",LAB:"🧪",DEPARTMENT:"🏛️",PODCAST:"🎙️",OTHER:"🗂️"}[t]||"📚");
  const spacePermission=slug=>["digital_library","science_lab","geography_lab","podcast_studio"].includes(slug.replace(/-/g,"_"))?"manage_space_"+slug.replace(/-/g,"_"):"manage_space_other_departments";
  const sizeLabel=n=>n<1048576?Math.max(1,Math.round(n/1024))+" KB":(n/1048576).toFixed(1)+" MB";
  const alpha=(a,b)=>String(a??"").localeCompare(String(b??""),undefined,{sensitivity:"base",numeric:true});

  function styles(){
    if($("learningHubsStyles"))return;
    const el=document.createElement("style");el.id="learningHubsStyles";
    el.textContent=[
      ".lh-wrap{display:grid;gap:14px;color:var(--text)}",
      ".lh-hero{padding:20px;border-radius:15px;background:linear-gradient(125deg,#122b49,#17243a);border:1px solid #315173;color:#f5f9ff}",
      ".lh-hero h2{margin:0 0 6px;font-size:22px}.lh-hero p{margin:0;color:#c1d1e5;font-size:13px;line-height:1.5}",
      ".lh-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:12px}",
      ".lh-card{padding:15px;border:1px solid var(--border,#2b3c55);border-radius:13px;background:var(--panel,#101d30);min-width:0}",
      ".lh-card h3{margin:0 0 7px;font-size:15px}.lh-card p{font-size:12px;color:var(--muted,#9aabc1);line-height:1.5}",
      ".lh-icon{font-size:25px;margin-bottom:9px}.lh-meta{font-size:11px;color:var(--muted,#9aabc1)}",
      ".lh-row{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}",
      ".lh-list{display:grid;gap:8px}.lh-item{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:11px;border:1px solid var(--border,#2b3c55);border-radius:10px;background:#0c192a}",
      ".lh-item strong{font-size:13px}.lh-item small{display:block;color:var(--muted,#9aabc1);font-size:11px;margin-top:4px}",
      ".lh-pill{font-size:10px;border-radius:30px;padding:4px 8px;background:#2563eb22;color:#9dc4ff;white-space:nowrap}",
      ".lh-muted{font-size:12px;color:var(--muted,#9aabc1)}",
      ".lh-check{display:flex;align-items:center;gap:9px;padding:10px;border:1px solid var(--border,#2b3c55);border-radius:9px;font-size:12px}",
      ".lh-check input{width:17px;height:17px;accent-color:#3b82f6}",
      ".lh-form-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}.lh-form-grid .full{grid-column:1/-1}",
      ".lh-actions{display:flex;gap:8px;flex-wrap:wrap}.lh-resource{padding:12px;border:1px solid var(--border,#2b3c55);border-radius:10px;display:grid;gap:7px}",
      ".lh-resource h4{font-size:13px;margin:0}.lh-resource p{margin:0;font-size:12px;color:var(--muted,#9aabc1)}",
      ".lh-resource audio,.lh-resource video{width:100%;max-height:260px}.lh-empty{padding:18px;border:1px dashed var(--border,#2b3c55);border-radius:10px;text-align:center;color:var(--muted,#9aabc1);font-size:12px}",
      ".lh-course-bucket{background:linear-gradient(145deg,var(--panel,#101d30),#14243a)}.lh-collection{border:1px solid var(--border,#2b3c55);border-radius:11px;background:#0c192a;min-width:0;overflow:hidden}.lh-collection summary,.lh-tree-node>summary{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:12px;cursor:pointer;font-size:12px;font-weight:750;list-style:none}.lh-collection summary::-webkit-details-marker,.lh-tree-node>summary::-webkit-details-marker{display:none}.lh-collection summary:after,.lh-tree-node>summary:after{content:'⌄';color:var(--muted,#9aabc1);margin-left:auto}.lh-collection[open] summary,.lh-tree-node[open]>summary{border-bottom:1px solid var(--border,#2b3c55);background:#172b43}.lh-collection>.lh-list{padding:10px}.lh-collection .lh-resource{background:#101f32}.lh-explorer-tools{display:grid;gap:10px}.lh-explorer-filters{display:grid;grid-template-columns:minmax(180px,2fr) repeat(2,minmax(140px,1fr));gap:9px}.lh-explorer-filters input,.lh-explorer-filters select{width:100%;min-width:0;padding:10px;border:1px solid var(--border,#2b3c55);border-radius:9px;background:var(--panel,#101d30);color:var(--text)}.lh-breadcrumb{font-size:11px;color:var(--muted,#9aabc1);padding:8px 10px;border-radius:8px;background:#2563eb12}.lh-tree-node{display:block;border:1px solid var(--border,#2b3c55);border-radius:12px;background:var(--panel,#101d30);margin:9px 0;overflow:hidden}.lh-tree-children{padding:9px 12px 12px 20px;display:grid;gap:8px}.lh-tree-class{background:#12243a}.lh-tree-subject{background:#0d1c2d}.lh-collection[hidden],.lh-tree-node[hidden],.lh-resource[hidden]{display:none!important}@media(max-width:650px){.lh-explorer-filters{grid-template-columns:1fr}}",

      "@media(max-width:560px){.lh-form-grid{grid-template-columns:1fr}.lh-form-grid .full{grid-column:auto}.lh-item{align-items:flex-start;flex-direction:column}}"
    ].join("");
    document.head.appendChild(el);
  }

  function portalContent(title,subtitle,body){
    styles();modal('<div class="lh-wrap"><div class="lh-row"><div><h2>'+esc(title)+'</h2><p class="lh-muted">'+esc(subtitle||"")+'</p></div><button class="btn" type="button" onclick="openTenantManagementPortal(\'overview\')">Back to management</button></div>'+body+'</div>');
  }

  async function appendMasterPanel(){
    if(!master()||!$("modalBox"))return;
    const {data:schools,error}=await sb().from("schools").select("id,name,status,dashboard_enabled").order("name");
    if(error){console.warn("School dashboard controls:",error);return;}
    const selected=schoolId()||(schools?.[0]?.id||"");if(!selected)return;
    if(!state().activeSchoolId)state().activeSchoolId=selected;
    const options=(schools||[]).map(s=>'<option value="'+esc(s.id)+'" '+(s.id===selected?"selected":"")+'>'+esc(s.name)+'</option>').join("");
    const panel=document.createElement("section");panel.className="panel";panel.id="masterLearningControlPanel";
    panel.innerHTML='<h3>🧭 School Dashboard & Learning Space Management</h3><p class="muted">Control each school dashboard, digital library, laboratories and additional departments. All feature authorisations are managed centrally.</p><label>School workspace</label><select id="masterHubSchoolSelect">'+options+'</select><div class="row wrap" style="margin-top:12px"><button class="btn primary" type="button" id="masterOpenSchoolControl">Manage dashboard & authorisations</button><button class="btn purple" type="button" id="masterOpenGlobalSpaces">Manage global departments & laboratories</button><button class="btn" type="button" onclick="openLearningSpacesPortal()">Open selected school learning spaces</button></div>';
    $("modalBox").appendChild(panel);
    $("masterHubSchoolSelect").addEventListener("change",e=>{state().activeSchoolId=e.target.value;});
    $("masterOpenSchoolControl").addEventListener("click",()=>openMasterSchoolControl($("masterHubSchoolSelect").value));
    $("masterOpenGlobalSpaces").addEventListener("click",openGlobalSpacesManager);
  }

  async function openMasterSchoolControl(id){
    if(!master())return notify("Only the Master Super Admin can manage school dashboards and feature authorisations.","err");
    if(!id)return notify("Select a school workspace first.","err");
    const school=await sb().from("schools").select("*").eq("id",id).single();if(school.error)return notify(school.error.message,"err");
    const spaces=await sb().from("global_learning_spaces").select("id,name,slug,space_type,description,icon,is_active").is("school_id",null).order("sort_order").order("name");if(spaces.error)return notify(spaces.error.message,"err");
    const grants=await sb().from("school_learning_spaces").select("space_id,enabled").eq("school_id",id);if(grants.error)return notify(grants.error.message,"err");
    const enabled=new Set((grants.data||[]).filter(x=>x.enabled).map(x=>x.space_id)),settings=school.data.dashboard_settings||{};
    const checks=(spaces.data||[]).map(s=>'<label class="lh-check"><input type="checkbox" data-hub-space="'+esc(s.id)+'" '+(enabled.has(s.id)?"checked":"")+' '+(!s.is_active?"disabled":"")+'><span>'+esc(s.icon||iconFor(s.space_type))+' <strong>'+esc(s.name)+'</strong><small class="lh-muted"> · '+esc(s.space_type)+' · '+(s.is_active?"Global feature active":"Globally disabled")+'</small></span></label>').join("");
    const localSpaces=await sb().from("global_learning_spaces").select("id,name,slug,space_type,description,icon,is_active").eq("school_id",id).order("name");
    if(localSpaces.error)return notify(localSpaces.error.message,"err");
    const localRows=(localSpaces.data||[]).map(s=>'<div class="lh-item"><div><strong>'+esc(s.icon)+' '+esc(s.name)+'</strong><small>'+esc(s.slug)+' · School-specific '+esc(s.space_type)+' · '+(s.is_active?"Active":"Disabled")+'</small></div><button class="btn '+(s.is_active?"warn":"success")+'" onclick="toggleSchoolLocalSpace(\''+esc(s.id)+'\','+(!s.is_active)+',\''+esc(id)+'\')">'+(s.is_active?"Disable":"Activate")+'</button></div>').join("");
    const admins=await sb().from("profiles").select("id,name,email,permissions").eq("school_id",id).eq("platform_role","SCHOOL_ADMIN").order("name");
    const adminOptions=(admins.data||[]).map(a=>'<option value="'+esc(a.id)+'">'+esc(a.name||a.email)+' · '+esc(a.email)+'</option>').join("");
    const permissionRows=[
      ["view_school_spaces","View enabled school spaces"],["manage_learning_spaces","Create and manage school-specific departments"],["upload_content","Upload learning resources"],["manage_school_content","Manage all school resources"],["view_uploaded_resources","View uploaded resources and uploader history"],["edit_uploaded_resources","Edit uploaded resource details"],["toggle_uploaded_resources","Enable or disable uploaded resources"],["delete_uploaded_resources","Permanently delete uploaded resources"],["approve_content","Approve teacher uploads"],["publish_content","Publish own uploads"],["manage_space_digital_library","Manage Digital Library"],["manage_space_science_lab","Manage Science Laboratory"],["manage_space_geography_lab","Manage Geography Laboratory"],["manage_space_podcast_studio","Manage Podcast Studio"],["manage_space_other_departments","Manage other delegated departments"]
    ].map(x=>'<label class="lh-check"><input type="checkbox" data-hub-admin-perm="'+x[0]+'"><span>'+esc(x[1])+'</span></label>').join("");
    const body='<section class="lh-card"><h3>School dashboard controls</h3><label class="lh-check"><input id="hubDashboardEnabled" type="checkbox" '+(school.data.dashboard_enabled!==false?"checked":"")+'><span><strong>Enable school dashboard</strong><small class="lh-muted">Allow this school to use its dashboard after sign-in.</small></span></label><div class="lh-form-grid" style="margin-top:12px"><div><label>Dashboard heading</label><input id="hubDashboardTitle" maxlength="100" value="'+esc(settings.title||school.data.name)+'"></div><div><label>Welcome message</label><input id="hubDashboardWelcome" maxlength="240" value="'+esc(settings.welcome_message||"Your school's learning, people and resources in one place.")+'"></div><label class="lh-check"><input id="hubShowStats" type="checkbox" '+(settings.show_stats!==false?"checked":"")+'><span>Show dashboard statistics</span></label><label class="lh-check"><input id="hubShowActivity" type="checkbox" '+(settings.show_activity!==false?"checked":"")+'><span>Show school activity timeline</span></label><label class="lh-check"><input id="hubShowLearning" type="checkbox" '+(settings.show_learning!==false?"checked":"")+'><span>Show curriculum and learning overview</span></label></div><button class="btn primary" style="margin-top:12px" type="button" onclick="saveMasterSchoolDashboard(\''+esc(id)+'\')" id="hubSaveDashboardSettings">Save dashboard settings</button></section>'+
      '<section class="lh-card"><h3>Authorise departments and laboratories for this school</h3><p>Only globally active features can be enabled. Disabling a feature removes access to its resources for this school but does not delete files.</p><div class="lh-grid">'+(checks||'<p class="lh-empty">No global learning spaces have been created yet.</p>')+'</div><button class="btn primary" style="margin-top:14px" type="button" onclick="saveSchoolSpaceAuthorisations(\''+esc(id)+'\')">Save school feature authorisations</button></section>'+
      '<section class="lh-card"><h3>School-specific departments and laboratories</h3><p>These spaces were created within this school. You retain control to activate or disable them.</p><div class="lh-list">'+(localRows||'<p class="lh-empty">No school-specific departments have been added.</p>')+'</div></section>'+
      '<section class="lh-card"><h3>Delegate school administrator powers</h3><p>Only the Master Super Admin can appoint administrators and authorise school features. These grants allow the selected administrator to manage authorised learning spaces and resources.</p><label>School administrator</label><select id="hubAdminSelect"><option value="">Select administrator</option>'+adminOptions+'</select><div class="lh-grid" style="margin-top:12px">'+permissionRows+'</div><button class="btn purple" style="margin-top:12px" type="button" onclick="saveSchoolAdminLearningPermissions()">Save delegated powers</button></section>'+
      '<div class="lh-actions"><button class="btn" type="button" onclick="openTenantManagementPortal(\'overview\')">Return to Master Management Portal</button><button class="btn" type="button" onclick="openLearningSpacesPortal(\''+esc(id)+'\')">Preview this school’s learning spaces</button></div>';
    portalContent("Manage school dashboard & features",school.data.name,body);
    $("hubAdminSelect")?.addEventListener("change",async e=>{
      document.querySelectorAll("[data-hub-admin-perm]").forEach(x=>x.checked=false);if(!e.target.value)return;
      const {data,error}=await sb().from("profiles").select("permissions").eq("id",e.target.value).single();if(error)return notify(error.message,"err");
      const p=data.permissions||{};document.querySelectorAll("[data-hub-admin-perm]").forEach(x=>x.checked=p[x.dataset.hubAdminPerm]===true);
    });
  }

  window.saveMasterSchoolDashboard=async id=>{
    if(!master())return notify("Master Super Admin authorisation required.","err");
    const settings={title:$("hubDashboardTitle").value.trim(),welcome_message:$("hubDashboardWelcome").value.trim(),show_stats:$("hubShowStats").checked,show_activity:$("hubShowActivity").checked,show_learning:$("hubShowLearning").checked};
    if(!id)return notify("Select a school workspace before saving dashboard settings.","err");
    const saveButton=$("hubSaveDashboardSettings");
    if(saveButton){saveButton.disabled=true;saveButton.dataset.originalText=saveButton.textContent;saveButton.textContent="Saving…";}
    try{
      const result=await sb().functions.invoke("tenant-admin",{body:{action:"update_school_dashboard_settings",school_id:id,dashboard_enabled:$("hubDashboardEnabled").checked,dashboard_settings:settings}});
      if(result.error){
        let detail=result.error.message||"The secure management service rejected the save request.";
        try{
          const response=result.error.context;
          if(response&&typeof response.clone==="function"){
            const payload=await response.clone().json();
            if(payload?.error)detail=payload.error;
            if(payload?.code)detail+=" (Database code: "+payload.code+")";
          }
        }catch(_){}
        throw new Error(detail);
      }
      if(result.data?.error)throw new Error(result.data.error);
      notify("School dashboard settings saved and recorded in the management audit log.");
    }catch(error){
      console.error("Dashboard settings save failed:",error);
      notify("Could not save dashboard settings: "+(error.message||"Unknown error"),"err");
    }finally{
      if(saveButton){saveButton.disabled=false;saveButton.textContent=saveButton.dataset.originalText||"Save dashboard settings";}
    }
  };
  window.saveSchoolSpaceAuthorisations=async id=>{
    if(!master())return notify("Master Super Admin authorisation required.","err");
    const rows=[...document.querySelectorAll("[data-hub-space]")].map(el=>({school_id:id,space_id:el.dataset.hubSpace,enabled:el.checked,authorised_by:state().profile.id,authorised_at:new Date().toISOString(),updated_at:new Date().toISOString()}));
    const {error}=await sb().from("school_learning_spaces").upsert(rows,{onConflict:"school_id,space_id"});if(error)return notify(error.message,"err");
    notify("School learning-space authorisations updated. Existing content has been preserved.");
  };
  window.saveSchoolAdminLearningPermissions=async()=>{
    if(!master())return notify("Only the Master Super Admin can delegate administrator powers.","err");
    const id=$("hubAdminSelect")?.value;if(!id)return notify("Select a school administrator first.","err");
    const {data:target,error:loadError}=await sb().from("profiles").select("permissions,platform_role").eq("id",id).single();
    if(loadError||target?.platform_role!=="SCHOOL_ADMIN")return notify(loadError?.message||"The selected school administrator was not found.","err");
    const permissions={...(target.permissions||{})};document.querySelectorAll("[data-hub-admin-perm]").forEach(el=>permissions[el.dataset.hubAdminPerm]=el.checked);
    const result=await sb().functions.invoke("tenant-admin",{body:{action:"set_school_admin_permissions",user_id:id,permissions}});
    if(result.error)return notify(result.error.message,"err");
    if(result.data?.error)return notify(result.data.error,"err");
    notify("Administrator permissions saved. Access remains limited to this school’s authorised spaces.");
  };

  async function openGlobalSpacesManager(){
    if(!master())return notify("Only the Master Super Admin can create global departments and laboratories.","err");
    const {data,error}=await sb().from("global_learning_spaces").select("*").is("school_id",null).order("name",{ascending:true});if(error)return notify(error.message,"err");
    const rows=(data||[]).map(s=>'<div class="lh-item"><div><strong>'+esc(s.icon)+' '+esc(s.name)+'</strong><small>'+esc(s.slug)+' · '+esc(s.space_type)+' · '+(s.is_active?"Active globally":"Disabled globally")+'</small><small>'+esc(s.description)+'</small></div><button class="btn '+(s.is_active?"warn":"success")+'" onclick="toggleGlobalLearningSpace(\''+esc(s.id)+'\','+(!s.is_active)+')">'+(s.is_active?"Disable":"Activate")+'</button></div>').join("");
    const body='<section class="lh-card"><h3>Create a global department or laboratory</h3><p>New global spaces are added to every school as disabled. Authorise each school separately in the Master Management Portal.</p><form onsubmit="createGlobalLearningSpace(event)"><div class="lh-form-grid"><div><label>Department / laboratory name</label><input id="globalSpaceName" required maxlength="100" placeholder="e.g. Mathematics Laboratory"></div><div><label>Type</label><select id="globalSpaceType"><option value="DEPARTMENT">Department</option><option value="LAB">Laboratory</option><option value="LIBRARY">Digital Library</option><option value="PODCAST">Podcast Studio</option><option value="OTHER">Other learning space</option></select></div><div><label>Icon (emoji)</label><input id="globalSpaceIcon" maxlength="8" value="🏛️"></div><div><label>Display order</label><input id="globalSpaceOrder" type="number" value="100"></div><div class="full"><label>Description</label><textarea id="globalSpaceDescription" rows="2" maxlength="500"></textarea></div></div><button class="btn primary" style="margin-top:12px">Create global learning space</button></form></section><section class="lh-card"><h3>Global departments and laboratories</h3><div class="lh-list">'+(rows||'<p class="lh-empty">No global learning spaces yet.</p>')+'</div></section>';
    portalContent("Global Departments & Laboratories","Master Super Admin global catalogue",body);
  }
  window.createGlobalLearningSpace=async event=>{
    event.preventDefault();if(!master())return notify("Master Super Admin authorisation required.","err");
    const name=$("globalSpaceName").value.trim(),slug=slugify(name);if(!slug)return notify("Enter a valid name.","err");
    const {error}=await sb().from("global_learning_spaces").insert({school_id:null,name,slug,space_type:$("globalSpaceType").value,description:$("globalSpaceDescription").value.trim(),icon:$("globalSpaceIcon").value.trim()||"🏛️",sort_order:Number($("globalSpaceOrder").value)||100,is_active:true,is_default:false,created_by:state().profile.id});
    if(error)return notify(error.message,"err");notify("Global learning space created. It is disabled for schools until authorised.");await openGlobalSpacesManager();
  };
  window.toggleGlobalLearningSpace=async(id,active)=>{
    if(!master())return notify("Master Super Admin authorisation required.","err");
    const {error}=await sb().from("global_learning_spaces").update({is_active:active,updated_at:new Date().toISOString()}).eq("id",id).is("school_id",null);
    if(error)return notify(error.message,"err");notify(active?"Global learning space activated.":"Global learning space disabled.");await openGlobalSpacesManager();
  };

  async function loadSpaces(id){
    const [spaces,grants]=await Promise.all([
      sb().from("global_learning_spaces").select("id,name,slug,space_type,description,icon,school_id,is_active,sort_order").eq("is_active",true).order("name",{ascending:true}),
      sb().from("school_learning_spaces").select("space_id,enabled").eq("school_id",id)
    ]);
    if(spaces.error)throw spaces.error;if(grants.error&&!master())throw grants.error;
    const enabled=new Set((grants.data||[]).filter(x=>x.enabled).map(x=>x.space_id));
    return(spaces.data||[]).filter(s=>s.school_id===id||(s.school_id===null&&enabled.has(s.id))).sort((a,b)=>alpha(a.name,b.name));
  }

  async function openSpaces(targetId){
    const id=targetId||schoolId();if(!id)return notify("Your account is not assigned to a school. Select a school first.","err");
    if(!master()&&id!==state().profile?.school_id)return notify("You cannot open another school’s learning spaces.","err");
    try{
      const school=await sb().from("schools").select("id,name,status").eq("id",id).single();if(school.error)throw school.error;
      const spaces=await loadSpaces(id),canCreate=!master()&&has("manage_learning_spaces");
      const cards=[...spaces].sort((a,b)=>alpha(a.name,b.name)).map(s=>{
        const upload=has("upload_content")&&(has("manage_learning_spaces")||has("manage_school_content")||has(spacePermission(s.slug)));
        return'<article class="lh-card"><div class="lh-icon">'+esc(s.icon||iconFor(s.space_type))+'</div><h3>'+esc(s.name)+'</h3><p>'+esc(s.description||"Learning resources and interactive materials for this department.")+'</p><div class="lh-row"><span class="lh-pill">'+esc(s.space_type)+'</span><button class="btn primary" type="button" onclick="openLearningSpace(\''+esc(id)+'\',\''+esc(s.id)+'\')">Open workspace</button></div>'+(upload?'<p class="lh-meta">Upload permission available</p>':"")+'</article>';
      }).join("");
      const create=canCreate?'<section class="lh-card"><h3>➕ Add a school department or laboratory</h3><p>This department belongs only to this school. It will not appear in other schools.</p><form onsubmit="createLocalLearningSpace(event,\''+esc(id)+'\')"><div class="lh-form-grid"><div><label>Name</label><input id="localSpaceName" required maxlength="100"></div><div><label>Type</label><select id="localSpaceType"><option value="DEPARTMENT">Department</option><option value="LAB">Laboratory</option><option value="OTHER">Other</option></select></div><div><label>Icon</label><input id="localSpaceIcon" value="🏛️" maxlength="8"></div><div class="full"><label>Description</label><textarea id="localSpaceDescription" rows="2"></textarea></div></div><button class="btn primary" style="margin-top:10px">Create school space</button></form></section>':"";
      portalContent("Digital Learning Spaces",school.data.name+" · "+school.data.status,'<div class="lh-hero"><h2>'+esc(school.data.name)+' Learning Hub</h2><p>Digital library, virtual laboratories, maps, teaching materials, podcasts and school learning departments.</p></div><div class="lh-grid">'+(cards||'<div class="lh-empty">No learning spaces have been authorised for this school yet. Contact the Master Super Admin.</div>')+'</div>'+create);
    }catch(error){notify(error.message||"Could not load school learning spaces.","err");}
  }
  window.openLearningSpacesPortal=openSpaces;
  window.toggleSchoolLocalSpace=async(id,active,school)=>{
    if(!master())return notify("Master Super Admin authorisation required.","err");
    const {error}=await sb().from("global_learning_spaces").update({is_active:active,updated_at:new Date().toISOString()}).eq("id",id).eq("school_id",school);
    if(error)return notify(error.message,"err");
    notify(active?"School-specific department activated.":"School-specific department disabled.");
    await openMasterSchoolControl(school);
  };
  window.createLocalLearningSpace=async(event,id)=>{
    event.preventDefault();if(master()||!has("manage_learning_spaces"))return notify("The Master Super Admin has not delegated local department management.","err");
    const name=$("localSpaceName").value.trim(),slug=slugify(name);
    const {error}=await sb().from("global_learning_spaces").insert({school_id:id,name,slug,space_type:$("localSpaceType").value,description:$("localSpaceDescription").value.trim(),icon:$("localSpaceIcon").value.trim()||"🏛️",is_active:true,is_default:false,created_by:state().profile.id});
    if(error)return notify(error.message,"err");notify("School department created.");await openSpaces(id);
  };

  function setupLearningResourceExplorer(){
    const root=$("modalBox")||document;
    const search=$("lhResourceSearch"),collection=$("lhCollectionFilter"),status=$("lhStatusFilter");
    const crumb=$("lhExplorerBreadcrumb"),empty=$("lhExplorerEmpty");
    if(!search||!collection||!status)return;
    const rows=[...root.querySelectorAll(".lh-resource")];
    const update=()=>{
      const q=search.value.trim().toLocaleLowerCase(),c=collection.value,s=status.value;
      let shown=0;
      rows.forEach(row=>{
        const text=(row.innerText||"").toLocaleLowerCase();
        const ok=(!q||text.includes(q))&&(!s||text.includes(s.toLocaleLowerCase()));
        row.hidden=!ok;if(ok)shown++;
      });
      root.querySelectorAll(".lh-collection").forEach(box=>{
        const matchesCollection=!c||box.dataset.collection===c;
        const hasVisible=[...box.querySelectorAll(".lh-resource")].some(row=>!row.hidden);
        box.hidden=!matchesCollection||!hasVisible;
        if((q||s)&&hasVisible)box.open=true;
      });
      root.querySelectorAll(".lh-tree-node").forEach(box=>{
        const hasVisible=[...box.querySelectorAll(".lh-resource")].some(row=>!row.hidden);
        box.hidden=!hasVisible;
        if((q||s)&&hasVisible)box.open=true;
      });
      if(crumb)crumb.textContent=[q?"Search: "+search.value.trim():"All learning resources",c?"Collection: "+collection.options[collection.selectedIndex].text:"",s?"Status: "+s:""].filter(Boolean).join(" › ");
      if(empty)empty.hidden=shown>0;
    };
    [search,collection,status].forEach(el=>el.addEventListener("input",update));
    [collection,status].forEach(el=>el.addEventListener("change",update));
    const toolbar=$("lhExplorerToolbarActions");
    toolbar?.querySelector('[data-action="expand"]')?.addEventListener("click",()=>{
      root.querySelectorAll(".lh-tree-node,.lh-collection").forEach(node=>{if(!node.hidden)node.open=true;});
    });
    toolbar?.querySelector('[data-action="collapse"]')?.addEventListener("click",()=>{
      root.querySelectorAll(".lh-tree-node,.lh-collection").forEach(node=>node.open=false);
    });
    update();
  }

  async function openSpace(id,spaceId){
    if(!master()&&id!==state().profile?.school_id)return notify("Access to this school is not authorised.","err");
    const space=await sb().from("global_learning_spaces").select("*").eq("id",spaceId).single();if(space.error)return notify(space.error.message,"err");
    let fileQuery=sb().from("content_resources").select("id,school_id,uploaded_by,uploaded_by_master,title,description,category,file_name,storage_path,mime_type,file_size,status,subject_id,education_level_id,class_id,created_at,is_enabled,uploaded_by_name,uploaded_by_email");
    if(space.data.school_id===null)fileQuery=fileQuery.or("school_id.eq."+id+",school_id.is.null");
    else fileQuery=fileQuery.eq("school_id",id);
    if(space.data.slug==="digital-library")fileQuery=fileQuery.or("space_id.eq."+spaceId+",space_id.is.null");
    else fileQuery=fileQuery.eq("space_id",spaceId);
    const linkQuery=sb().from("learning_space_links").select("id,school_id,created_by,created_by_master,title,description,url,link_type,status,subject_id,education_level_id,class_id,created_at,is_enabled,created_by_name,created_by_email").eq("space_id",spaceId);
    let scopedLinkQuery=space.data.school_id===null?linkQuery.or("school_id.eq."+id+",school_id.is.null"):linkQuery.eq("school_id",id);
    const canSeeDisabled=master()||has("manage_school_content")||has("view_uploaded_resources")||has("edit_uploaded_resources")||has("toggle_uploaded_resources")||has("delete_uploaded_resources");
    if(!canSeeDisabled){fileQuery=fileQuery.eq("is_enabled",true);scopedLinkQuery=scopedLinkQuery.eq("is_enabled",true);}
    const [files,links,subjectResult]=await Promise.all([
      fileQuery.order("title",{ascending:true}).limit(200),
      scopedLinkQuery.order("title",{ascending:true}).limit(200),
      sb().from("subjects").select("id,name,class_id").order("name",{ascending:true})
    ]);
    if(files.error)return notify(files.error.message,"err");if(links.error)return notify(links.error.message,"err");if(subjectResult.error)return notify(subjectResult.error.message,"err");
    const uploaderLabel=(id,name,email)=>[name||"Unavailable uploader",email||(!name&&id?id:"")].filter(Boolean).join(" · ")||"Uploader not recorded";
    const uploadedAt=value=>{const d=value?new Date(value):null;return d&&!Number.isNaN(d.getTime())?d.toLocaleString():"Upload date unavailable";};
    const classesResult=await sb().from("classes").select("id,name,level_id").order("name");if(classesResult.error)return notify(classesResult.error.message,"err");
    const levelsResult=await sb().from("education_levels").select("id,name,school_nature").order("name");if(levelsResult.error)return notify(levelsResult.error.message,"err");
    const nature=String(state().schoolNature||"UNCLASSIFIED").toUpperCase();
    const visibleLevels=(levelsResult.data||[]).filter(x=>String(x.school_nature||"SECONDARY").toUpperCase()===nature);
    const visibleLevelIds=new Set(visibleLevels.map(x=>x.id));
    const visibleClasses=(classesResult.data||[]).filter(x=>visibleLevelIds.has(x.level_id));
    const visibleClassIds=new Set(visibleClasses.map(x=>x.id));
    const classNames=new Map(visibleClasses.map(x=>[x.id,x.name]));
    const levelNames=new Map(visibleLevels.map(x=>[x.id,x.name]));
    const subjects=(subjectResult.data||[]).filter(x=>visibleClassIds.has(x.class_id)).sort((a,b)=>alpha(a.name,b.name));
    const subjectOptions='<option value="">General / Cross-curricular</option>'+subjects.map(s=>{const c=classesResult.data?.find(x=>x.id===s.class_id);return '<option value="'+esc(s.id)+'">'+esc([levelNames.get(c?.level_id),c?.name,s.name].filter(Boolean).join(' — '))+'</option>';}).join("");
    const classOptions='<option value="">Not specified</option>'+visibleClasses.map(c=>'<option value="'+esc(c.id)+'">'+esc([levelNames.get(c.level_id),c.name].filter(Boolean).join(" — "))+'</option>').join("");
    const slug=space.data.slug.replace(/-/g,"_"),canUpload=has("upload_content")&&(has("manage_learning_spaces")||has("manage_school_content")||has(spacePermission(space.data.slug)));
    const canReview=has("manage_school_content")||has("approve_content");
    const canDelete=canDeleteResources();
    const subjectNames=new Map(subjects.map(s=>[s.id,s.name]));
    const renderFile=r=>'<div class="lh-resource"><div class="lh-row"><h4>'+esc(r.title)+'</h4><span class="lh-pill">'+esc(r.status)+(r.is_enabled===false?" · Disabled":" · Enabled")+'</span></div><p>'+esc(r.file_name)+' · '+sizeLabel(Number(r.file_size)||0)+' · '+esc(r.category)+'</p><p>'+esc(r.description)+'</p><p class="lh-meta">Uploaded by: '+esc(uploaderLabel(r.uploaded_by,r.uploaded_by_name,r.uploaded_by_email))+' · Uploaded: '+esc(uploadedAt(r.created_at))+'</p><div class="lh-actions"><button class="btn" onclick="openLearningResource(\''+esc(r.id)+'\')">Open / Play</button>'+(canReview&&r.status==="PENDING"?'<button class="btn success" onclick="reviewLearningResource(\''+esc(r.id)+'\',\'APPROVED\',\''+esc(id)+'\',\''+esc(spaceId)+'\')">Approve</button><button class="btn warn" onclick="reviewLearningResource(\''+esc(r.id)+'\',\'REJECTED\',\''+esc(id)+'\',\''+esc(spaceId)+'\')">Reject</button>':"")+(canDelete&&(master()||(r.school_id!==null&&!r.uploaded_by_master))?'<button class="btn danger" onclick="deleteLearningResource(\''+esc(r.id)+'\',\''+esc(id)+'\',\''+esc(spaceId)+'\')">Delete</button>':(canDelete&&r.uploaded_by_master&&!master()?'<span class="lh-muted">Master-owned · protected</span>':""))+'</div></div>';
    const renderLink=r=>'<div class="lh-resource"><div class="lh-row"><h4>'+esc(r.title)+'</h4><span class="lh-pill">'+esc(r.status)+' · '+esc(r.link_type)+(r.is_enabled===false?" · Disabled":" · Enabled")+'</span></div><p>'+esc(r.description)+'</p><p class="lh-meta">Added by: '+esc(uploaderLabel(r.created_by,r.created_by_name,r.created_by_email))+' · Added: '+esc(uploadedAt(r.created_at))+'</p><div class="lh-actions"><a class="btn" href="'+esc(r.url)+'" target="_blank" rel="noopener noreferrer">Open resource ↗</a>'+(canReview&&r.status==="PENDING"?'<button class="btn success" onclick="reviewLearningLink(\''+esc(r.id)+'\',\'APPROVED\',\''+esc(id)+'\',\''+esc(spaceId)+'\')">Approve</button><button class="btn warn" onclick="reviewLearningLink(\''+esc(r.id)+'\',\'REJECTED\',\''+esc(id)+'\',\''+esc(spaceId)+'\')">Reject</button>':"")+(canDelete&&(master()||(r.school_id!==null&&!r.created_by_master))?'<button class="btn danger" onclick="deleteLearningLink(\''+esc(r.id)+'\',\''+esc(id)+'\',\''+esc(spaceId)+'\')">Delete</button>':(canDelete&&r.created_by_master&&!master()?'<span class="lh-muted">Master-owned · protected</span>':""))+'</div></div>';
    // Resource navigation is a deterministic hierarchy:
    // institution scope → level → class/programme → subject/course
    // → resource collection → alphabetised learning items.
    const collectionMeta={
      GENERAL:{label:"Learning Materials",icon:"📚"},
      NOTES:{label:"Study Notes",icon:"📝"},
      WORKSHEET:{label:"Worksheets & Practice",icon:"✍️"},
      ASSIGNMENT:{label:"Assignments",icon:"📋"},
      EXAM:{label:"Examinations & Past Papers",icon:"🎓"},
      VIDEO:{label:"Video Lessons",icon:"🎬"},
      AUDIO:{label:"Audio Learning",icon:"🎧"},
      PODCAST:{label:"Podcasts",icon:"🎙️"},
      MAP:{label:"Maps & Geographic Resources",icon:"🗺️"},
      EXPERIMENT:{label:"Practical Experiments",icon:"🧪"},
      SIMULATION_GUIDE:{label:"Simulations & Virtual Labs",icon:"🔬"},
      PRESENTATION:{label:"Presentations",icon:"📊"}
    };
    // Build a real expandable academic tree from existing foreign keys.
    // Missing legacy classifications are retained in an explicit general branch.
    const treeRoots=new Map();
    const ensureNode=(map,key,label,icon)=>{if(!map.has(key))map.set(key,{key,label,icon,count:0,children:new Map(),collections:new Map()});return map.get(key);};
    const addGroupedResource=(row,kind)=>{
      const cls=visibleClasses.find(x=>x.id===row.class_id) || visibleClasses.find(x=>x.id===subjects.find(y=>y.id===row.subject_id)?.class_id);
      const subject=subjects.find(x=>x.id===row.subject_id);
      const levelId=row.education_level_id||cls?.level_id||"__general__";
      const classId=row.class_id||cls?.id||"__general__";
      const subjectId=row.subject_id||"__general__";
      const levelLabel=levelNames.get(levelId)||"General / Cross-curricular";
      const classLabel=classNames.get(classId)||(classId==="__general__"?"General resources":"Unassigned class / programme");
      const subjectLabel=subjectNames.get(subjectId)||(subjectId==="__general__"?"General resources":"Unassigned subject / course");
      const level=ensureNode(treeRoots,levelId,levelLabel,levelId==="__general__"?"🌐":"🎓");
      const clsNode=ensureNode(level.children,classId,classLabel,"🏫");
      const subjectNode=ensureNode(clsNode.children,subjectId,subjectLabel,"📘");
      level.count++;clsNode.count++;subjectNode.count++;
      const rawCode=String(kind==="link"?(row.link_type||"REFERENCE"):(row.category||"GENERAL")).toUpperCase();
      const code=kind==="link"?(rawCode==="SIMULATION"||rawCode==="VIRTUAL_LAB"?"SIMULATION_GUIDE":rawCode==="VIDEO"?"VIDEO":rawCode==="PODCAST"?"PODCAST":rawCode==="MAP"?"MAP":"GENERAL"):rawCode;
      const meta=collectionMeta[code]||{label:code.replace(/_/g," ").toLowerCase().replace(/\b\w/g,c=>c.toUpperCase()),icon:"🗂️"};
      if(!subjectNode.collections.has(code))subjectNode.collections.set(code,{...meta,items:[]});
      const html=kind==="link"?renderLink(row):renderFile(row);
      subjectNode.collections.get(code).items.push({title:row.title||row.file_name||"Untitled resource",html});
    };
    (files.data||[]).forEach(row=>addGroupedResource(row,"file"));
    (links.data||[]).forEach(row=>addGroupedResource(row,"link"));
    const renderCollections=node=>[...node.collections.entries()].sort((a,b)=>alpha(a[1].label,b[1].label)).map(([code,collection])=>
      '<details class="lh-collection" data-collection="'+esc(code)+'"><summary><span>'+collection.icon+' '+esc(collection.label)+'</span><span class="lh-pill">'+collection.items.length+'</span></summary><div class="lh-list">'+collection.items.sort((a,b)=>alpha(a.title,b.title)).map(item=>item.html).join("")+'</div></details>'
    ).join("");
    const renderSubject=node=>'<details class="lh-tree-node lh-tree-subject"><summary><span>📘 '+esc(node.label)+'</span><span class="lh-pill">'+node.count+' resources</span></summary><div class="lh-tree-children">'+renderCollections(node)+'</div></details>';
    const renderClass=node=>'<details class="lh-tree-node lh-tree-class"><summary><span>🏫 '+esc(node.label)+'</span><span class="lh-pill">'+node.count+' resources</span></summary><div class="lh-tree-children">'+[...node.children.values()].sort((a,b)=>alpha(a.label,b.label)).map(renderSubject).join("")+'</div></details>';
    const groupedSections=[...treeRoots.values()].sort((a,b)=>alpha(a.label,b.label)).map(node=>
      '<details class="lh-tree-node lh-tree-level"><summary><span>'+node.icon+' '+esc(node.label)+'</span><span class="lh-pill">'+node.count+' resources</span></summary><div class="lh-tree-children">'+[...node.children.values()].sort((a,b)=>alpha(a.label,b.label)).map(renderClass).join("")+'</div></details>'
    ).join("");
    const explorerToolbar='<section class="lh-card lh-explorer-tools"><div class="lh-row"><div><h3>Learning Content Explorer</h3><p class="lh-muted">Browse from education level to the individual resource. Every level opens to its children.</p></div><span class="lh-pill">'+((files.data||[]).length+(links.data||[]).length)+' resources</span></div><div class="lh-explorer-toolbar-actions" id="lhExplorerToolbarActions"><button type="button" class="btn" data-action="expand">Expand all</button><button type="button" class="btn" data-action="collapse">Collapse all</button></div><div class="lh-explorer-filters"><input id="lhResourceSearch" type="search" placeholder="Search titles, descriptions and filenames…" aria-label="Search learning resources"><select id="lhCollectionFilter" aria-label="Filter by collection"><option value="">All collections</option>'+Object.entries(collectionMeta).sort((a,b)=>alpha(a[1].label,b[1].label)).map(([key,value])=>'<option value="'+esc(key)+'">'+esc(value.label)+'</option>').join("")+'</select><select id="lhStatusFilter" aria-label="Filter by approval status"><option value="">All statuses</option><option value="APPROVED">Approved</option><option value="PENDING">Pending review</option><option value="REJECTED">Rejected</option></select></div><div id="lhExplorerBreadcrumb" class="lh-breadcrumb" aria-live="polite">All learning resources</div><p id="lhExplorerEmpty" class="lh-empty" hidden>No resources match the selected filters.</p></section>';
    const explorerScript="";
    const scopeControl=master()&&space.data.school_id===null?'<div class="full"><label>Upload scope</label><select id="hubFileScope"><option value="school">This school only</option><option value="global">Global — all schools authorised for this learning space</option></select><p class="lh-muted">Global resources are owned by the Master Super Admin and can only be deleted by the Master Super Admin.</p></div>':"";
    const linkScopeControl=master()&&space.data.school_id===null?'<div class="full"><label>Link scope</label><select id="hubLinkScope"><option value="school">This school only</option><option value="global">Global — all schools authorised for this learning space</option></select><p class="lh-muted">Global links are owned by the Master Super Admin and can only be deleted by the Master Super Admin.</p></div>':"";
    const upload=canUpload?'<section class="lh-card"><h3>Upload learning material</h3><form onsubmit="uploadLearningSpaceFile(event,\''+esc(id)+'\',\''+esc(spaceId)+'\')"><div class="lh-form-grid">'+scopeControl+'<div><label>Resource title (optional)</label><input id="hubFileTitle" maxlength="180" placeholder="Leave blank to use the file name"></div><div><label>Learning collection</label><select id="hubFileCategory"><option value="GENERAL">📚 Learning Materials</option><option value="NOTES">📝 Study Notes</option><option value="WORKSHEET">✍️ Worksheets & Practice</option><option value="ASSIGNMENT">📋 Assignments</option><option value="EXAM">🎓 Examinations & Past Papers</option><option value="VIDEO">🎬 Video Lessons</option><option value="AUDIO">🎧 Audio Learning</option><option value="PODCAST">🎙️ Podcasts</option><option value="MAP">🗺️ Maps & Geographic Resources</option><option value="EXPERIMENT">🧪 Practical Experiments</option><option value="SIMULATION_GUIDE">🔬 Simulations & Virtual Labs</option><option value="PRESENTATION">📊 Presentations</option></select></div><div><label>Class (optional)</label><select id="hubFileClass">'+classOptions+'</select></div><div><label>Subject (optional)</label><select id="hubFileSubject">'+subjectOptions+'</select></div><div class="full"><label>Description (optional)</label><textarea id="hubFileDescription" rows="2" maxlength="2000"></textarea></div><div class="full"><label>Choose file *</label><input id="hubFile" type="file" required accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.odt,.ods,.odp,.rtf,.txt,.csv,.md,.mp3,.wav,.ogg,.m4a,.aac,.flac,.mp4,.webm,.mov,.avi,.mpeg,.jpg,.jpeg,.png,.webp,.gif"></div></div><p class="lh-muted">PDF, Word, Excel, PowerPoint, ODT/ODS/ODP, MP3, podcasts, audio, video, images, maps and experiment files. Maximum 500 MB per file. Uploads may require approval.</p><button class="btn primary">Upload resource</button></form></section>':"";
    const linkForm=canUpload?'<section class="lh-card"><h3>Add an online resource</h3><p>Link to a trusted virtual experiment, interactive map, educational video, podcast or reference. HTTPS links only.</p><form onsubmit="addLearningSpaceLink(event,\''+esc(id)+'\',\''+esc(spaceId)+'\')"><div class="lh-form-grid">'+linkScopeControl+'<div><label>Title</label><input id="hubLinkTitle" required maxlength="180"></div><div><label>Resource type (optional)</label><select id="hubLinkType"><option value="REFERENCE">Reference resource</option><option value="SIMULATION">Virtual simulation</option><option value="VIRTUAL_LAB">Virtual laboratory</option><option value="MAP">Interactive map</option><option value="VIDEO">Video lesson</option><option value="PODCAST">Podcast</option></select></div><div><label>Class (optional)</label><select id="hubLinkClass">'+classOptions+'</select></div><div><label>Subject (optional)</label><select id="hubLinkSubject">'+subjectOptions+'</select></div><div class="full"><label>HTTPS URL</label><input id="hubLinkUrl" type="url" placeholder="https://" pattern="https://.+" required></div><div class="full"><label>Description (optional)</label><textarea id="hubLinkDescription" rows="2"></textarea></div></div><button class="btn">Add online resource</button></form></section>':"";
    portalContent(space.data.name,"School learning workspace",'<div class="lh-hero"><div class="lh-icon">'+esc(space.data.icon||iconFor(space.data.space_type))+'</div><h2>'+esc(space.data.name)+'</h2><p>'+esc(space.data.description||"School learning space")+'</p></div>'+upload+linkForm+explorerToolbar+'<section class="lh-card"><h3>Academic content hierarchy</h3><p class="lh-muted">Education level → class / programme → subject / course → collection → resource. Select any heading to reveal its children.</p>'+(groupedSections||'<p class="lh-empty">No learning resources have been added yet.</p>')+'</section>'+explorerScript+'<button class="btn" onclick="openLearningSpacesPortal(\''+esc(id)+'\')">Back to learning spaces</button>');
    setupLearningResourceExplorer();
  }
  window.openLearningSpace=openSpace;

  window.uploadLearningSpaceFile=async(event,id,spaceId)=>{
    event.preventDefault();
    const file=$("hubFile")?.files?.[0];
    if(!file)return notify("Choose a file to upload.","err");
    if(file.size>500*1048576)return notify("The maximum file size is 500 MB.","err");
    const user=state().profile.id;
    let path=null;
    try{
      const space=await sb().from("global_learning_spaces").select("slug,school_id").eq("id",spaceId).single();
      if(space.error)throw space.error;
      if(!has("upload_content")||(!has("manage_learning_spaces")&&!has("manage_school_content")&&!has(spacePermission(space.data.slug))))throw new Error("Your Master Super Admin has not authorised uploads to this learning space.");
      const scope=master()&&space.data.school_id===null&&$("hubFileScope")?.value==="global"?"global":"school";
      if(scope==="global"&&!master())throw new Error("Only the Master Super Admin can publish global resources.");
      path=(scope==="global"?"global":id)+"/"+user+"/"+crypto.randomUUID()+"-"+file.name.replace(/[^a-zA-Z0-9._-]/g,"_");
      const up=await sb().storage.from("school-content").upload(path,file,{upsert:false,contentType:file.type||"application/octet-stream"});
      if(up.error)throw up.error;
      const subjectId=$("hubFileSubject").value||null;
      const subjectMeta=subjectId?await sb().from("subjects").select("class_id").eq("id",subjectId).maybeSingle():{data:null,error:null};
      if(subjectMeta.error)throw subjectMeta.error;
      if($("hubFileClass").value&&subjectMeta.data?.class_id&&$("hubFileClass").value!==subjectMeta.data.class_id)throw new Error("Choose a subject belonging to the selected class, or clear the class selection.");
      const selectedClassId=$("hubFileClass").value||subjectMeta.data?.class_id||null;
      const classMeta=selectedClassId?await sb().from("classes").select("level_id").eq("id",selectedClassId).maybeSingle():{data:null,error:null};
      if(classMeta.error)throw classMeta.error;
      const title=$("hubFileTitle").value.trim()||file.name.replace(/\.[^.]+$/,"").replace(/[_-]+/g," ");
      const publish=master()||has("publish_content");
      const saved=await sb().from("content_resources").insert({
        school_id:scope==="global"?null:id,uploaded_by:user,uploaded_by_master:master(),uploaded_by_name:state().profile.name||null,uploaded_by_email:state().profile.email||null,space_id:spaceId,title,
        description:$("hubFileDescription").value.trim()||null,category:$("hubFileCategory").value||"GENERAL",
        education_level_id:classMeta.data?.level_id||null,class_id:selectedClassId,subject_id:subjectId,
        file_name:file.name,storage_path:path,mime_type:file.type||"application/octet-stream",
        file_size:file.size,status:publish?"APPROVED":"PENDING",published_at:publish?new Date().toISOString():null
      });
      if(saved.error)throw saved.error;
      notify(scope==="global"?"Resource uploaded globally and published.":publish?"Resource uploaded and published.":"Resource submitted for approval.");
      await openSpace(id,spaceId);
    }catch(error){
      if(path)try{await sb().storage.from("school-content").remove([path]);}catch(cleanupError){console.warn("Resource upload cleanup failed:",cleanupError);}
      notify(error.message||"Upload failed.","err");
    }
  };

  window.addLearningSpaceLink=async(event,id,spaceId)=>{
    event.preventDefault();
    if(!has("upload_content"))return notify("Upload permission is required.","err");
    const url=$("hubLinkUrl").value.trim();
    if(!/^https:\/\//i.test(url))return notify("Only secure HTTPS links are accepted.","err");
    try{
      const space=await sb().from("global_learning_spaces").select("school_id").eq("id",spaceId).single();
      if(space.error)throw space.error;
      const scope=master()&&space.data.school_id===null&&$("hubLinkScope")?.value==="global"?"global":"school";
      if(scope==="global"&&!master())throw new Error("Only the Master Super Admin can publish global links.");
      const subjectId=$("hubLinkSubject").value||null;
      const subjectMeta=subjectId?await sb().from("subjects").select("class_id").eq("id",subjectId).maybeSingle():{data:null,error:null};
      if(subjectMeta.error)throw subjectMeta.error;
      if($("hubLinkClass").value&&subjectMeta.data?.class_id&&$("hubLinkClass").value!==subjectMeta.data.class_id)throw new Error("Choose a subject belonging to the selected class, or clear the class selection.");
      const selectedClassId=$("hubLinkClass").value||subjectMeta.data?.class_id||null;
      const classMeta=selectedClassId?await sb().from("classes").select("level_id").eq("id",selectedClassId).maybeSingle():{data:null,error:null};
      if(classMeta.error)throw classMeta.error;
      const publish=master()||has("publish_content");
      const {error}=await sb().from("learning_space_links").insert({
        school_id:scope==="global"?null:id,space_id:spaceId,created_by:state().profile.id,created_by_master:master(),created_by_name:state().profile.name||null,created_by_email:state().profile.email||null,title:$("hubLinkTitle").value.trim(),
        description:$("hubLinkDescription").value.trim()||null,url,link_type:$("hubLinkType").value||"REFERENCE",
        education_level_id:classMeta.data?.level_id||null,class_id:selectedClassId,subject_id:subjectId,
        status:publish?"APPROVED":"PENDING"
      });
      if(error)throw error;
      notify(scope==="global"?"Online resource added globally.":publish?"Online resource added.":"Online resource submitted for approval.");
      await openSpace(id,spaceId);
    }catch(error){notify(error.message||"Could not add online resource.","err");}
  };

  window.openLearningResource=async resourceId=>{
    try{
      let resourceQuery=sb().from("content_resources").select("storage_path,file_name,mime_type,title,is_enabled").eq("id",resourceId);if(!master()&&!has("view_uploaded_resources")&&!has("manage_school_content")&&!has("edit_uploaded_resources")&&!has("toggle_uploaded_resources")&&!has("delete_uploaded_resources"))resourceQuery=resourceQuery.eq("is_enabled",true);const r=await resourceQuery.single();if(r.error)throw r.error;
      const mime=r.data.mime_type||"";
      const [signed,downloadSigned]=await Promise.all([
        sb().storage.from("school-content").createSignedUrl(r.data.storage_path,600),
        sb().storage.from("school-content").createSignedUrl(r.data.storage_path,600,{download:r.data.file_name||true})
      ]);
      if(signed.error)throw signed.error;if(downloadSigned.error)throw downloadSigned.error;
      const url=signed.data.signedUrl,downloadUrl=downloadSigned.data.signedUrl;
      if(mime.startsWith("audio/"))modal('<h3>'+esc(r.data.title)+'</h3><audio controls autoplay src="'+esc(url)+'" style="width:100%"></audio><p><a href="'+esc(downloadUrl)+'" target="_blank" rel="noopener" download>Download file</a></p>');
      else if(mime.startsWith("video/"))modal('<h3>'+esc(r.data.title)+'</h3><video controls autoplay src="'+esc(url)+'" style="width:100%;max-height:65vh"></video><p><a href="'+esc(downloadUrl)+'" target="_blank" rel="noopener" download>Download file</a></p>');
      else modal('<h3>'+esc(r.data.title||r.data.file_name)+'</h3><p>Download the original uploaded file.</p><p><a class="btn primary" href="'+esc(downloadUrl)+'" download="'+esc(r.data.file_name||"learning-resource")+'" target="_blank" rel="noopener noreferrer">Download file</a> <a href="'+esc(url)+'" target="_blank" rel="noopener noreferrer">Open in new tab</a></p>');
    }catch(error){notify(error.message||"Could not open the resource.","err");}
  };
  window.reviewLearningResource=async(id,status,school,space)=>{
    if(!has("approve_content")&&!has("manage_school_content"))return notify("Your account cannot review resources.","err");
    const {error}=await sb().from("content_resources").update({status,reviewed_by:state().profile.id,reviewed_at:new Date().toISOString(),published_at:status==="APPROVED"?new Date().toISOString():null}).eq("id",id);
    if(error)return notify(error.message,"err");notify("Resource "+status.toLowerCase()+".");await openSpace(school,space);
  };
  window.deleteLearningResource=async(resourceId,school,space)=>{
    if(!canDeleteResources())return notify("Only an authorised administrator can delete learning resources.","err");
    if(!window.confirm("Permanently delete this uploaded resource? This cannot be undone."))return;
    try{
      const {data:row,error:readError}=await sb().from("content_resources").select("id,school_id,uploaded_by_master,storage_path").eq("id",resourceId).single();
      if(readError)throw readError;
      if(!master()&&(row.school_id!==school||row.uploaded_by_master))throw new Error("Only the Master Super Admin can delete global or Master-owned uploads.");
      const removed=await sb().storage.from("school-content").remove([row.storage_path]);
      if(removed.error)throw removed.error;
      const deleted=await sb().from("content_resources").delete().eq("id",resourceId);
      if(deleted.error)throw deleted.error;
      notify("Learning resource permanently deleted.");await openSpace(school,space);
    }catch(error){notify(error.message||"The resource could not be deleted.","err");}
  };
  window.deleteLearningLink=async(linkId,school,space)=>{
    if(!canDeleteResources())return notify("Only an authorised administrator can delete online resources.","err");
    if(!window.confirm("Permanently delete this online resource link? This cannot be undone."))return;
    try{
      const {data:row,error:readError}=await sb().from("learning_space_links").select("id,school_id,created_by_master").eq("id",linkId).single();
      if(readError)throw readError;
      if(!master()&&(row.school_id!==school||row.created_by_master))throw new Error("Only the Master Super Admin can delete global or Master-owned links.");
      const {error}=await sb().from("learning_space_links").delete().eq("id",linkId);
      if(error)throw error;
      notify("Online resource link permanently deleted.");await openSpace(school,space);
    }catch(error){notify(error.message||"The online resource could not be deleted.","err");}
  };

  window.reviewLearningLink=async(id,status,school,space)=>{
    if(!has("approve_content")&&!has("manage_school_content"))return notify("Your account cannot review resources.","err");
    const {error}=await sb().from("learning_space_links").update({status,reviewed_by:state().profile.id,updated_at:new Date().toISOString()}).eq("id",id);
    if(error)return notify(error.message,"err");notify("Online resource "+status.toLowerCase()+".");await openSpace(school,space);
  };

  function addToolbarButton(){
    const tools=$("adminTools");if(!tools||$("learningSpacesButton"))return;
    const button=document.createElement("button");button.id="learningSpacesButton";button.type="button";button.className="btn";button.textContent="🧪 Digital Learning Spaces";
    button.addEventListener("click",()=>openSpaces());tools.appendChild(button);
  }
  const originalPortal=window.openTenantManagementPortal;
  if(typeof originalPortal==="function")window.openTenantManagementPortal=async function(...args){const result=await originalPortal.apply(this,args);if(master())await appendMasterPanel();return result;};
  const originalBoot=window.bootUI;
  if(typeof originalBoot==="function")window.bootUI=function(...args){const result=originalBoot.apply(this,args);addToolbarButton();return result;};
  document.addEventListener("DOMContentLoaded",()=>{styles();addToolbarButton();},{once:true});
  window.openMasterSchoolControl=openMasterSchoolControl;window.openGlobalSpacesManager=openGlobalSpacesManager;
})();
