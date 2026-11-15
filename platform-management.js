/* Mboineki LMS — Master Super Admin Platform Management command centre.
   Central navigation for existing platform powers. This module does not duplicate
   backend authority or replace existing management workflows. */
(() => {
  "use strict";
  const app=()=>window.MboinekiLMS;
  const sb=()=>app()?.sb;
  const state=()=>app()?.state||{};
  const master=()=>state().profile?.platform_role==="MASTER_SUPER_ADMIN";
  const $=id=>document.getElementById(id);
  const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const notify=(message,type)=>window.toast?window.toast(message,type||"success"):window.alert(message);
  const openExisting=(name,...args)=>{
    if(!master())return notify("Only the Master Super Admin can open Platform Management.","err");
    const fn=window[name];
    if(typeof fn!=="function")return notify("This management module is not available yet: "+name,"err");
    return fn(...args);
  };
  const selectedSchool=()=>state().activeSchoolId||"";

  function styles(){
    if($("platformManagementStyles"))return;
    const style=document.createElement("style");style.id="platformManagementStyles";
    style.textContent=[
      ".pm-wrap{display:grid;gap:18px;color:var(--text,#e8eef7)}",
      ".pm-hero{padding:24px;border-radius:17px;background:linear-gradient(125deg,#102b4b,#183d62 58%,#174c5a);border:1px solid #37617f;color:#f5f9ff}",
      ".pm-hero h2{font-size:24px;margin:0 0 7px}.pm-hero p{max-width:850px;color:#d0dfef;line-height:1.55;margin:0}",
      ".pm-hero .pm-meta{display:flex;gap:8px;flex-wrap:wrap;margin-top:15px}",
      ".pm-chip{font-size:11px;padding:6px 10px;border-radius:30px;background:#ffffff18;border:1px solid #ffffff30}",
      ".pm-section{display:grid;gap:10px}.pm-section-head h3{margin:0;font-size:16px}.pm-section-head p{margin:4px 0 0;color:var(--muted,#9aabc1);font-size:12px}",
      ".pm-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(235px,1fr));gap:12px}",
      ".pm-card{border:1px solid var(--border,#2b3c55);background:var(--panel,#101d30);border-radius:13px;padding:15px;display:flex;flex-direction:column;gap:9px;min-height:150px}",
      ".pm-card .pm-icon{font-size:25px}.pm-card h4{margin:0;font-size:14px}.pm-card p{margin:0;color:var(--muted,#9aabc1);font-size:12px;line-height:1.5;flex:1}",
      ".pm-card .btn{align-self:flex-start}.pm-school-select{display:grid;grid-template-columns:minmax(220px,1fr) auto;gap:10px;align-items:end;padding:14px;border:1px solid var(--border,#2b3c55);border-radius:12px;background:var(--panel,#101d30)}",
      ".pm-school-select label{display:block;font-size:12px;margin-bottom:6px;color:var(--muted,#9aabc1)}.pm-school-select select{width:100%;min-height:40px}",
      ".pm-footer{display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end}",
      "@media(max-width:600px){.pm-school-select{grid-template-columns:1fr}.pm-hero h2{font-size:20px}}"
    ].join("");
    document.head.appendChild(style);
  }

  async function render(){
    if(!master())return notify("Only the Master Super Admin can access the platform command centre.","err");
    styles();
    let schools=[];
    try{
      const result=await sb().from("schools").select("id,name,status").order("name",{ascending:true});
      if(result.error)throw result.error;
      schools=result.data||[];
    }catch(error){return notify("Could not load school workspaces: "+(error.message||"Unknown error"),"err");}
    const active=schools.find(s=>s.id===selectedSchool())||schools[0];
    if(active)state().activeSchoolId=active.id;
    let academicEnabled=false;
    if(active){try{const access=await sb().from("school_academic_centre_access").select("enabled").eq("school_id",active.id).maybeSingle();if(access.error)throw access.error;academicEnabled=access.data?.enabled===true;}catch(error){console.warn("Academic Centre grant table unavailable; apply migration 0007:",error.message);}}
    const options=schools.map(s=>'<option value="'+esc(s.id)+'" '+(active?.id===s.id?"selected":"")+'>'+esc(s.name)+' · '+esc(s.status)+'</option>').join("");
    const schoolSelect='<section class="pm-school-select"><div><label for="pmSchoolSelect">Active school workspace</label><select id="pmSchoolSelect">'+(options||'<option value="">No schools registered</option>')+'</select></div><button class="btn" type="button" id="pmRefresh">Refresh workspace list</button></section>';
    const card=(icon,title,desc,label,fn,args="")=>'<article class="pm-card"><div class="pm-icon">'+icon+'</div><h4>'+title+'</h4><p>'+desc+'</p><button class="btn primary" type="button" onclick="'+(fn==="openExisting"?"window.openPlatformManagementAction":fn)+'('+args+')">'+label+'</button></article>';
    const body='<div class="pm-wrap">'+
      '<header class="pm-hero"><h2>🛡️ Master Super Admin · Platform Management</h2><p>One central command centre for the entire Mboineki LMS platform. Each management area has one clear responsibility: school and account administration, platform settings, global learning spaces, school-specific authorisation, school resources, or curriculum. Avoid duplicate entry points; each area uses its existing secure management and school-authorisation workflow.</p><div class="pm-meta"><span class="pm-chip">Platform-wide authority</span><span class="pm-chip">'+schools.length+' school workspace(s)</span><span class="pm-chip">Master Super Admin access</span></div></header>'+
      schoolSelect+
      '<section class="pm-section"><div class="pm-section-head"><h3>🎓 Academic Centre access for selected school</h3><p>The Academic Centre is disabled for every school by default. Only the Master Super Admin can grant or revoke access. School portal menus appear only after this grant and the relevant user permissions are in place.</p></div><div class="pm-card" style="display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap"><div><h4>'+(active?esc(active.name):"No school selected")+'</h4><p>'+(academicEnabled?'<span class="pm-chip">Enabled for this school</span>':'<span class="pm-chip">Not enabled</span>')+'</p></div><button class="btn '+(academicEnabled?"danger":"success")+'" type="button" '+(!active?"disabled":"")+' onclick="window.setAcademicCentreAccess('+(academicEnabled?"false":"true")+')">'+(academicEnabled?"Revoke Academic Centre":"Grant Academic Centre")+'</button></div></section>'+
      '<section class="pm-section"><div class="pm-section-head"><h3>🏛️ Platform governance & security</h3><p>Manage school registration, administrator appointments, user accounts, account status and administrator permissions together in one dedicated administration workspace.</p></div><div class="pm-grid">'+
      card("🏫","Schools, accounts & appointments","Register schools, appoint school administrators, create accounts, set temporary passwords, suspend accounts and manage access.","Manage schools and accounts","openExisting","'openTenantManagementPortal','overview'")+
      card("⚙️","Platform settings","Control platform-wide configuration, registration, platform behaviour and account-level defaults.","Platform settings","openExisting","'openPlatformSettings'")+
      '</div></section>'+
      '<section class="pm-section"><div class="pm-section-head"><h3>🧪 Laboratories, libraries & school dashboards</h3><p>This area manages learning spaces only. Create global spaces here, then authorise each school separately in its school workspace.</p></div><div class="pm-grid">'+
      card("🌐","Global labs, libraries & departments","Create, alphabetise, activate or disable global learning spaces such as Digital Library, Digital Science Laboratory, Geography Laboratory, Podcast Studio and future departments.","Manage global learning spaces","openExisting","'openGlobalSpacesManager'")+
      card("🧭","School dashboard & feature authorisation","Enable or disable a school dashboard, configure its welcome content and choose which global learning spaces that school may access.","Manage selected school","openExisting","'openMasterSchoolControl', '"+(active?.id||"")+"'")+
      card("📚","School digital library & resources","Open the selected school's resource collection, review uploads and manage learning materials.","Manage school library","openExisting","'openSchoolContentLibrary'")+
      card("🏛️","Preview school learning spaces","Open the selected school's authorised laboratories, library and departments as they appear to that school.","Preview school spaces","openExisting","'openLearningSpacesPortal', '"+(active?.id||"")+"'")+
      '</div></section>'+
      '<section class="pm-section"><div class="pm-section-head"><h3>📘 Curriculum & learning content</h3><p>Curriculum tools manage the shared subject structure; school resources and administrator permissions remain in their own management areas.</p></div><div class="pm-grid">'+
      card("📚","Curriculum management","Manage curriculum classes, subjects and learning content using the existing curriculum manager.","Open curriculum manager","openExisting","'openManager'")+
      card("🗂️","Subjects, topics & subtopics","Manage the global subject hierarchy. New and existing subject structures remain centrally controlled.","Manage subject hierarchy","openExisting","'openSubjectHierarchyManager'")+
      '</div></section>'+
      '<section class="pm-section"><div class="pm-section-head"><h3>🎓 Academic calendar, teaching & examinations</h3><p>Create shared academic programmes and examinations, then allow each school to receive, schedule and deliver them independently.</p></div><div class="pm-grid">'+
      card("🗓️","Global terms & academic weeks","Create and publish academic terms with structured weekly divisions and nested learning activities.","Open Academic Centre","openExisting","'openAcademicCentre','terms'")+
      card("📝","Global examinations & results","Create shared online assessments, assign schools, configure automatic grading and manage official reports, pass-slips, certificates and signatures.","Manage assessments","openExisting","'openAcademicCentre','assessments'")+
      '</div></section>'+
      '<div class="pm-footer"><button class="btn" type="button" onclick="closeModal()">Close command centre</button></div>'+
      '</div>';
    if(typeof window.openModalContent!=="function")return notify("The LMS modal interface is not available.","err");
    window.openModalContent(body);
    $("pmSchoolSelect")?.addEventListener("change",e=>{state().activeSchoolId=e.target.value;render();});
    $("pmRefresh")?.addEventListener("click",()=>render());
  }

  window.setAcademicCentreAccess=async enabled=>{
    if(!master())return notify("Only the Master Super Admin can grant Academic Centre access.","err");
    const schoolId=selectedSchool();if(!schoolId)return notify("Select a school first.","err");
    try{
      const payload={school_id:schoolId,enabled:!!enabled,updated_at:new Date().toISOString()};
      if(enabled){payload.granted_by=state().profile?.id||null;payload.granted_at=new Date().toISOString();}
      const {error}=await sb().from("school_academic_centre_access").upsert(payload,{onConflict:"school_id"});
      if(error)throw error;
      notify(enabled?"Academic Centre granted to the selected school.":"Academic Centre access revoked for the selected school.");
      await render();
    }catch(error){notify("Could not update Academic Centre access: "+(error.message||"Apply migration 0007 first."),"err");}
  };

  function installButton(){
    const tools=$("adminTools");
    if(!tools||!master())return;
    let button=$("platformManagementButton");
    if(!button){
      button=document.createElement("button");
      button.id="platformManagementButton";
      button.type="button";
      button.className="btn primary";
      button.textContent="🛡️ Platform Management";
      tools.insertBefore(button,tools.firstChild);
    }
    button.onclick=()=>render();
    button.classList.remove("hidden");
    ["tenantPortalButton","schoolContentButton","learningSpacesButton","platformSettingsBtn","userManagementBtn","curriculumManagerButton"].forEach(id=>$(id)?.classList.add("hidden"));
  }

  const oldApply=window.applyPermissionsToUI;
  window.applyPermissionsToUI=function(...args){
    if(typeof oldApply==="function")oldApply.apply(this,args);
    const button=$("platformManagementButton");
    if(button)button.classList.toggle("hidden",!master());
    if(master())["tenantPortalButton","schoolContentButton","learningSpacesButton","platformSettingsBtn","userManagementBtn","curriculumManagerButton"].forEach(id=>$(id)?.classList.add("hidden"));
    installButton();
  };
  const oldBoot=window.bootUI;
  window.bootUI=function(...args){
    const result=typeof oldBoot==="function"?oldBoot.apply(this,args):undefined;
    installButton();
    return result;
  };
  document.addEventListener("DOMContentLoaded",installButton,{once:true});
  window.openPlatformManagementAction=(name,...args)=>openExisting(name,...args);
  window.openPlatformManagementConsole=render;
})();