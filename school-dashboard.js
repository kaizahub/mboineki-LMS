/* Mboineki LMS — professional tenant-aware school dashboard.
   Uses the existing Supabase client, profile, and school-scoped LMS data.
   No database schema changes are required. */
(() => {
  "use strict";

  const api = () => window.MboinekiLMS;
  const $ = id => document.getElementById(id);
  const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({
    "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"
  }[c]));
  const can = key => typeof window.hasPermission === "function" ? window.hasPermission(key) : true;
  const isMaster = () => typeof window.isMasterSuperAdmin === "function"
    ? window.isMasterSuperAdmin()
    : api()?.state?.profile?.platform_role === "MASTER_SUPER_ADMIN";

  function installStyles() {
    if ($("schoolDashboardStyles")) return;
    const style = document.createElement("style");
    style.id = "schoolDashboardStyles";
    style.textContent = `
      .school-dashboard{--sd-card:#111e31;--sd-border:#263a55;--sd-muted:#9aabc1;color:var(--text)}
      .sd-hero{position:relative;overflow:hidden;display:flex;align-items:center;justify-content:space-between;gap:20px;padding:26px;border:1px solid #345276;border-radius:18px;background:radial-gradient(circle at 85% 10%,#2563eb55,transparent 34%),linear-gradient(125deg,#142b49,#101b2e 65%,#18243a);margin-bottom:18px}
      .sd-identity{display:flex;align-items:center;gap:16px;min-width:0}
      .sd-logo{width:72px;height:72px;flex:0 0 72px;border-radius:16px;background:#fff;object-fit:contain;padding:7px}
      .sd-logo-placeholder{display:grid;place-items:center;font-size:32px;color:#dbeafe;background:#25466d}
      .sd-eyebrow{font-size:11px;text-transform:uppercase;letter-spacing:.13em;color:#a9c8f3;font-weight:800;margin-bottom:7px}
      .sd-hero h2{margin:0 0 6px;font-size:clamp(21px,3vw,30px);line-height:1.15}
      .sd-hero p{margin:0;color:#c1d0e4;line-height:1.5}
      .sd-hero-actions{display:flex;gap:8px;flex-wrap:wrap}
      .sd-section-head{display:flex;align-items:end;justify-content:space-between;gap:12px;margin:22px 0 11px}
      .sd-section-head h3{margin:0;font-size:16px}
      .sd-section-head p{margin:4px 0 0;color:var(--sd-muted);font-size:12px}
      .sd-stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}
      .sd-stat{min-width:0;padding:16px;border:1px solid var(--sd-border);border-radius:14px;background:linear-gradient(145deg,#142238,#0e1929);position:relative}
      .sd-stat-top{display:flex;align-items:center;justify-content:space-between;gap:8px;color:var(--sd-muted);font-size:12px}
      .sd-stat-icon{width:34px;height:34px;border-radius:10px;display:grid;place-items:center;background:#3b82f622;font-size:17px}
      .sd-stat strong{display:block;font-size:28px;letter-spacing:-.04em;margin:12px 0 3px;color:#f8fbff}
      .sd-stat small{font-size:11px;color:var(--sd-muted)}
      .sd-main-grid{display:grid;grid-template-columns:minmax(0,1.35fr) minmax(280px,.85fr);gap:14px}
      .sd-panel{min-width:0;padding:18px;border:1px solid var(--sd-border);border-radius:14px;background:var(--sd-card)}
      .sd-panel h3{font-size:15px;margin:0 0 4px}
      .sd-panel-sub{color:var(--sd-muted);font-size:12px;margin:0 0 16px}
      .sd-bars{display:grid;gap:13px}
      .sd-bar-row{display:grid;grid-template-columns:minmax(85px,1fr) minmax(80px,2fr) 28px;gap:10px;align-items:center;font-size:12px}
      .sd-bar-label{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:#d8e4f2}
      .sd-bar-track{height:8px;background:#24364e;border-radius:20px;overflow:hidden}
      .sd-bar-fill{height:100%;border-radius:20px;background:linear-gradient(90deg,#3b82f6,#38bdf8)}
      .sd-bar-value{text-align:right;color:#c2d1e3;font-variant-numeric:tabular-nums}
      .sd-shortcuts{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px}
      .sd-shortcut{display:flex;align-items:center;gap:10px;text-align:left;padding:12px;border:1px solid var(--sd-border);border-radius:11px;background:#0d1929;color:#e7effa;cursor:pointer;min-width:0}
      .sd-shortcut:hover{border-color:#4d8fe8;background:#142641}
      .sd-shortcut-icon{width:34px;height:34px;display:grid;place-items:center;border-radius:9px;background:#3b82f622;font-size:17px;flex:0 0 34px}
      .sd-shortcut strong{display:block;font-size:12px}
      .sd-shortcut small{display:block;color:var(--sd-muted);font-size:10px;margin-top:3px}
      .sd-list{display:grid;gap:8px}
      .sd-list-item{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 0;border-bottom:1px solid #263750}
      .sd-list-item:last-child{border-bottom:0;padding-bottom:0}
      .sd-list-title{min-width:0}
      .sd-list-title strong{display:block;font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      .sd-list-title small{display:block;color:var(--sd-muted);font-size:10px;margin-top:4px}
      .sd-pill{display:inline-flex;align-items:center;white-space:nowrap;padding:4px 7px;border-radius:20px;background:#3b82f622;color:#9fc5ff;font-size:10px}
      .sd-empty{padding:18px;text-align:center;color:var(--sd-muted);font-size:12px;border:1px dashed var(--sd-border);border-radius:10px}
      .sd-footer{display:flex;justify-content:space-between;align-items:center;gap:10px;margin-top:16px;color:var(--sd-muted);font-size:11px}
      .sd-refresh{border:1px solid var(--sd-border);border-radius:8px;background:#17263b;color:#dbeafe;padding:7px 10px;font-size:11px}
      @media(max-width:1050px){.sd-stats{grid-template-columns:repeat(2,minmax(0,1fr))}}
      @media(max-width:760px){.sd-hero{align-items:flex-start;flex-direction:column;padding:19px}.sd-main-grid{grid-template-columns:1fr}.sd-stats{grid-template-columns:repeat(2,minmax(0,1fr))}}
      @media(max-width:420px){.sd-stats{grid-template-columns:1fr 1fr;gap:8px}.sd-stat{padding:12px}.sd-stat strong{font-size:23px}.sd-shortcuts{grid-template-columns:1fr}.sd-logo{width:58px;height:58px;flex-basis:58px}}
    `;
    document.head.appendChild(style);
  }

  function schoolIdFor(state) {
    return isMaster() ? (state.activeSchoolId || "") : (state.profile?.school_id || "");
  }

  async function countQuery(sb, table, schoolId, extra = {}) {
    try {
      let q = sb.from(table).select("*", { count:"exact", head:true }).eq("school_id", schoolId);
      if (extra.role) q = q.eq("role", extra.role);
      if (extra.platform_role) q = q.eq("platform_role", extra.platform_role);
      if (extra.status) q = q.eq("status", extra.status);
      if (extra.statusIn) q = q.in("status", extra.statusIn);
      const { count, error } = await q;
      if (error) throw error;
      return count ?? 0;
    } catch (error) {
      console.warn("School dashboard count unavailable:", table, error.message);
      return null;
    }
  }

  function metric(value) {
    return value === null || value === undefined ? "—" : Number(value).toLocaleString();
  }

  function statCard(icon, label, value, note) {
    return `<article class="sd-stat">
      <div class="sd-stat-top"><span>${esc(label)}</span><span class="sd-stat-icon">${icon}</span></div>
      <strong>${metric(value)}</strong><small>${esc(note)}</small>
    </article>`;
  }

  function shortcut(icon, title, detail, action) {
    return `<button type="button" class="sd-shortcut" onclick="${action}">
      <span class="sd-shortcut-icon">${icon}</span><span><strong>${esc(title)}</strong><small>${esc(detail)}</small></span>
    </button>`;
  }

  function greeting(name) {
    const hour = new Date().getHours();
    const period = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
    return period + (name ? ", " + name.split(/\s+/)[0] : "");
  }

  function renderBars(lessons) {
    const counts = new Map();
    (lessons || []).forEach(row => {
      const key = row.level || "Unclassified";
      counts.set(key, (counts.get(key) || 0) + 1);
    });
    const entries = [...counts.entries()].sort((a,b) => b[1]-a[1]).slice(0,6);
    if (!entries.length) return '<div class="sd-empty">Curriculum levels and lessons will appear here as they are added.</div>';
    const max = Math.max(...entries.map(x => x[1]), 1);
    return `<div class="sd-bars">${entries.map(([name,n]) => `
      <div class="sd-bar-row"><span class="sd-bar-label" title="${esc(name)}">${esc(name)}</span>
      <span class="sd-bar-track"><span class="sd-bar-fill" style="display:block;width:${Math.max(4, n/max*100)}%"></span></span>
      <span class="sd-bar-value">${n}</span></div>`).join("")}</div>`;
  }

  function renderRecentLessons(lessons) {
    const rows = [...(lessons || [])].sort((a,b) => new Date(b.created_at || 0)-new Date(a.created_at || 0)).slice(0,5);
    if (!rows.length) return '<div class="sd-empty">No lessons have been published for this school yet.</div>';
    return `<div class="sd-list">${rows.map(row => `
      <div class="sd-list-item"><div class="sd-list-title"><strong>${esc(row.title)}</strong>
      <small>${esc([row.level,row.class,row.subject].filter(Boolean).join(" · ") || "Learning material")}</small></div>
      <span class="sd-pill">${esc(row.accessType || "FREE")}</span></div>`).join("")}</div>`;
  }

  function renderActivity(rows, permitted) {
    if (!permitted) return '<div class="sd-empty">Activity reporting is restricted by your school permissions.</div>';
    if (!rows?.length) return '<div class="sd-empty">No recent administrative activity is available.</div>';
    return `<div class="sd-list">${rows.map(row => {
      const detail = row.details && typeof row.details === "object"
        ? Object.values(row.details).filter(v => typeof v === "string" || typeof v === "number").slice(0,2).join(" · ")
        : "";
      const date = row.created_at ? new Date(row.created_at).toLocaleString() : "Recent";
      return `<div class="sd-list-item"><div class="sd-list-title"><strong>${esc(String(row.action || "School activity").replace(/[_-]/g," "))}</strong>
        <small>${esc(detail || "Administrative update")} · ${esc(date)}</small></div><span class="sd-pill">Activity</span></div>`;
    }).join("")}</div>`;
  }

  async function showSchoolDashboard() {
    const context = api();
    if (!context?.sb || !context?.state?.profile) return;
    const { sb, state } = context;
    if (!can("viewDashboard")) return window.toast?.("Your account does not have permission to view the dashboard.", "err");
    const previewProfile = isMaster() ? (state.dashboardPreviewProfile || null) : null;
    const activeProfile = previewProfile || state.profile;
    const schoolId = previewProfile ? (previewProfile.school_id || "") : schoolIdFor(state);
    const area = $("lessonArea");
    if (!area) return;
    if (!schoolId) {
      if(previewProfile){
        const previewRole=String(previewProfile.platform_role||previewProfile.role||"LEARNER").replace(/_/g," ").toUpperCase();
        area.innerHTML=`<section class="card"><div class="row wrap" style="justify-content:space-between"><div><h2>Account dashboard preview</h2><p class="muted">Platform account · ${esc(previewRole)} · ${esc(previewProfile.status||"ACTIVE")}</p></div><button class="btn" type="button" onclick="window.masterExitDashboardPreview?.()">Exit preview</button></div><h3>${esc(previewProfile.name||previewProfile.email||"Selected account")}</h3><p>${esc(previewProfile.email||"No email recorded")}</p><p class="muted">This account is not assigned to a school. The Master Super Admin can manage its account from the Master Management Portal. This is a read-only preview; your authenticated session has not changed.</p></section>`;
        const heading=$("heading");if(heading)heading.textContent="Account Dashboard Preview";
        const subheading=$("subheading");if(subheading)subheading.textContent=previewProfile.name||previewProfile.email||"Platform account";
        return;
      }
      area.innerHTML = '<section class="card"><h2>School dashboard</h2><p class="muted">Select a school from the Master Management Portal to view its dashboard.</p></section>';
      return;
    }

    area.innerHTML = '<section class="card"><p class="muted">Loading your school dashboard…</p></section>';
    try {
      const schoolPromise = sb.from("schools").select("id,name,status,school_nature,logo_path,contact_email,created_at,dashboard_enabled,dashboard_settings").eq("id", schoolId).maybeSingle();
      const learnersPromise = countQuery(sb, "profiles", schoolId, { role:"STUDENT" });
      const learnersFreePromise = countQuery(sb, "profiles", schoolId, { role:"STUDENT_FREE" });
      const teachersPromise = countQuery(sb, "profiles", schoolId, { role:"TUTOR" });
      const adminsPromise = countQuery(sb, "profiles", schoolId, { platform_role:"SCHOOL_ADMIN" });
      const lessonsPromise = countQuery(sb, "lessons", schoolId);
      const resourcesPromise = countQuery(sb, "content_resources", schoolId);
      const pendingPromise = countQuery(sb, "content_resources", schoolId, { status:"PENDING" });
      const activityAllowed = isMaster() || can("view_reports");
      const activityPromise = activityAllowed
        ? sb.from("tenant_audit_logs").select("id,action,details,created_at").eq("school_id", schoolId).order("created_at",{ascending:false}).limit(5)
        : Promise.resolve({data:[],error:null});
      const [schoolResult, learners, freeLearners, teachers, admins, lessonCount, resourceCount, pendingCount, activityResult] =
        await Promise.all([schoolPromise, learnersPromise, learnersFreePromise, teachersPromise, adminsPromise, lessonsPromise, resourcesPromise, pendingPromise, activityPromise]);

      if (schoolResult.error) throw schoolResult.error;
      const school = schoolResult.data;
      if (!school) throw new Error("This school could not be found or you do not have access to it.");
      if (school.dashboard_enabled === false && !isMaster()) {
        area.innerHTML = '<section class="card"><h2>School dashboard temporarily unavailable</h2><p class="muted">The Master Super Admin has disabled this school dashboard. Your account and learning materials remain intact. Contact your school administrator for assistance.</p></section>';
        return;
      }
      const dashboardSettings = school.dashboard_settings || {};
      const totalLearners = learners === null || freeLearners === null ? null : learners + freeLearners;
      const lessons = state.lessons || [];
      const accountRole=String(activeProfile.platform_role||activeProfile.role||"LEARNER").toUpperCase();
      const role = previewProfile ? accountRole.replace(/_/g," ") : isMaster() ? "MASTER SUPER ADMIN" : accountRole.replace(/_/g," ");
      const isLearner = previewProfile ? !["MASTER_SUPER_ADMIN","SCHOOL_ADMIN","TUTOR"].includes(accountRole) : !isMaster() && !["SCHOOL_ADMIN","TUTOR"].includes(accountRole);
      const firstName = activeProfile.name || activeProfile.email || state.authUser?.email || "there";
      const logoUrl = school.logo_path ? sb.storage.from("school-logos").getPublicUrl(school.logo_path).data?.publicUrl : "";
      const activityRows = activityResult?.error ? [] : (activityResult?.data || []);
      const latest = lessons.length ? Math.max(...lessons.map(x => new Date(x.updated_at || x.created_at || 0).getTime()).filter(Number.isFinite)) : 0;
      const updatedText = latest ? new Date(latest).toLocaleDateString() : "No lesson updates yet";
      const adminShortcuts = previewProfile ? '<div class="sd-empty">Read-only account dashboard preview. Account actions remain available through the Master Management Portal; no action will run as the selected user.</div>' : [
        shortcut("📚","Curriculum","Browse levels, classes and lessons","window.schoolDashboardOpenCurriculum()"),
        shortcut("🧪","Digital Learning Spaces","Open the school library and laboratories","window.openLearningSpacesPortal?.()"),
        (isMaster() || window.isSchoolAdmin?.() || can("manage_learners") || can("admit_learners"))
          ? shortcut("👥","School accounts","Learners, teachers and administrators","window.openTenantManagementPortal?.('users')")
          : "",
        (isMaster() || window.isSchoolAdmin?.() || can("upload_content") || can("manage_school_content"))
          ? shortcut("📁","Learning resources","Upload and review school materials","window.openSchoolContentLibrary?.()")
          : "",
        (isMaster() || can("liveStudio"))
          ? shortcut("🎥","Live Studio","Start or join a live learning session","window.openLiveStudio?.()")
          : "",
        (isMaster() || window.isSchoolAdmin?.() || can("view_reports"))
          ? shortcut("📈","School reports","View administrative activity and oversight","window.openTenantManagementPortal?.('overview')")
          : "",
        shortcut("🔐","My account","Update your account password","window.openPasswordModal?.()")
      ].filter(Boolean).join("");

      const metrics = isLearner
        ? [
            statCard("📘","Lessons available",lessonCount,"Lessons published for your school"),
            statCard("📚","Lessons loaded",lessons.length,"Lessons currently visible to your account"),
            statCard("🧩","Subjects",new Set(lessons.map(x=>x.subject).filter(Boolean)).size,"Subjects represented in your curriculum"),
            statCard("📂","Learning resources",resourceCount,"School learning resources")
          ].join("")
        : [
            statCard("🎓","Learners",totalLearners,"Registered learner accounts"),
            statCard("👩‍🏫","Teachers & tutors",teachers,"Teaching accounts"),
            statCard("📘","Lessons",lessonCount,"Lessons belonging to this school"),
            statCard("📂","Learning resources",resourceCount,"Uploaded school resources")
          ].join("");

      const institutionMenu = !previewProfile && (isMaster() || window.isSchoolAdmin?.() || can("manage_learners") || can("admit_learners") || can("manage_enrolments") || can("view_reports")) ? '<section class="sd-panel" style="display:grid;gap:8px;margin-bottom:16px"><h3 style="margin:0">🏫 Institution Management Navigation</h3><p class="sd-panel-sub">Your school’s dedicated management menu. Master Super Admin can use these tools for the selected institution.</p><div style="display:flex;flex-wrap:wrap;gap:8px"><button class="btn primary" onclick="window.openTenantManagementPortal(\'overview\')">⚙️ Management Portal</button><button class="btn" onclick="window.openTenantManagementPortal(\'users\')">👥 Accounts & Learners</button><button class="btn" onclick="window.openTenantManagementPortal(\'overview\')">📝 Course Enrolment</button><button class="btn" onclick="window.openTenantManagementPortal(\'overview\');setTimeout(()=>document.getElementById(\'ieByCourseBtn\')?.click(),250)">📊 Enrolled Learners by Course</button><button class="btn" onclick="window.openSchoolContentLibrary?.()">📁 Learning Resources</button><button class="btn" onclick="window.openTenantManagementPortal(\'overview\')">📈 Reports & Activity</button></div></section>' : "";\n      area.innerHTML = `
        <div class="school-dashboard">
          ${institutionMenu}
          <section class="sd-hero">
            <div class="sd-identity">
              ${logoUrl ? `<img class="sd-logo" src="${esc(logoUrl)}" alt="${esc(school.name)} logo">` : '<div class="sd-logo sd-logo-placeholder">🏫</div>'}
              <div style="min-width:0">
                <div class="sd-eyebrow">${esc(role)} · ${previewProfile ? "ACCOUNT DASHBOARD PREVIEW" : "SCHOOL WORKSPACE"}</div>
                <h2>${esc(dashboardSettings.title || greeting(firstName))}</h2>
                <p><strong>${esc(school.name)}</strong> · ${esc(school.status || "ACTIVE")}<br>
                ${previewProfile ? "Viewing account: "+esc(activeProfile.name||activeProfile.email||"Selected account")+" · "+esc(activeProfile.status||"ACTIVE")+"<br>" : ""}${esc(dashboardSettings.welcome_message || "Your school's learning, people and resources in one place.")}</p>
              </div>
            </div>
            <div class="sd-hero-actions">
              ${previewProfile ? '<button class="btn" type="button" onclick="window.masterExitDashboardPreview?.()">Exit account preview</button>' : ""}
              ${isMaster() ? '<button class="btn" type="button" onclick="window.openTenantManagementPortal?.(\'overview\')">Switch school</button>' : ""}
              <button class="btn primary" type="button" onclick="window.schoolDashboardRefresh()">↻ Refresh</button>
            </div>
          </section>

          <div class="sd-section-head"><div><h3>School at a glance</h3><p>Live figures from this school's workspace</p></div><span class="sd-pill">${esc(school.status || "ACTIVE")}</span></div>
          <section class="sd-stats" style="${dashboardSettings.show_stats === false ? "display:none" : ""}">${metrics}${!isLearner ? statCard("⏳","Pending reviews",pendingCount,"Resources awaiting approval") : ""}</section>

          <div class="sd-section-head"><div><h3>Workspace shortcuts</h3><p>Quick access to the tools available to your account</p></div></div>
          <section class="sd-panel"><div class="sd-shortcuts">${adminShortcuts || '<div class="sd-empty">No shortcuts have been assigned to your account.</div>'}</div></section>

          <div class="sd-section-head" style="${dashboardSettings.show_learning === false ? "display:none" : ""}"><div><h3>Learning overview</h3><p>Curriculum distribution and recently added lessons</p></div></div>
          <section class="sd-main-grid" style="${dashboardSettings.show_learning === false ? "display:none" : ""}">
            <article class="sd-panel"><h3>Lessons by education level</h3><p class="sd-panel-sub">Based on lessons currently available in this school workspace</p>${renderBars(lessons)}</article>
            <article class="sd-panel"><h3>Recently updated lessons</h3><p class="sd-panel-sub">Latest learning content available to your account</p>${renderRecentLessons(lessons)}</article>
          </section>

          <div class="sd-section-head" style="${dashboardSettings.show_activity === false ? "display:none" : ""}"><div><h3>School activity</h3><p>Recent administrative events, where your permissions allow</p></div></div>
          <section class="sd-panel" style="${dashboardSettings.show_activity === false ? "display:none" : ""}"><h3>Activity timeline</h3><p class="sd-panel-sub">School-scoped administrative activity</p>${renderActivity(activityRows, activityAllowed && !activityResult?.error)}</section>
          <div class="sd-footer"><span>Last lesson update: ${esc(updatedText)} · School ID scoped data</span><span>${metric(admins)} school administrators</span></div>
        </div>`;

      const heading = $("heading");
      const subheading = $("subheading");
      if (heading) heading.textContent = "School Dashboard";
      if (subheading) subheading.textContent = school.name + " · Your school's learning workspace";
      const tree = $("tree");
      if (tree) tree.querySelectorAll(".tree-item.active").forEach(node => node.classList.remove("active"));
      const dashboardButton = $("schoolDashboardButton");
      if (dashboardButton) dashboardButton.classList.add("active");
    } catch (error) {
      console.error("School dashboard failed:", error);
      area.innerHTML = `<section class="card"><h2>School dashboard</h2><p class="danger-text">${esc(error.message || "The dashboard could not be loaded.")}</p><button class="btn primary" onclick="window.schoolDashboardRefresh()">Try again</button></section>`;
    }
  }

  window.masterExitDashboardPreview=async()=>{
    if(!isMaster())return window.toast?.("Only the Master Super Admin can exit an account preview.","err");
    const current=api()?.state;if(!current)return;
    current.dashboardPreviewProfile=null;
    const previous=current.dashboardPreviewPreviousSchoolId;
    delete current.dashboardPreviewPreviousSchoolId;
    if(previous)current.activeSchoolId=previous;
    try{if(typeof window.refreshData==="function")await window.refreshData();await showSchoolDashboard();}
    catch(error){window.toast?.("Could not return to the Master dashboard: "+(error.message||"Unknown error"),"err");}
  };
  window.showSchoolDashboard = showSchoolDashboard;
  window.renderSchoolDashboard = showSchoolDashboard;
  window.schoolDashboardRefresh = showSchoolDashboard;
  window.schoolDashboardOpenCurriculum = () => {
    const context = api();
    const lessons = context?.state?.lessons || [];
    const heading = $("heading");
    const subheading = $("subheading");
    if (heading) heading.textContent = "Learning Workspace";
    if (subheading) subheading.textContent = "Select a level, class, subject or lesson from the curriculum tree.";
    const button = $("schoolDashboardButton");
    if (button) button.classList.remove("active");
    if (lessons.length && typeof window.openLesson === "function") window.openLesson(lessons[0].id);
    else if (lessons.length) {
      const area = $("lessonArea");
      if (area) area.innerHTML = '<div class="card"><h2>Curriculum</h2><p class="muted">Choose a lesson from the curriculum tree.</p></div>';
    } else {
      const area = $("lessonArea");
      if (area) area.innerHTML = '<div class="card"><h2>Curriculum</h2><p class="muted">Your school has not published any lessons yet.</p></div>';
    }
  };

  function installDashboardButton() {
    const badge = $("roleBadge");
    if (!badge || $("schoolDashboardButton")) return;
    const button = document.createElement("button");
    button.type = "button";
    button.id = "schoolDashboardButton";
    button.className = "btn";
    button.textContent = "▦ Dashboard";
    button.addEventListener("click", showSchoolDashboard);
    badge.parentNode?.insertBefore(button, badge);
  }

  function bootDashboard() {
    installStyles();
    installDashboardButton();
    if (can("viewDashboard")) showSchoolDashboard();
  }

  const previousBoot = window.bootUI;
  if (typeof previousBoot === "function") {
    window.bootUI = function(...args) {
      const result = previousBoot.apply(this, args);
      bootDashboard();
      return result;
    };
  } else {
    document.addEventListener("DOMContentLoaded", () => {
      installStyles();
      installDashboardButton();
      if (api()?.state?.profile && can("viewDashboard")) showSchoolDashboard();
    }, { once:true });
  }

  // If the authenticated session was already restored before this script ran,
  // initialise the dashboard once the application shell becomes available.
  document.addEventListener("DOMContentLoaded", () => {
    if (api()?.state?.profile && can("viewDashboard")) bootDashboard();
  }, { once:true });
})();
