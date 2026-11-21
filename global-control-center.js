/* Mboineki LMS Global Control Center — Master Super Admin only.
   UI module: global availability catalogue by institution nature + account permission shortcuts.
   Actual authorization remains enforced by existing permission engine and Supabase RLS. */
(() => {
  "use strict";
  const FEATURES = [
    ["curriculum","Curriculum & academic structure","Levels, classes, subjects, topics and curriculum trees"],
    ["lesson_content","Lessons & learning content","Lesson authoring, content access and publishing"],
    ["learner_accounts","Learner accounts","Admissions, learner profiles and account management"],
    ["staff_accounts","Teachers & tutors","Staff accounts, delegated teacher permissions"],
    ["assessments","Assessments & examinations","Assessment scheduling, rubrics, marking and result workflows"],
    ["checklist_studio","Checklist Studio","Assessment templates, observations, learner reports and printing"],
    ["reports","Reports & analytics","School and learner reporting, summaries and exports"],
    ["digital_library","Digital Library","Books, resources, uploads and media catalogue"],
    ["science_lab","Digital Science Laboratory","Science learning and lab resources"],
    ["geography_lab","Geography Laboratory","Maps, geography tools and learning resources"],
    ["podcast_studio","Podcast Studio","Audio learning and studio resources"],
    ["learning_spaces","Departments & learning spaces","Institution departments, laboratories and spaces"],
    ["live_studio","Live Studio","Live sessions and video learning"],
    ["classroom_tools","Classroom collaboration","Chat, camera, microphone, screen sharing and whiteboard"],
    ["academic_terms","Academic terms","Term dates and term management"],
    ["weekly_content","Weekly learning content","Weekly plans, content and publishing"],
    ["institution_pages","Institution public pages","Public CMS pages and institution information"],
    ["notifications","Notifications","Platform and academic notifications"],
    ["activity_logs","Management activity logs","Auditing and activity records"],
    ["payments","Payments & premium access","Access controls and payment-related features"],
    ["platform_settings","Platform settings","Global branding, configuration and administrative settings"]
  ];
  const TYPES = [
    ["enabled_primary","Primary"],
    ["enabled_secondary","Secondary"],
    ["enabled_college","College"],
    ["enabled_university","University"]
  ];
  const esc = s => String(s ?? "").replace(/[&<>"']/g, ch => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]));
  const master = () => window.MboinekiLMS?.state?.profile?.platform_role === "MASTER_SUPER_ADMIN";
  const supabase = () => window.MboinekiLMS?.sb;
  function mountButton(){
    if(!master() || document.getElementById("globalControlCenterBtn")) return;
    const profile = document.querySelector(".sidebar .profile");
    if(!profile) return;
    const btn=document.createElement("button");
    btn.id="globalControlCenterBtn";btn.className="btn primary";btn.style.cssText="width:100%;margin-top:10px";
    btn.textContent="🌐 Global Control Center";btn.onclick=openCenter;
    profile.appendChild(btn);
  }
  function openCenter(){
    if(!master()) return;
    let modal=document.getElementById("globalControlCenterModal");
    if(!modal){
      modal=document.createElement("div");modal.id="globalControlCenterModal";
      modal.style.cssText="position:fixed;inset:0;z-index:9999;background:#05030abf;display:grid;place-items:center;padding:12px";
      modal.innerHTML=`<div style="width:min(1150px,100%);max-height:94vh;overflow:auto;background:#211432;color:#f7f9fc;border:1px solid #49345f;border-radius:16px;padding:20px">
        <div style="display:flex;justify-content:space-between;gap:12px;align-items:center;flex-wrap:wrap"><div><h2 style="margin:0">🌐 Global Control Center</h2><p style="margin:5px 0;color:#c2b3d2">Master Super Admin · Platform-wide institution feature availability</p></div><button id="gccClose" class="btn">Close</button></div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin:12px 0"><button id="gccTabFeatures" class="btn primary">Institution features</button><button id="gccTabAccounts" class="btn">Account powers</button></div>
        <div id="gccNotice" class="notice" style="margin-bottom:12px">Controls below apply to feature availability. Existing tenant permissions and data security are not bypassed.</div>
        <div id="gccBody"></div>
      </div>`;
      document.body.appendChild(modal);
      modal.querySelector("#gccClose").onclick=()=>modal.remove();
      modal.querySelector("#gccTabFeatures").onclick=()=>featuresView();
      modal.querySelector("#gccTabAccounts").onclick=()=>accountsView();
      modal.addEventListener("click",e=>{if(e.target===modal)modal.remove()});
    }
    featuresView();
  }
  async function featuresView(){
    const body=document.getElementById("gccBody");if(!body)return;
    body.innerHTML='<p>Loading global institution feature settings…</p>';
    const sb=supabase();if(!sb){body.innerHTML='<p class="danger-text">Cloud client is not available.</p>';return;}
    try{
      const {data,error}=await sb.from("lms_global_feature_settings").select("*");
      if(error)throw error;
      const existing=new Map((data||[]).map(row=>[row.feature_key,row]));
      body.innerHTML=`<div style="overflow:auto"><table style="width:100%;border-collapse:collapse;min-width:850px"><thead><tr><th style="text-align:left;padding:8px">Module / Feature</th><th style="text-align:left;padding:8px">Description</th>${TYPES.map(t=>'<th style="text-align:center;padding:8px">'+t[1]+'</th>').join("")}</tr></thead><tbody>${FEATURES.map(([key,name,desc])=>{
        const row=existing.get(key)||{};return '<tr style="border-top:1px solid #49345f"><td style="padding:9px"><strong>'+esc(name)+'</strong></td><td style="padding:9px;color:#c2b3d2">'+esc(desc)+'</td>'+TYPES.map(([field,label])=>'<td style="text-align:center;padding:9px"><input type="checkbox" data-gcc-feature="'+esc(key)+'" data-gcc-field="'+field+'" '+(row[field]!==false?'checked':'')+' aria-label="'+esc(name+' '+label)+'"></td>').join("")+'</tr>';
      }).join("")}</tbody></table></div><div style="display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap;margin-top:14px"><button class="btn" id="gccAllOn">Enable all</button><button class="btn" id="gccAllOff">Disable all</button><button class="btn primary" id="gccSave">Save institution matrix</button></div><p class="muted small">Default for new modules is enabled across institution types until explicitly changed. Changes affect availability only when a module integrates with this matrix.</p>`;
      body.querySelector("#gccAllOn").onclick=()=>body.querySelectorAll("[data-gcc-feature]").forEach(el=>el.checked=true);
      body.querySelector("#gccAllOff").onclick=()=>body.querySelectorAll("[data-gcc-feature]").forEach(el=>el.checked=false);
      body.querySelector("#gccSave").onclick=saveMatrix;
    }catch(err){body.innerHTML='<p class="danger-text">Could not load feature matrix. Run the migration first. '+esc(err?.message||err)+'</p>'}
  }
  async function saveMatrix(){
    if(!master())return;
    const body=document.getElementById("gccBody"),sb=supabase(),profile=window.MboinekiLMS.state.profile;
    const rows=FEATURES.map(([key,name,description])=>{
      const row={feature_key:key,feature_name:name,description,updated_by:profile?.id,updated_at:new Date().toISOString()};
      TYPES.forEach(([field])=>row[field]=!!body.querySelector('[data-gcc-feature="'+key+'"][data-gcc-field="'+field+'"]')?.checked);
      return row;
    });
    try{
      const {error}=await sb.from("lms_global_feature_settings").upsert(rows,{onConflict:"feature_key"});
      if(error)throw error;
      const note=document.getElementById("gccNotice");note.textContent="Saved global feature matrix. Existing modules will require feature-gating integration to enforce availability.";
      note.style.borderColor="#10b981";
    }catch(err){alert("Save failed: "+(err?.message||err))}
  }
  async function accountsView(){
    const body=document.getElementById("gccBody");if(!body)return;
    body.innerHTML='<p>Loading platform accounts…</p>';
    try{
      const {data,error}=await supabase().from("profiles").select("id,name,email,role,platform_role,school_id,status").order("name").limit(500);
      if(error)throw error;
      body.innerHTML=`<p>Accounts in the platform (up to 500). Use each account's existing secure permission editor to grant module powers.</p><div style="display:flex;gap:8px;margin:10px 0"><input id="gccAccountSearch" placeholder="Search name, email or role…" style="flex:1"><button class="btn" id="gccRefreshAccounts">Refresh</button></div><div id="gccAccounts" style="max-height:65vh;overflow:auto"></div>`;
      const render=filter=>{
        const list=body.querySelector("#gccAccounts");const q=filter.toLowerCase();
        list.innerHTML=(data||[]).filter(a=>[a.name,a.email,a.role,a.platform_role,a.school_id].some(v=>String(v||"").toLowerCase().includes(q))).map(a=>'<div style="border:1px solid #49345f;border-radius:9px;padding:10px;margin:6px 0;display:flex;gap:10px;align-items:center;flex-wrap:wrap"><div style="flex:1;min-width:200px"><strong>'+esc(a.name||"Unnamed")+'</strong><div class="muted small">'+esc(a.email)+' · '+esc(a.platform_role||a.role||"member")+' · '+esc(a.status||"")+'</div><small class="muted">'+esc(a.school_id||"No institution ID")+'</small></div><button class="btn primary" onclick="tenantEditPermissions(\''+esc(a.id)+'\')">Manage powers</button></div>').join("")||'<p class="muted">No accounts match.</p>';
      };
      body.querySelector("#gccAccountSearch").oninput=e=>render(e.target.value);
      body.querySelector("#gccRefreshAccounts").onclick=accountsView;
      render("");
    }catch(err){body.innerHTML='<p class="danger-text">Unable to list platform accounts: '+esc(err?.message||err)+' (check Master Super Admin profile read access).</p>'}
  }
  function init(){
    if(master())mountButton();
  }
  init();
  const watcher=new MutationObserver(init);
  watcher.observe(document.body,{childList:true,subtree:true});
})();