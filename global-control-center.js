/* Mboineki LMS Global Control Center — detailed module catalogue, institution controls,
   and secure Master Super Admin account permission manager. */
(() => {
  "use strict";
  const GROUPS = [
    ["Institution & platform management",[
      ["institutions","Institutions & school profiles","Institution creation, status, profile, school nature, tenant boundaries"],
      ["institution_dashboard","Institution dashboard","Dashboard widgets, overview, quick actions"],
      ["institution_settings","Institution settings","School details, settings and local configuration"],
      ["academic_structure","Academic structure","Levels, classes, streams, subjects and curriculum hierarchy"],
      ["academic_terms","Academic terms & calendars","Term dates, calendar and academic-year configuration"],
      ["weekly_plans","Weekly plans & learning content","Weekly content, plans, publishing and schedules"]
    ]],
    ["Accounts & access administration",[
      ["account_creation","Account creation","Learner, teacher, tutor and administrator account creation"],
      ["learner_admission","Learner admission","Admission and learner registration workflows"],
      ["learner_profiles","Learner profiles","Learner account data, profile details and lifecycle management"],
      ["teacher_profiles","Teacher & tutor profiles","Staff accounts, teacher management and tutor permissions"],
      ["account_status","Account status controls","Activation, suspension, disabling and restoring accounts"],
      ["account_passwords","Account passwords","Temporary password setting and password reset administration"],
      ["account_permissions","Account permissions","Assign account capabilities; Master Super Admin remains the sole delegator"],
      ["learner_content_access","Learner content access","Grant and revoke lesson access to individual learners"]
    ]],
    ["Curriculum, lesson authoring & publishing",[
      ["curriculum_view","View curriculum","Browse curriculum hierarchy and course structure"],
      ["lesson_view","View lessons","Access free lesson content"],
      ["paid_lesson_view","Access paid lessons","View premium lesson content when access is granted"],
      ["lesson_create","Create lessons","Create lesson records and content"],
      ["lesson_edit","Edit lessons","Update existing lessons"],
      ["lesson_delete","Delete lessons","Delete lessons and associated content"],
      ["lesson_uploads","Upload learning content","Upload files, images, documents and lesson resources"],
      ["lesson_own_edit","Edit own uploads","Edit resources created by the account"],
      ["lesson_own_delete","Delete own uploads","Delete own uploaded resources"],
      ["lesson_publish","Publish learning content","Publish uploaded resources or lessons"],
      ["lesson_review","Approve teacher content","Approve or reject teacher uploads"],
      ["lesson_manage_all","Manage all school content","Administer institution-wide learning resources"]
    ]],
    ["Assessments, grading & academic records",[
      ["assessment_scheduling","Assessment scheduling","Create and manage assessment schedules"],
      ["assessment_rubrics","Assessment rubrics","Manage rubrics and assessment setup"],
      ["assessment_results_view","View academic results","Access learner results and academic records"],
      ["assessment_grading","Grade assessments","Enter and manage marks and grades"],
      ["result_reports","Generate academic records","Generate result sheets, reports and academic summaries"],
      ["official_signatures","Digital signatures","Manage official report signatures and signatory information"],
      ["checklist_templates_edit","Checklist Studio — edit templates","Edit saved assessment templates"],
      ["checklist_templates_delete","Checklist Studio — delete templates","Delete saved assessment templates"],
      ["checklist_records_edit","Checklist Studio — edit learner records","Edit saved observation and learner checklist records"],
      ["checklist_records_delete","Checklist Studio — delete learner records","Delete saved observation and learner checklist records"],
      ["checklist_print","Checklist Studio — printing","Print learner checklists, reports and master summaries"]
    ]],
    ["Reporting, analytics & audit",[
      ["reports_school","School reports","Institution-wide academic and administrative reports"],
      ["reports_learner","Learner reports","Individual learner summaries, progress and print reports"],
      ["reports_export","Export reports","Download/export report data where supported"],
      ["activity_logs_view","View activity logs","View management activity and audit trails"],
      ["activity_logs_clear","Clear activity logs","Clear management logs where authorized"]
    ]],
    ["Learning spaces, libraries & labs",[
      ["spaces_view","View learning spaces","View approved departments, labs and learning spaces"],
      ["spaces_manage","Manage learning spaces","Manage institution spaces and departmental areas"],
      ["digital_library","Digital Library","Books, documents, resource catalogues and library uploads"],
      ["science_lab","Digital Science Laboratory","Science laboratory tools, learning content and activities"],
      ["geography_lab","Geography Laboratory","Geography tools, map resources and activities"],
      ["podcast_studio","Podcast Studio","Audio resources, recordings and studio workflows"],
      ["department_spaces","Other departments","Department-specific learning and resource areas"]
    ]],
    ["Live learning & classroom collaboration",[
      ["live_studio","Live Studio","Live sessions and broadcasts"],
      ["classroom_chat","Classroom chat","Messaging and classroom discussion"],
      ["classroom_camera","Camera access","Video capture for supported sessions"],
      ["classroom_microphone","Microphone access","Audio capture for supported sessions"],
      ["classroom_screen","Screen sharing","Screen sharing in supported sessions"],
      ["classroom_whiteboard","Whiteboard","Interactive classroom whiteboard"],
      ["platform_share","Share platform links","Share platform lessons and resources"]
    ]],
    ["Platform communication & configuration",[
      ["notifications","Notifications","Platform notifications and alerts"],
      ["password_self_service","Change own password","Self-service password change"],
      ["public_pages","Institution public pages / CMS","Institution pages, public information and page management"],
      ["platform_settings","Platform settings","Global platform settings and administrative configuration"],
      ["payments","Payments & premium access","Payment-related access, premium features and subscriptions"]
    ]]
  ];
  const TYPES=[["enabled_primary","Primary"],["enabled_secondary","Secondary"],["enabled_college","College"],["enabled_university","University"]];
  let gccSchools=[];
  const PERMISSION_GROUPS=[
    ["Learners & accounts",[["admit_learners","Admit learners"],["manage_learners","Manage learners"],["manage_account_passwords","Set/reset learner or staff passwords"],["manage_teachers","Manage teachers and tutors"],["grant_content_access","Grant learner content access"]]],
    ["Uploaded resources administration",[["view_uploaded_resources","View uploaded resources and uploader history"],["edit_uploaded_resources","Edit school resource details"],["toggle_uploaded_resources","Enable or disable school resources"],["delete_uploaded_resources","Permanently delete school resources"]]],
    ["Curriculum & lessons",[["viewCurriculum","View curriculum"],["viewLessons","View lessons"],["viewPaidLessons","View paid lessons"],["createLessons","Create lessons"],["editLessons","Edit lessons"],["deleteLessons","Delete lessons"],["manage_content","Manage school lessons"],["upload_content","Upload learning resources"],["edit_own_content","Edit own uploaded resources"],["delete_own_content","Delete own uploaded resources"],["publish_content","Publish own content"],["approve_content","Approve/reject teacher content"],["manage_school_content","Manage all school content"]]],
    ["Academic administration",[["manage_academic_terms","Manage academic terms"],["manage_weekly_content","Manage weekly learning content"],["manage_assessments","Manage assessments and rubrics"],["view_academic_results","View academic results"],["manage_results","Grade assessments and generate academic records"],["manage_signatures","Manage digital signatures"]]],
    ["Checklist Studio",[["manage_checklist_assessments","Edit saved assessment templates"],["delete_checklist_assessments","Delete saved assessment templates"],["edit_checklist_records","Edit learner checklist records"],["delete_checklist_records","Delete learner checklist records"]]],
    ["Learning spaces",[["view_school_spaces","View authorised learning spaces"],["manage_learning_spaces","Manage learning spaces"],["manage_space_digital_library","Manage Digital Library"],["manage_space_science_lab","Manage Science Lab"],["manage_space_geography_lab","Manage Geography Lab"],["manage_space_podcast_studio","Manage Podcast Studio"],["manage_space_other_departments","Manage other departments"]]],
    ["Live & collaboration",[["liveStudio","Use Live Studio"],["camera","Use camera"],["microphone","Use microphone"],["screen","Share screen"],["chat","Use classroom chat"],["whiteboard","Use classroom whiteboard"],["sharePlatform","Share platform links"]]],
    ["Reports & platform",[["view_reports","View school reports"],["manage_activity_logs","Clear school activity logs"],["viewDashboard","View school dashboard"],["manage_school_settings","Manage school settings"],["changePassword","Change own password"],["viewNotifications","View notifications"]]]
  ];
  const esc=s=>String(s??"").replace(/[&<>"']/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]));
  const master=()=>window.MboinekiLMS?.state?.profile?.platform_role==="MASTER_SUPER_ADMIN";
  const client=()=>window.MboinekiLMS?.sb;
  const invoke=async(action,payload={})=>{const {data,error}=await client().functions.invoke("tenant-admin",{body:{action,...payload}});if(error){let message=error.message||"Secure account service error";try{const details=await error.context?.clone?.().json?.();if(details?.error)message=details.error}catch{}throw new Error(message)}if(data?.error)throw new Error(data.error);return data||{}};
  function ensureButton(){
    if(!master())return;
    const profile=document.querySelector(".sidebar .profile");
    if(!profile||document.getElementById("globalControlCenterBtn"))return;
    const button=document.createElement("button");button.id="globalControlCenterBtn";button.className="btn primary";button.style.cssText="width:100%;margin:10px 0 2px";
    button.textContent="🌐 Global Control Center";button.onclick=openCenter;profile.appendChild(button);
  }
  function openCenter(){
    if(!master())return;
    let overlay=document.getElementById("gccOverlay");
    if(!overlay){
      overlay=document.createElement("div");overlay.id="gccOverlay";overlay.style.cssText="position:fixed;z-index:10000;inset:0;background:#080511eF;display:flex;justify-content:center;align-items:center;padding:12px";
      overlay.innerHTML='<section style="width:min(1320px,100%);height:min(94vh,100%);overflow:auto;background:var(--surface,#211432);color:var(--text,#f7f9fc);border:1px solid var(--line,#49345f);border-radius:14px;padding:clamp(12px,2vw,24px)"><header style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap"><div><h2 style="margin:0">🌐 Global Control Center</h2><p class="muted" style="margin:4px 0">Master Super Admin · Feature availability, granular account powers and institution configuration</p></div><button class="btn" id="gccClose">Close</button></header><nav style="display:flex;gap:8px;flex-wrap:wrap;margin:14px 0"><button class="btn primary" data-gcc-tab="features">Feature controls</button><button class="btn" data-gcc-tab="accounts">Manage accounts</button><button class="btn" data-gcc-tab="resources">Uploaded resources</button><button class="btn" data-gcc-tab="activity">Activity history</button><button class="btn" data-gcc-tab="history">History delegation</button><button class="btn" data-gcc-tab="overview">Overview & guidance</button></nav><div id="gccStatus" class="notice" style="margin-bottom:12px">Changes are available only to Master Super Admin. Feature settings do not bypass institution data isolation.</div><div id="gccContent"></div></section>';
      document.body.appendChild(overlay);
      overlay.querySelector("#gccClose").onclick=()=>overlay.remove();
      overlay.querySelectorAll("[data-gcc-tab]").forEach(btn=>btn.onclick=()=>{overlay.querySelectorAll("[data-gcc-tab]").forEach(b=>b.classList.remove("primary"));btn.classList.add("primary");({features:featuresView,accounts:accountsView,resources:()=>window.openUploadedResourceManager?.({global:true}),activity:activityHistoryView,history:historyDelegationView,overview:overviewView})[btn.dataset.gccTab]()});
      overlay.addEventListener("click",ev=>{if(ev.target===overlay)overlay.remove()});
    }
    featuresView();
  }
  const status=(msg,ok=false)=>{const el=document.getElementById("gccStatus");if(el){el.textContent=msg;el.style.borderColor=ok?"#10b981":"var(--line,#49345f)"}};
  async function featuresView(){
    const content=document.getElementById("gccContent");if(!content)return;
    content.innerHTML="<p>Loading detailed catalogue…</p>";
    try{
      const {data,error}=await client().from("lms_global_feature_settings").select("*");if(error)throw error;
      const saved=new Map((data||[]).map(r=>[r.feature_key,r]));
      content.innerHTML='<p class="muted">Each feature is individually configurable by institution type. Toggle specific items—not broad module groups.</p><div style="display:flex;gap:8px;flex-wrap:wrap;margin:8px 0"><button class="btn" id="gccEnableAll">Enable all</button><button class="btn" id="gccDisableAll">Disable all</button><button class="btn" id="gccSaveFeatures">Save changes</button></div><div id="gccFeatureGroups"></div>';
      const groups=content.querySelector("#gccFeatureGroups");
      groups.innerHTML=GROUPS.map(([group,features])=>'<details open style="border:1px solid var(--line,#49345f);border-radius:10px;margin:8px 0"><summary style="padding:12px;cursor:pointer;font-weight:700">'+esc(group)+' <span class="muted">('+features.length+' controls)</span></summary><div style="overflow:auto"><table style="width:100%;border-collapse:collapse;min-width:760px"><thead><tr><th style="text-align:left;padding:8px">Individual feature</th><th style="text-align:left;padding:8px">Purpose</th>'+TYPES.map(([f,l])=>'<th style="text-align:center;padding:8px">'+l+'</th>').join("")+'</tr></thead><tbody>'+features.map(([key,name,desc])=>{const row=saved.get(key)||{};return '<tr style="border-top:1px solid var(--line,#49345f)"><td style="padding:8px;font-weight:600">'+esc(name)+'</td><td style="padding:8px;min-width:240px;color:var(--muted,#c2b3d2)">'+esc(desc)+'</td>'+TYPES.map(([field,label])=>'<td style="padding:8px;text-align:center"><input type="checkbox" data-gcc-feature="'+key+'" data-gcc-type="'+field+'" '+((row[field]??true)?'checked':'')+' aria-label="'+esc(name+' - '+label)+'"></td>').join("")+'</tr>'}).join("")+'</tbody></table></div></details>').join("");
      content.querySelector("#gccEnableAll").onclick=()=>content.querySelectorAll("[data-gcc-feature]").forEach(x=>x.checked=true);
      content.querySelector("#gccDisableAll").onclick=()=>content.querySelectorAll("[data-gcc-feature]").forEach(x=>x.checked=false);
      content.querySelector("#gccSaveFeatures").onclick=saveFeatures;
    }catch(e){content.innerHTML='<p class="danger-text">Failed to load settings. SQL migration must be installed. Details: '+esc(e.message)+'</p>'}
  }
  async function saveFeatures(){
    if(!master())return;
    const content=document.getElementById("gccContent"),profile=window.MboinekiLMS.state.profile;
    const rows=GROUPS.flatMap(([g,features])=>features.map(([key,name,desc])=>{
      const row={feature_key:key,feature_name:name,description:desc,updated_by:profile.id,updated_at:new Date().toISOString()};
      TYPES.forEach(([field])=>row[field]=!!content.querySelector('[data-gcc-feature="'+key+'"][data-gcc-type="'+field+'"]')?.checked);
      return row;
    }));
    try{const {error}=await client().from("lms_global_feature_settings").upsert(rows,{onConflict:"feature_key"});if(error)throw error;status("Detailed feature availability saved.",true)}
    catch(e){status("Save failed: "+e.message);alert("Could not save: "+e.message)}
  }
  async function accountsView(){
    const content=document.getElementById("gccContent");if(!content)return;
    content.innerHTML='<p>Loading accounts using secure Master Super Admin service…</p>';
    try{
      const {accounts}=await invoke("list_platform_accounts");
      const schoolResult=await client().from("schools").select("id,name,status").order("name");gccSchools=schoolResult.error?[]:(schoolResult.data||[]);
      content.innerHTML='<p class="muted">Manage account roles and individual permissions. Role changes are server-validated and audited. The Master Super Admin account is protected.</p><div style="display:flex;gap:8px;flex-wrap:wrap;margin:8px 0"><input id="gccSearch" placeholder="Search name, email, role, institution or status" style="flex:1;min-width:220px"><button class="btn" id="gccRefresh">Refresh list</button></div><div id="gccAccountList" style="max-height:68vh;overflow:auto"></div>';
      const render=q=>{
        const list=content.querySelector("#gccAccountList"),search=String(q||"").trim().toLowerCase();
        const filtered=(accounts||[]).filter(a=>[a.name,a.email,a.role,a.platform_role,a.school_id,a.status].some(x=>String(x||"").toLowerCase().includes(search)));
        list.innerHTML=filtered.map(a=>'<article style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;border:1px solid var(--line,#49345f);border-radius:9px;padding:10px;margin:6px 0"><div style="flex:1;min-width:200px"><strong>'+esc(a.name||"(Unnamed)")+'</strong><div class="muted small">'+esc(a.email||"No email")+' · LMS role: '+esc(a.role||"—")+' · Platform role: '+esc(a.platform_role||"MEMBER")+' · '+esc(a.status||"")+'</div><small class="muted">Institution: '+esc(a.school_id||"None")+(a.platform_role==="MASTER_SUPER_ADMIN"?" · Protected platform owner":"")+"</small></div>"+(a.platform_role==="MASTER_SUPER_ADMIN"?"<span class=\"muted\">Protected account</span>":'<button class="btn primary" data-gcc-account="'+esc(a.id)+'">Manage role & permissions</button>')+"</article>").join("")||'<p class="muted">No matching accounts.</p>';
        list.querySelectorAll("[data-gcc-account]").forEach(btn=>btn.onclick=()=>accountEditor(filtered.find(a=>a.id===btn.dataset.gccAccount)));
      };
      content.querySelector("#gccSearch").oninput=e=>render(e.target.value);
      content.querySelector("#gccRefresh").onclick=accountsView;render("");
    }catch(e){content.innerHTML='<p class="danger-text">Account list failed: '+esc(e.message)+'<br>Verify the Edge Function is deployed and Master Super Admin account is active.</p>'}
  }
  async function activityHistoryView(){
    const content=document.getElementById("gccContent");if(!content||!master())return;
    content.innerHTML='<p>Loading platform activity history…</p>';
    try{
      const db=client();
      const [{data:schools,error:schoolError},{data:rows,error:logError}]=await Promise.all([
        db.from("schools").select("id,name,status").order("name"),
        db.from("tenant_audit_logs").select("id,school_id,actor_id,action,target_id,details,created_at").order("created_at",{ascending:false}).limit(100)
      ]);
      if(schoolError)throw schoolError;
      if(logError)throw logError;
      const available=(schools||[]).filter(s=>String(s.status||"").toUpperCase()!=="DELETED");
      const schoolName=new Map((schools||[]).map(s=>[s.id,s.name]));
      content.innerHTML='<div style="display:flex;justify-content:space-between;gap:12px;align-items:flex-start;flex-wrap:wrap"><div><h3>Management activity history</h3><p class="muted">Review recent platform and school-management events. Clearing removes only entries in the management activity log. A protected clearing-event record is retained separately.</p></div><button class="btn" id="gccActivityRefresh">Refresh</button></div><div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:12px 0"><label for="gccActivitySchool">School scope</label><select id="gccActivitySchool" style="min-width:240px;flex:1"><option value="">All schools / platform-wide</option>'+available.map(s=>'<option value="'+esc(s.id)+'">'+esc(s.name)+'</option>').join("")+'</select><button class="btn warn" id="gccClearSchool" type="button">Clear selected school</button><button class="btn danger" id="gccClearAll" type="button">Clear all platform history</button></div><p class="small muted" id="gccActivityCount"></p><div id="gccActivityRows" style="max-height:58vh;overflow:auto"></div><p class="small muted">Protected records of clearing operations are retained for accountability. Academic, learner, assessment, financial, subscription, payment and school records are not affected.</p>';
      const select=content.querySelector("#gccActivitySchool");
      const list=content.querySelector("#gccActivityRows");
      const render=()=>{
        const selected=select.value;
        const filtered=(rows||[]).filter(row=>!selected||row.school_id===selected);
        content.querySelector("#gccActivityCount").textContent="Showing "+filtered.length+" of "+(rows||[]).length+" recent management events (maximum 100 loaded).";
        list.innerHTML=filtered.map(row=>'<article style="border:1px solid var(--line,#49345f);border-radius:9px;padding:10px;margin:7px 0"><div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap"><strong>'+esc(row.action||"Management event")+'</strong><small class="muted">'+esc(new Date(row.created_at).toLocaleString())+'</small></div><div class="muted small">'+esc(schoolName.get(row.school_id)||"Platform-level event")+' · Actor: '+esc(row.actor_id||"System")+'</div><div class="small" style="margin-top:5px;overflow-wrap:anywhere">'+esc(JSON.stringify(row.details||{}))+'</div></article>').join("")||'<p class="muted">No activity entries exist for this scope.</p>';
        content.querySelector("#gccClearSchool").disabled=!selected;
      };
      const clear=async schoolId=>{
        const label=schoolId?(schoolName.get(schoolId)||"selected school"):"all platform";
        if(!window.confirm("Permanently clear "+label+" management activity history? Only tenant_audit_logs entries in this scope will be removed. All academic, learner, financial, subscription, payment and other LMS records remain untouched. A protected clearing record will be retained."))return;
        const buttons=[content.querySelector("#gccClearSchool"),content.querySelector("#gccClearAll")];
        buttons.forEach(b=>b.disabled=true);
        try{
          const result=await invoke("clear_management_activity_logs",{school_id:schoolId||null});
          status("Cleared "+Number(result.deleted_count||0)+" management activity entr"+(Number(result.deleted_count||0)===1?"y.":"ies."),true);
          await activityHistoryView();
        }catch(e){
          status("Could not clear activity history: "+e.message);
          alert("Activity history was not cleared: "+e.message);
          buttons.forEach(b=>b.disabled=false);
        }
      };
      select.onchange=render;
      content.querySelector("#gccActivityRefresh").onclick=activityHistoryView;
      content.querySelector("#gccClearSchool").onclick=()=>clear(select.value);
      content.querySelector("#gccClearAll").onclick=()=>clear(null);
      render();
    }catch(e){content.innerHTML='<p class="danger-text">Could not load activity history: '+esc(e.message)+'</p>'}
  }
  async function historyDelegationView(){
    const content=document.getElementById("gccContent");if(!content||!master())return;
    content.innerHTML='<p>Loading school administrator permissions…</p>';
    try{
      const {accounts}=await invoke("list_platform_accounts");
      const admins=(accounts||[]).filter(a=>a.platform_role==="SCHOOL_ADMIN"&&String(a.role||"").toUpperCase()==="ADMIN");
      content.innerHTML='<div style="display:flex;justify-content:space-between;gap:12px;align-items:center;flex-wrap:wrap"><div><h3>History clearing delegation</h3><p class="muted">Grant or revoke permission for individual school administrators. Delegates can clear activity history for their own active institution only. They cannot clear platform-wide history or delegate this permission.</p></div><button class="btn" id="gccHistoryRefresh">Refresh</button></div><div style="display:flex;gap:8px;flex-wrap:wrap;margin:10px 0"><input id="gccHistorySearch" placeholder="Search administrator, email or institution" style="flex:1;min-width:220px"><span class="muted" id="gccHistoryCount"></span></div><div id="gccHistoryAdmins" style="max-height:68vh;overflow:auto"></div>';
      const list=content.querySelector("#gccHistoryAdmins");
      const render=q=>{
        const term=String(q||"").trim().toLowerCase();
        const filtered=admins.filter(a=>[a.name,a.email,a.school_id,a.status].some(v=>String(v||"").toLowerCase().includes(term)));
        content.querySelector("#gccHistoryCount").textContent=filtered.length+" of "+admins.length+" school administrators";
        list.innerHTML=filtered.map(a=>{
          const granted=a.permissions?.manage_activity_logs===true;
          return '<article style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;border:1px solid var(--line,#49345f);border-radius:9px;padding:12px;margin:7px 0"><div style="flex:1;min-width:220px"><strong>'+esc(a.name||"(Unnamed administrator)")+'</strong><div class="muted small">'+esc(a.email||"No email")+' · '+esc(a.status||"")+'</div><small class="muted">Institution: '+esc(a.school_id||"Not assigned")+'</small><div class="small" style="margin-top:5px;color:'+(granted?"#10b981":"var(--muted,#c2b3d2)")+'">'+(granted?"History clearing is enabled":"History clearing is not delegated")+'</div></div><label style="display:flex;align-items:center;gap:8px;font-weight:600"><input type="checkbox" data-history-delegate="'+esc(a.id)+'" '+(granted?"checked":"")+' '+(String(a.status||"").toUpperCase()==="ACTIVE"?"":"disabled")+'> Allow clearing own school history</label></article>';
        }).join("")||'<p class="muted">No school administrator accounts match this search.</p>';
        list.querySelectorAll("[data-history-delegate]").forEach(input=>input.onchange=async()=>{
          const account=admins.find(a=>a.id===input.dataset.historyDelegate);if(!account)return;
          input.disabled=true;
          try{
            const enabled=input.checked;
            const result=await invoke("set_platform_account_permissions",{user_id:account.id,permissions:{manage_activity_logs:enabled}});
            account.permissions=result.permissions||{...(account.permissions||{}),manage_activity_logs:enabled};
            status((enabled?"Granted":"Revoked")+" history-clearing permission for "+(account.email||account.name)+".",true);
            render(content.querySelector("#gccHistorySearch").value);
          }catch(e){
            input.checked=!input.checked;
            input.disabled=false;
            status("Could not update history permission: "+e.message);
            alert("History permission update failed: "+e.message);
          }
        });
      };
      content.querySelector("#gccHistorySearch").oninput=e=>render(e.target.value);
      content.querySelector("#gccHistoryRefresh").onclick=historyDelegationView;
      render("");
    }catch(e){content.innerHTML='<p class="danger-text">Could not load administrator permissions: '+esc(e.message)+'</p>'}
  }
  async function accountEditor(account){
    if(!master()||!account)return;
    const content=document.getElementById("gccContent");
    const {data:gccSchools,error:gccSchoolsError}=await client().from("schools").select("id,name").order("name");
    if(gccSchoolsError){
      status("Could not load institution options: "+gccSchoolsError.message);
      content.innerHTML='<p class="danger-text">Could not load institution options: '+esc(gccSchoolsError.message)+'</p><button class="btn" id="gccBackAccounts">Back to accounts</button>';
      content.querySelector("#gccBackAccounts").onclick=accountsView;
      return;
    }
    content.innerHTML='<div style="display:flex;justify-content:space-between;gap:12px;align-items:center;flex-wrap:wrap"><div><h3>'+esc(account.name||"Account")+'</h3><p class="muted">'+esc(account.email||"")+' · '+esc(account.role||"")+' · '+esc(account.platform_role||"")+'</p><small class="muted">Institution ID: '+esc(account.school_id||"None")+'</small></div><button class="btn" id="gccBackAccounts">Back to accounts</button></div><section style="border:1px solid var(--line,#49345f);border-radius:10px;padding:12px;margin:12px 0"><h4 style="margin:0 0 8px">Account role</h4><p class="muted small">Choose the account’s LMS role. School Administrator is a privileged appointment and is granted only by the Master Super Admin. Changing to Learner or Tutor removes delegated permissions.</p><div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><select id="gccRoleSelect" style="min-width:220px;padding:9px;border-radius:7px"><option value="STUDENT" '+(["STUDENT","STUDENT_FREE"].includes(String(account.role||"").toUpperCase())?"selected":"")+'">Learner</option><option value="TUTOR" '+(String(account.role||"").toUpperCase()==="TUTOR"?"selected":"")+'">Teacher / Tutor</option><option value="SCHOOL_ADMIN" '+(account.platform_role==="SCHOOL_ADMIN"&&String(account.role||"").toUpperCase()==="ADMIN"?"selected":"")+'">School Administrator</option></select><button class="btn primary" id="gccSaveRole">Update role</button></div></section><section style="border:1px solid var(--line,#49345f);border-radius:10px;padding:12px;margin:12px 0"><h4>Edit account details</h4><div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px"><label>Full name<input id="gccEditName" style="display:block;width:100%;padding:8px"></label><label>Email<input id="gccEditEmail" type="email" style="display:block;width:100%;padding:8px"></label><label>Phone<input id="gccEditPhone" style="display:block;width:100%;padding:8px"></label><label>Institution name<input id="gccEditInstitution" style="display:block;width:100%;padding:8px"></label><label>School assignment<select id="gccEditSchool" style="display:block;width:100%;padding:8px"><option value="">No school assigned</option>'+gccSchools.map(s=>'<option value="'+esc(s.id)+'">'+esc(s.name)+'</option>').join("")+'</select></label></div><button class="btn primary" id="gccSaveDetails">Save details</button></section><section style="border:1px solid var(--line,#49345f);border-radius:10px;padding:12px;margin:12px 0"><h4>Account status: '+esc(account.status||"ACTIVE")+'</h4><button class="btn" id="gccToggleStatus" '+(String(account.status||"").toUpperCase()==="PENDING"?"disabled":"")+'>'+(String(account.status||"ACTIVE").toUpperCase()==="ACTIVE"?"Suspend account":String(account.status||"").toUpperCase()==="PENDING"?"Awaiting approval":"Restore account")+'</button><p class="muted small">Suspension blocks access but preserves account data.</p></section><section style="border:1px solid #b91c1c;border-radius:10px;padding:12px;margin:12px 0"><h4 style="color:#b91c1c">Danger zone — permanent deletion</h4><p class="muted small">Type the account name exactly to enable deletion.</p><input id="gccDeleteName" autocomplete="off" style="display:block;width:100%;padding:8px"><button class="btn danger" id="gccDeleteAccount" disabled style="margin-top:8px">Permanently delete account</button></section><p class="muted">Grant permissions individually. Saving updates only the selected permission keys and preserves other permission keys.</p><div style="display:flex;gap:8px;flex-wrap:wrap;margin:8px 0"><button class="btn" id="gccCheckAll">Select all</button><button class="btn" id="gccClearAll">Clear all</button><button class="btn primary" id="gccSavePerms">Save grants</button></div><div id="gccPermissionGroups"></div>';
    content.querySelector("#gccBackAccounts").onclick=accountsView;
    content.querySelector("#gccEditName").value=account.name||"";content.querySelector("#gccEditEmail").value=account.email||"";content.querySelector("#gccEditPhone").value=account.phone||"";content.querySelector("#gccEditInstitution").value=account.institution_name||"";content.querySelector("#gccEditSchool").value=account.school_id||"";
    const deleteInput=content.querySelector("#gccDeleteName"),deleteBtn=content.querySelector("#gccDeleteAccount");deleteInput.oninput=()=>deleteBtn.disabled=deleteInput.value!==String(account.name||"");
    content.querySelector("#gccSaveDetails").onclick=async()=>{const btn=content.querySelector("#gccSaveDetails");btn.disabled=true;try{const body={action:"update_account",user_id:account.id,name:content.querySelector("#gccEditName").value,email:content.querySelector("#gccEditEmail").value,phone:content.querySelector("#gccEditPhone").value,institution_name:content.querySelector("#gccEditInstitution").value,school_id:content.querySelector("#gccEditSchool").value||null};const {data,error}=await client().functions.invoke("master-account-admin",{body});if(error)throw error;if(data?.error)throw new Error(data.error);status("Account details saved.",true);await accountsView()}catch(e){status("Update failed: "+e.message);alert("Update failed: "+e.message);btn.disabled=false}};
    content.querySelector("#gccToggleStatus").onclick=async()=>{const btn=content.querySelector("#gccToggleStatus"),next=String(account.status||"ACTIVE").toUpperCase()==="ACTIVE"?"SUSPENDED":"ACTIVE";if(!confirm((next==="SUSPENDED"?"Suspend ":"Restore ")+(account.name||account.email)+"?"))return;btn.disabled=true;try{await invoke("set_user_status",{user_id:account.id,status:next});status("Account status updated.",true);await accountsView()}catch(e){status("Status change failed: "+e.message);alert(e.message);btn.disabled=false}};
    deleteBtn.onclick=async()=>{if(deleteInput.value!==String(account.name||""))return;if(!confirm("Permanently delete "+(account.name||account.email)+"? This cannot be undone."))return;deleteBtn.disabled=true;try{await invoke("delete_user",{user_id:account.id});status("Account deleted permanently.",true);await accountsView()}catch(e){status("Delete failed: "+e.message);alert(e.message);deleteBtn.disabled=false;deleteBtn.textContent="Permanently delete account"}};
    content.querySelector("#gccSaveRole").onclick=async()=>{
      const button=content.querySelector("#gccSaveRole");
      const role=content.querySelector("#gccRoleSelect")?.value;
      const currentRole=String(account.role||"").toUpperCase();
      const currentPlatform=String(account.platform_role||"MEMBER").toUpperCase();
      const nextRole=role==="SCHOOL_ADMIN"?"ADMIN":role;
      const nextPlatform=role==="SCHOOL_ADMIN"?"SCHOOL_ADMIN":"MEMBER";
      if(!role)return;
      if(nextRole===currentRole&&nextPlatform===currentPlatform){status("This account already has the selected role.",true);return}
      const label=role==="SCHOOL_ADMIN"?"School Administrator":role==="TUTOR"?"Teacher / Tutor":"Learner";
      if(!window.confirm("Change "+(account.email||account.name)+" to "+label+"? Existing delegated permissions will be cleared when the role changes, and this action will be recorded."))return;
      button.disabled=true;button.textContent="Updating…";
      try{
        const result=await invoke("set_platform_account_role",{user_id:account.id,role});
        account.role=result.role;account.platform_role=result.platform_role;account.permissions=result.permissions||{};
        status("Account role updated to "+label+".",true);
        await accountsView();
      }catch(e){
        status("Role update failed: "+e.message);
        alert("Role update failed: "+e.message);
        button.disabled=false;button.textContent="Update role";
      }
    };
    const groups=content.querySelector("#gccPermissionGroups");
    groups.innerHTML=PERMISSION_GROUPS.map(([group,items])=>'<details open style="border:1px solid var(--line,#49345f);border-radius:10px;margin:8px 0"><summary style="padding:11px;cursor:pointer;font-weight:700">'+esc(group)+' ('+items.length+')</summary><div style="padding:6px 12px">'+items.map(([key,label])=>'<label style="display:flex;gap:8px;align-items:center;padding:6px;border-bottom:1px solid var(--line,#49345f)"><input type="checkbox" data-gcc-perm="'+key+'" '+((account.permissions||{})[key]===true?'checked':'')+'><span>'+esc(label)+'</span><code class="muted" style="margin-left:auto;font-size:11px">'+key+'</code></label>').join("")+'</div></details>').join("");
    content.querySelector("#gccCheckAll").onclick=()=>content.querySelectorAll("[data-gcc-perm]").forEach(x=>x.checked=true);
    content.querySelector("#gccClearAll").onclick=()=>content.querySelectorAll("[data-gcc-perm]").forEach(x=>x.checked=false);
    content.querySelector("#gccSavePerms").onclick=async()=>{
      const permissions={};content.querySelectorAll("[data-gcc-perm]").forEach(x=>permissions[x.dataset.gccPerm]=x.checked);
      try{await invoke("set_platform_account_permissions",{user_id:account.id,permissions});status("Permissions saved for "+(account.email||account.name)+".",true);account.permissions=permissions}
      catch(e){status("Permission save failed: "+e.message);alert("Permission save failed: "+e.message)}
    };
  }
  function overviewView(){
    const content=document.getElementById("gccContent");if(!content)return;
    content.innerHTML='<h3>Control Center scope</h3><ul><li>Detailed feature availability is configured separately for Primary, Secondary, College and University.</li><li>Manage accounts uses the secure tenant-admin Edge Function and server-side Master Super Admin checks.</li><li>Uploaded Resources provides a global catalogue of existing and new files and links, including uploader identity, upload date/time, institution, status and delegated school-level controls.</li><li>Permission grants are allowlisted; platform role elevation is not available in this editor.</li><li>Tenant data isolation and existing module behavior are preserved.</li><li>Feature-matrix switches are settings records; module-level enforcement is being integrated separately.</li></ul><p class="notice">Use the feature catalogue to plan institution availability. Do not rely on a switch to block a module until that module has feature-gating enforcement wired into its code.</p>';
  }
  function init(){ensureButton()}
  init();
  new MutationObserver(init).observe(document.body,{childList:true,subtree:true});
})();