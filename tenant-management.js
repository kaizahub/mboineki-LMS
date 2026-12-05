/* Mboineki LMS — tenant management portal.
   Depends on the existing global Supabase client and LMS UI helpers. */
(() => {
  "use strict";

  // The core app publishes its shared state and Supabase client before deferred extensions run.
  const { state, sb } = window.MboinekiLMS || {};
  if (!state || !sb) {
    console.warn("Tenant management is paused until the LMS core and Supabase client are ready.");
    return;
  }

  const PERMISSIONS = [
    ["viewDashboard", "View school dashboard"],
    ["viewCurriculum", "View curriculum"],
    ["viewLessons", "View lessons"],
    ["viewPaidLessons", "View paid lessons"],
    ["admit_learners", "Admit learners"],
    ["manage_learners", "Manage learner accounts"],
    ["manage_teachers", "Manage teachers and tutors"],
    ["manage_content", "Create, edit and delete school lessons"],
    ["grant_content_access", "Grant or revoke learner content access"],
    ["liveStudio", "Use Live Studio"],
    ["camera", "Use camera"],
    ["microphone", "Use microphone"],
    ["screen", "Share screen"],
    ["chat", "Use classroom chat"],
    ["whiteboard", "Use classroom whiteboard"],
    ["sharePlatform", "Share platform links"],
    ["view_reports", "View school reports"],
    ["manage_activity_logs", "Clear recent management activity logs for this school"],
    ["changePassword", "Change own password"],
    ["viewNotifications", "View notifications"],
    ["manage_school_settings", "Manage permitted school settings"],
    ["upload_content", "Upload learning resources"],
    ["edit_own_content", "Edit own uploaded resources"],
    ["delete_own_content", "Delete own uploaded resources"],
    ["publish_content", "Publish own uploaded resources"],
    ["approve_content", "Approve or reject teacher uploads"],
    ["manage_school_content", "Manage all school learning resources"],
    ["manage_account_passwords", "Set or reset temporary passwords for school accounts"],
    ["view_school_spaces", "View authorised school departments and laboratories"],
    ["manage_learning_spaces", "Manage authorised school departments and laboratories"],
    ["manage_space_digital_library", "Manage the digital library"],
    ["manage_space_science_lab", "Manage the digital science laboratory"],
    ["manage_space_geography_lab", "Manage the geography laboratory"],
    ["manage_space_podcast_studio", "Manage the podcast studio"],
    ["manage_space_other_departments", "Manage other authorised departments"],
    ["manage_academic_terms", "Receive and manage school academic terms"],
    ["manage_weekly_content", "Create and publish weekly learning content"],
    ["manage_assessments", "Schedule assessments and manage assessment rubrics"],
    ["view_academic_results", "View learner assessment results"],
    ["manage_results", "Grade assessments and generate academic records"],
    ["manage_enrolments", "Register learners for institution courses and subjects"],
    ["manage_signatures", "Manage official digital signatures"],
    ["manage_checklist_assessments", "Edit saved Checklist Studio assessment templates"],
    ["delete_checklist_assessments", "Delete saved Checklist Studio assessment templates"],
    ["edit_checklist_records", "Edit saved Checklist Studio learner records"],
    ["delete_checklist_records", "Delete saved Checklist Studio learner records"],
  ];

  const DEFAULT_ADMIN_PERMISSIONS = Object.fromEntries(
    PERMISSIONS.map(([key]) => [key, [
      "viewDashboard", "viewCurriculum", "viewLessons", "admit_learners",
      "manage_learners", "manage_enrolments", "grant_content_access", "manage_activity_logs", "changePassword", "viewNotifications"
    ].includes(key)])
  );

  const master = () => state.profile?.platform_role === "MASTER_SUPER_ADMIN";
  const schoolAdmin = () => state.profile?.platform_role === "SCHOOL_ADMIN";
  const escHtml = value => String(value ?? "").replace(/[&<>"']/g, c => ({
    "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"
  }[c]));

  async function invokeTenant(action, payload = {}) {
    const { data, error } = await sb.functions.invoke("tenant-admin", {
      body: { action, ...payload }
    });
    if (error) {
      let message = error.message || "The secure management service could not be reached.";
      try {
        if (error.context && typeof error.context.clone === "function") {
          const detail = await error.context.clone().json();
          if (detail?.error) message = detail.error;
        }
      } catch (_) {}
      throw new Error(message);
    }
    if (data?.error) throw new Error(data.error);
    return data || {};
  }

  function can(permission) {
    if (master()) return true;
    if (schoolAdmin()) {
      const granted = state.profile?.permissions || {};
      if (granted[permission] === true) return true;
      if (permission === "createLessons" || permission === "editLessons" || permission === "deleteLessons") {
        return granted.manage_content === true;
      }
      return false;
    }
    const role = String(state.profile?.role || "STUDENT").toUpperCase();
    const profilePermissions = state.profile?.permissions || {};
    if (Object.prototype.hasOwnProperty.call(profilePermissions, permission)) {
      return profilePermissions[permission] === true;
    }
    const configRole = role === "TUTOR" ? "TUTOR" : "STUDENT";
    return state.config?.permissions?.[configRole]?.[permission] === true;
  }

  // Replace the old single-global-admin permission shortcuts. The Master has
  // unrestricted platform authority; school administrators use explicit grants.
  window.isAdmin = () => master();
  window.isMasterSuperAdmin = () => master();
  window.isSchoolAdmin = () => schoolAdmin();
  window.permissionRole = () => master() ? "ADMIN" : schoolAdmin() ? "SCHOOL_ADMIN" :
    String(state.profile?.role || "STUDENT").toUpperCase();
  window.hasPermission = permission => can(permission);
  window.canManageUsers = () => master() || can("manage_learners") || can("admit_learners") || can("manage_teachers") || can("grant_content_access");
  window.canManageSettings = () => master();
  window.canManageCurriculum = () => master();
  window.canCreateLessons = () => master() || can("createLessons") || can("manage_content");
  window.canEditLessons = () => master() || can("editLessons") || can("manage_content");
  window.canDeleteLessons = () => master() || can("deleteLessons") || can("manage_content");
  window.canOpenLiveStudio = () => master() || can("liveStudio");

  const originalOpenPlatformSettings = window.openPlatformSettings;
  const originalApplyPermissions = window.applyPermissionsToUI;
  window.applyPermissionsToUI = function () {
    if (typeof originalApplyPermissions === "function") originalApplyPermissions();
    const visible = (id, show) => {
      const el = document.getElementById(id);
      if (el) el.classList.toggle("hidden", !show);
    };
    visible("liveStudioButton", master() || can("liveStudio"));
    visible("mainShareButton", master() || can("sharePlatform"));
    visible("sidebarShareButton", master() || can("sharePlatform"));
    visible("passwordButton", master() || can("changePassword"));
    visible("curriculumManagerButton", master());
    visible("addLessonButton", master() || can("manage_content") || can("createLessons"));
    visible("userManagementBtn", window.canManageUsers());
    visible("platformSettingsBtn", master());
    visible("tenantPortalButton", master() || schoolAdmin());
    visible("schoolContentButton", master() || !!state.profile?.school_id);
    ensureContentLibraryButton();
    const tools = document.getElementById("adminTools");
    if (tools) tools.classList.toggle("hidden", !(master() || schoolAdmin() || !!state.profile?.school_id || can("manage_content") || can("createLessons")));
    const badge = document.getElementById("roleBadge");
    if (badge) badge.textContent = master() ? "MASTER SUPER ADMIN" : schoolAdmin() ? "SCHOOL ADMIN" :
      String(state.profile?.role || "LEARNER").toUpperCase();
    const profileRole = document.getElementById("profileRole");
    if (profileRole && (master() || schoolAdmin())) {
      profileRole.textContent = master() ? "MASTER SUPER ADMIN · ALL SCHOOLS" : "SCHOOL ADMINISTRATOR · " + (state.profile?.status || "ACTIVE");
    }
  };

  function ensureContentLibraryButton() {
    const tools = document.getElementById("adminTools");
    if (!tools || document.getElementById("schoolContentButton")) return;
    if (!master() && !state.profile?.school_id) return;
    const button = document.createElement("button");
    button.id = "schoolContentButton";
    button.type = "button";
    button.className = "btn";
    button.textContent = "📚 Learning Resources";
    button.addEventListener("click", () => window.openSchoolContentLibrary());
    tools.appendChild(button);
  }

  function ensurePortalButton() {
    // Keep the school-management entry point in the always-visible dashboard header,
    // not inside the role-dependent Admin/Tutor Tools section.
    const headerTools = document.querySelector(".banner .row.wrap");
    if (!headerTools) return;
    let button = document.getElementById("tenantPortalButton");
    if (!button) {
      button = document.createElement("button");
      button.id = "tenantPortalButton";
      button.type = "button";
      button.className = "btn primary";
      button.addEventListener("click", () => openTenantManagementPortal("overview"));
    }
    button.textContent = master() ? "🏫 Master Management Portal" : "🏫 School Management Portal";
    button.title = master()
      ? "Open platform-wide school management"
      : "Open your school's management workspace";
    // If it existed in the old toolbar, move it rather than create a duplicate.
    if (button.parentElement !== headerTools) headerTools.prepend(button);
  }

  const originalBootUI = window.bootUI;
  window.bootUI = function () {
    if (typeof originalBootUI === "function") originalBootUI();
    ensurePortalButton();
    window.applyPermissionsToUI();
  };

  async function loadSchools() {
    const { data, error } = await sb.from("schools")
      .select("id,name,slug,status,contact_email,logo_path,created_at,school_nature")
      .order("name");
    if (error) throw error;
    return data || [];
  }

  async function loadProfiles() {
    let query = sb.from("profiles")
      .select("id,name,email,role,platform_role,school_id,status,permissions")
      .order("name");
    if (!master()) query = query.eq("school_id", state.profile.school_id);
    const { data, error } = await query;
    if (error) throw error;
    return data || [];
  }

  async function openTenantManagementPortal(tab = "overview") {
    if (!master() && !schoolAdmin()) {
      toast("You are not authorised to open this management portal.", "err");
      return;
    }
    try {
      const [schools, profiles] = await Promise.all([loadSchools(), loadProfiles()]);
      const schoolMap = new Map(schools.map(s => [s.id, s]));
      const firstActiveSchoolId = schools.find(s => s.status === "ACTIVE")?.id || "";
      const selectedSchoolId = master()
        ? (schools.some(s => s.id === state.activeSchoolId && s.status === "ACTIVE") ? state.activeSchoolId : firstActiveSchoolId)
        : state.profile.school_id;
      if (master() && state.activeSchoolId !== selectedSchoolId) state.activeSchoolId = selectedSchoolId;
      const selectedSchool = schoolMap.get(selectedSchoolId);
      let auditRows = [];
      if (master() || can("view_reports") || can("manage_activity_logs")) {
        let auditQuery = sb.from("tenant_audit_logs")
          .select("id,school_id,action,details,created_at")
          .order("created_at", { ascending: false }).limit(20);
        if (!master()) auditQuery = auditQuery.eq("school_id", state.profile.school_id);
        const auditResult = await auditQuery;
        if (!auditResult.error) auditRows = auditResult.data || [];
      }
      const counts = profiles.reduce((out, profile) => {
        out[profile.school_id] = out[profile.school_id] || { learners: 0, teachers: 0, admins: 0 };
        if (["STUDENT", "STUDENT_FREE"].includes(String(profile.role || "").toUpperCase())) out[profile.school_id].learners++;
        else if (profile.role === "TUTOR") out[profile.school_id].teachers++;
        else if (profile.platform_role === "SCHOOL_ADMIN") out[profile.school_id].admins++;
        return out;
      }, {});
      const availableSchools = schools.filter(s => s.status === "ACTIVE");
      const schoolOptions = master() ? availableSchools.map(s =>
        `<option value="${escHtml(s.id)}" ${s.id === selectedSchoolId ? "selected" : ""}>${escHtml(s.name)}</option>`
      ).join("") : `<option value="${escHtml(state.profile.school_id)}">${escHtml(selectedSchool?.name || "My school")}</option>`;

      const schoolCards = master() ? `
        <section class="panel">
          <h3>🏫 Schools on the platform</h3>
          <div class="grid">
            ${schools.map(s => {
              const c = counts[s.id] || { learners: 0, teachers: 0, admins: 0 };
              return `<div class="item" style="align-items:stretch;flex-direction:column;gap:12px">
                <div style="min-width:0;width:100%">
                  <div class="row wrap" style="align-items:center;gap:10px"><img src="${s.logo_path ? escHtml(sb.storage.from("school-logos").getPublicUrl(s.logo_path).data.publicUrl) : ""}" alt="" style="width:52px;height:52px;flex:0 0 52px;object-fit:contain;border-radius:8px;display:${s.logo_path ? "block" : "none"}"><strong>${escHtml(s.name)}</strong></div><br>
                  <small class="muted">${escHtml(s.slug)} · ${escHtml(s.contact_email || "No contact email")}</small><br><small class="muted">Institution type: ${escHtml(s.school_nature || "UNCLASSIFIED")}</small><br><div class="row wrap" style="margin-top:8px"><select id="schoolNature_${escHtml(s.id)}" aria-label="Institution type"><option value="UNCLASSIFIED" ${!s.school_nature||s.school_nature==="UNCLASSIFIED"?"selected":""}>Unclassified</option><option value="PRIMARY" ${s.school_nature==="PRIMARY"?"selected":""}>Primary School</option><option value="SECONDARY" ${s.school_nature==="SECONDARY"?"selected":""}>Secondary School</option><option value="COLLEGE" ${s.school_nature==="COLLEGE"?"selected":""}>College</option><option value="UNIVERSITY" ${s.school_nature==="UNIVERSITY"?"selected":""}>University</option></select><button class="btn purple" type="button" onclick="tenantSetSchoolNature('${escHtml(s.id)}',document.getElementById('schoolNature_${escHtml(s.id)}').value)">Save type</button></div>
                  <small class="muted">${c.admins} admins · ${c.learners} learners · ${c.teachers} teachers</small><br>
                  <span class="status ${s.status === "ACTIVE" ? "" : "disabled"}">${escHtml(s.status)}</span>
                </div>
                <div class="row wrap" style="width:100%;justify-content:flex-start;gap:8px;position:relative;z-index:1">
                  <button class="btn" type="button" onclick="tenantOpenAdminInvite('${escHtml(s.id)}')">Add admin</button>
                  <label class="btn" style="cursor:pointer">Upload logo<input type="file" accept="image/png,image/jpeg,image/webp" hidden onchange="tenantUploadSchoolLogo('${escHtml(s.id)}',this.files[0])"></label>
                  ${s.status === "DELETED" ? `
                    <button class="btn success" type="button" onclick="tenantSetSchoolStatus('${escHtml(s.id)}','ACTIVE')">Restore school</button>
                  ` : `
                    ${s.status !== "ACTIVE" ? `<button class="btn success" type="button" onclick="tenantSetSchoolStatus('${escHtml(s.id)}','ACTIVE')">Enable</button>` : ""}
                    ${s.status !== "DISABLED" ? `<button class="btn warn" type="button" onclick="tenantSetSchoolStatus('${escHtml(s.id)}','DISABLED')">Disable</button>` : ""}
                    ${s.status !== "SUSPENDED" ? `<button class="btn danger" type="button" onclick="tenantSetSchoolStatus('${escHtml(s.id)}','SUSPENDED')">Suspend</button>` : ""}
                    <button class="btn danger" type="button" onclick="tenantDeleteSchool('${escHtml(s.id)}','${escHtml(s.name)}')">Delete</button>
                  `}
                </div>
              </div>`;
            }).join("") || '<p class="muted">No schools have been created yet.</p>'}
          </div>
        </section>` : `
        <section class="panel">
          <h3>My school</h3>
          <p><strong>${escHtml(selectedSchool?.name || "School")}</strong></p>
          <p class="muted">School status: ${escHtml(selectedSchool?.status || "ACTIVE")}</p>
          <p class="muted">Your permissions are assigned and regulated by the Master Super Admin.</p>
          ${selectedSchool?.logo_path ? `<img src="${escHtml(sb.storage.from("school-logos").getPublicUrl(selectedSchool.logo_path).data.publicUrl)}" alt="School logo" style="max-width:120px;max-height:100px;object-fit:contain">` : ""}
        </section>`;

      const schoolDetails = selectedSchool && (master() || can("manage_school_settings")) ? `
        <section class="panel">
          <h3>🏫 School profile</h3>
          <form onsubmit="tenantUpdateSchoolDetails(event,'${escHtml(selectedSchool.id)}')">
            <label>School name</label><input id="tenantEditSchoolName" required minlength="2" value="${escHtml(selectedSchool.name)}">
            <label>School contact email</label><input id="tenantEditSchoolEmail" type="email" autocomplete="email" value="${escHtml(selectedSchool.contact_email || "")}">
            <button class="btn primary" type="submit">Save school details</button>
          </form>
        </section>` : "";

      const mayClearActivity = master() || can("manage_activity_logs");
      const activityClearControls = master()
        ? `<div class="row wrap" style="gap:8px;margin:10px 0 14px">
            <button class="btn warn" type="button" ${selectedSchoolId ? "" : "disabled"} onclick="tenantClearManagementActivityLogs('${escHtml(selectedSchoolId)}')">Clear selected school's logs</button>
            <button class="btn danger" type="button" onclick="tenantClearManagementActivityLogs(null)">Clear all platform logs</button>
          </div>`
        : (mayClearActivity
          ? `<div class="row wrap" style="gap:8px;margin:10px 0 14px">
              <button class="btn danger" type="button" onclick="tenantClearManagementActivityLogs()">Clear my school's logs</button>
            </div>`
          : "");
      const auditSection = (master() || can("view_reports") || mayClearActivity) ? `
        <section class="panel">
          <div class="row wrap" style="justify-content:space-between;align-items:center">
            <h3>🧾 Recent management activity</h3>
            ${master() ? '<small class="muted">Platform-wide oversight</small>' : ''}
          </div>
          ${activityClearControls}
          <div class="list" style="max-height:260px;overflow:auto">
            ${(master() || can("view_reports") || mayClearActivity ? auditRows.map(row => `<div class="item">
              <div><strong>${escHtml(row.action)}</strong><br>
              <small class="muted">${escHtml(schoolMap.get(row.school_id)?.name || "Platform")} · ${escHtml(new Date(row.created_at).toLocaleString())}</small><br>
              <small class="muted">${escHtml(JSON.stringify(row.details || {}))}</small></div>
            </div>`).join("") : "") || '<p class="muted">No management activity is available to display.</p>'}
          </div>
          ${mayClearActivity ? '<p class="small muted">Clearing activity logs does not affect school accounts, lessons, resources, assessments or other LMS records. A protected clearing record is retained for oversight.</p>' : ""}
        </section>` : "";

      const createSchool = master() ? `
        <section class="panel">
          <h3>➕ Register a new school</h3>
          <form onsubmit="tenantCreateSchool(event)">
            <div class="grid">
              <div><label>School name</label><input id="tenantSchoolName" required minlength="2" placeholder="e.g. Green Valley Secondary School"></div>
              <div><label>Nature of institution</label><select id="tenantSchoolNature" required><option value="">Choose institution type</option><option value="PRIMARY">Primary School</option><option value="SECONDARY">Secondary School</option><option value="COLLEGE">College</option><option value="UNIVERSITY">University</option></select><p class="small muted">This determines which global academic structure is available to the institution.</p></div>
              <div><label>Contact email (optional)</label><input id="tenantSchoolEmail" type="email" placeholder="school@example.com"></div>
            </div>
            <div class="grid">
              <div><label>School URL identifier (optional — not the website address)</label><input id="tenantSchoolSlug" placeholder="Leave blank to use the school name" autocomplete="off"><p class="small muted">Leave this blank to generate an identifier from the school name. Do not enter a website address or domain here; this field is only for the school's internal URL identifier.</p></div>
              <div><label>First school administrator name</label><input id="tenantFirstAdminName" placeholder="Administrator full name"></div>
            </div>
            <label>First school administrator email (optional)</label>
            <input id="tenantFirstAdminEmail" type="email" autocomplete="email" placeholder="admin@school.com">
            <label>Temporary password for first administrator</label>
            <input id="tenantFirstAdminPassword" type="password" minlength="8" autocomplete="new-password">
            <p class="small muted">If an administrator email is supplied, an invitation will be sent after the school is created.</p>
            <button class="btn primary" id="tenantCreateSchoolButton" type="submit">Create school</button>
          </form>
        </section>` : "";

      const createUser = `
        <section class="panel">
          <h3>➕ Admit a user</h3>
          <form onsubmit="tenantCreateUser(event)">
            ${master() ? `<label>School</label><select id="tenantUserSchool" required>${schoolOptions}</select>` : ""}
            <div class="grid">
              <div><label>Full name</label><input id="tenantUserName" required minlength="2"></div>
              <div><label>Email address</label><input id="tenantUserEmail" type="email" autocomplete="email" required></div>
            </div>
            <label>Account type</label>
            <select id="tenantUserRole">
              <option value="STUDENT">Learner</option>
              ${master() || can("manage_teachers") ? '<option value="TUTOR">Teacher / Tutor</option>' : ""}
              ${master() ? '<option value="SCHOOL_ADMIN">School Administrator</option>' : ""}
            </select>
            ${(master() || can("manage_account_passwords")) ? `<label>Temporary password (minimum 8 characters)</label><input id="tenantUserTemporaryPassword" type="password" minlength="8" required autocomplete="new-password">` : ""}
            <button class="btn success" type="submit">Create account / send invitation</button>
            <p class="small muted">The user receives an invitation email to set their password. School administrators can admit only the account types allowed by their permissions.</p>
          </form>
        </section>`;

      const targetUserId = master() ? state.masterTargetUserId : null;
      const displayProfiles = targetUserId ? [...profiles].sort((a,b)=>(a.id===targetUserId?-1:b.id===targetUserId?1:0)) : profiles;
      const accountRows = displayProfiles.map(profile => {
        const isMasterAccount = profile.platform_role === "MASTER_SUPER_ADMIN";
        const isLearner = ["STUDENT", "STUDENT_FREE"].includes(String(profile.role || "").toUpperCase());
        const canToggle = master() ? !isMasterAccount : profile.platform_role !== "SCHOOL_ADMIN" &&
          (profile.role === "TUTOR" ? can("manage_teachers") : isLearner && can("manage_learners"));
        const canDelete = master() ? !isMasterAccount : schoolAdmin() && isLearner && can("manage_learners");
        const canGrant = (master() || can("grant_content_access")) && isLearner;
        const status = String(profile.status || "ACTIVE").toUpperCase();
        const accountTypeLabel = String(profile.role || "").toUpperCase() === "TUTOR" ? "teacher" : "learner";
        const activationLabel = status === "PENDING" ? "Approve " + accountTypeLabel : status === "SUSPENDED" ? "Reactivate account" : "Enable account";
        return `<div class="item" style="align-items:flex-start;${profile.id===targetUserId?"border:2px solid #8b5cf6;background:#20183a":""}">
          <div style="min-width:0;flex:1">
            <strong>${escHtml(profile.name || "User")}</strong><br>
            <small class="muted">${escHtml(profile.email || "")} · ${escHtml(profile.platform_role === "MASTER_SUPER_ADMIN" ? "MASTER SUPER ADMIN" : profile.platform_role === "SCHOOL_ADMIN" ? "SCHOOL ADMIN" : (profile.role || "STUDENT"))}</small><br>
            <small class="muted">${escHtml(schoolMap.get(profile.school_id)?.name || (isMasterAccount ? "Platform owner" : ""))}</small>
            <span class="status ${status === "ACTIVE" ? "" : "disabled"}">${escHtml(status)}</span>
          </div>
          <div class="row wrap">
            ${master() && status === "PENDING" && !profile.school_id ? `<div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center"><select id="pendingSchool_${escHtml(profile.id)}" aria-label="Assign institution to pending account"><option value="">Assign institution…</option>${availableSchools.map(s => `<option value="${escHtml(s.id)}">${escHtml(s.name)}</option>`).join("")}</select><button class="btn purple" type="button" onclick="tenantAssignPendingSchool('${escHtml(profile.id)}')">Assign institution</button></div>` : ""}
            ${(master() || (schoolAdmin() && can("manage_account_passwords"))) && profile.platform_role !== "MASTER_SUPER_ADMIN" ? `<button class="btn warn" type="button" data-user-id="${escHtml(profile.id)}" onclick="tenantSetTemporaryPassword(this.dataset.userId)">Set temporary password</button>` : ""}
            ${canToggle && status !== "ACTIVE" ? `<button class="btn success" type="button" onclick="tenantSetUserStatus('${escHtml(profile.id)}','ACTIVE')">${escHtml(activationLabel)}</button>` : ""}
            ${canToggle && status === "ACTIVE" ? `<button class="btn warn" type="button" onclick="tenantSetUserStatus('${escHtml(profile.id)}','SUSPENDED')">Suspend</button>
              <button class="btn danger" type="button" onclick="tenantSetUserStatus('${escHtml(profile.id)}','DISABLED')">Disable</button>` : ""}
            ${canDelete ? `<button class="btn danger" type="button" onclick="tenantDeleteUser('${escHtml(profile.id)}','${escHtml(profile.name || profile.email || "this learner")}')">Delete</button>` : ""}
            ${master() && profile.platform_role === "SCHOOL_ADMIN" ? `<button class="btn purple" type="button" onclick="tenantEditPermissions('${escHtml(profile.id)}')">Permissions</button>` : ""}
            ${(master() || (schoolAdmin() && can("manage_teachers"))) && profile.role === "TUTOR" ? `<button class="btn purple" type="button" onclick="tenantEditTeacherPermissions('${escHtml(profile.id)}')">Teacher powers</button>` : ""}
            ${canGrant ? `<button class="btn primary" type="button" onclick="tenantManageLessonAccess('${escHtml(profile.id)}','${escHtml(profile.name || profile.email || "Learner")}')">Content access</button>` : ""}
          </div>
        </div>`;
      }).join("");

      openModalContent(`
        <div class="row wrap" style="justify-content:space-between">
          <div><h2>🏫 ${master() ? "Master Management Portal" : "School Management Portal"}</h2>
            <p class="muted">${master() ? "Central control of every school, administrator and tenant account." : "Manage your school's users and permitted learning activities."}</p>
          </div>
          <button class="btn" type="button" onclick="closeModal()">Close</button>
        </div>
        ${master() ? `<section class="panel">
          <h3>Current school workspace</h3>
          <label>Select the school whose lessons you want to manage</label>
          <select id="tenantActiveSchool" onchange="tenantSelectSchool(this.value)">
            ${availableSchools.map(s => `<option value="${escHtml(s.id)}" ${s.id === selectedSchoolId ? "selected" : ""}>${escHtml(s.name)}</option>`).join("") || '<option value="">No active schools available</option>'}
          </select>
          <p class="small muted">Changing this selection sets the destination for new lessons created by the Master Super Admin. It does not move existing lessons.</p>
        </section>` : ""}
        ${schoolCards}
        ${schoolDetails}
        ${createSchool}
        ${createUser}
        <section class="panel">
          <div class="row wrap" style="justify-content:space-between">
            <h3>👥 Accounts and learners</h3>
            <div class="row wrap"><button class="btn" type="button" onclick="openTenantManagementPortal('users')">Refresh</button>${targetUserId?'<button class="btn purple" type="button" onclick="tenantClearMasterTargetUser()">Clear selected account</button>':""}</div>
          </div>
          <div class="list" style="max-height:440px;overflow:auto">
            ${accountRows || '<p class="muted">No accounts are visible to this administrator yet.</p>'}
          </div>
        </section>
        ${auditSection}
        ${master() ? `<section class="panel"><h3>Platform oversight</h3>
          <p class="muted">The platform master controls school creation, school status, administrator appointments and each administrator's permission set. School administrators cannot grant themselves privileges or view another tenant.</p>
          <p class="small muted">Existing users and lessons remain assigned to the initial “Mboineki LMS — Existing School” tenant until you reorganise them.</p>
        </section>` : ""}
      `);
    } catch (error) {
      console.error("Tenant portal error:", error);
      toast("Could not load the management portal: " + (error.message || "Unknown error"), "err");
    }
  }

  window.tenantClearMasterTargetUser=()=>{if(!master())return;delete state.masterTargetUserId;openTenantManagementPortal("users");};
  window.openTenantManagementPortal = openTenantManagementPortal;
  window.openUserManagementModal = () => openTenantManagementPortal("users");
  window.tenantClearManagementActivityLogs = async schoolId => {
    if (!master() && !(schoolAdmin() && can("manage_activity_logs"))) {
      return toast("The Master Super Admin has not delegated permission to clear management activity logs.", "err");
    }
    const targetSchoolId = master() ? (schoolId || null) : state.profile.school_id;
    if (!master() && !targetSchoolId) return toast("Your account is not assigned to a school.", "err");
    const scopeLabel = targetSchoolId ? "the selected school's" : "all platform";
    const confirmed = window.confirm(
      "Clear " + scopeLabel + " recent management activity logs? This permanently removes only the selected activity entries. School accounts, lessons, learning resources, assessments and all other LMS data will remain untouched. A protected clearing record will be retained."
    );
    if (!confirmed) return;
    try {
      const result = await invokeTenant("clear_management_activity_logs", { school_id: targetSchoolId });
      toast("Activity logs cleared. " + Number(result.deleted_count || 0) + " record(s) removed.");
      await openTenantManagementPortal("overview");
    } catch (error) {
      toast(error.message || "Could not clear management activity logs.", "err");
    }
  };


  window.tenantSelectSchool = async schoolId => {
    if (!master()) return;
    state.activeSchoolId = schoolId;
    try { await refreshData(); await openTenantManagementPortal("overview"); }
    catch (error) { toast(error.message || "Could not switch school workspace.", "err"); }
  };

  window.tenantCreateSchool = async event => {
    event.preventDefault();
    if (!master()) return toast("Only the Master Super Admin can create schools.", "err");
    const name = document.getElementById("tenantSchoolName").value.trim();
    const schoolNature = document.getElementById("tenantSchoolNature")?.value || "";
    const contactEmail = document.getElementById("tenantSchoolEmail").value.trim();
    const slug = document.getElementById("tenantSchoolSlug").value.trim();
    const adminName = document.getElementById("tenantFirstAdminName").value.trim();
    const adminEmail = document.getElementById("tenantFirstAdminEmail").value.trim();
    const adminPassword = document.getElementById("tenantFirstAdminPassword").value;
    const submitButton = event.submitter || event.currentTarget.querySelector('button[type="submit"]');
    if (slug && /(?:https?:\/\/|www\.|[a-z0-9-]+\.[a-z]{2,}(?:\/|$))/i.test(slug)) {
      return toast("Enter only a short school URL identifier, not a website address. Leave this field blank to generate it from the school name.", "err");
    }
    if (adminEmail && adminPassword.length < 8) return toast("Provide a temporary password of at least 8 characters for the first administrator.", "err");
    if (adminEmail && !adminName) return toast("Enter the first administrator name or leave the email blank.", "err");
    let createdSchool = null;
    if (submitButton) { submitButton.disabled = true; submitButton.textContent = "Creating school…"; }
    try {
      const result = await invokeTenant("create_school", { name, slug, contact_email: contactEmail, school_nature: schoolNature });
      // The tenant-admin function must return { school: { id, ... } }.
      // Validate its response before reading school.id so a stale/mismatched
      // Edge Function deployment produces an actionable message, not a crash.
      createdSchool = result?.school;
      if (!createdSchool || typeof createdSchool.id !== "string" || !createdSchool.id.trim()) {
        console.error("Unexpected create_school response; expected { school: { id } }.", {
          response: result,
          responseKeys: result && typeof result === "object" ? Object.keys(result) : [],
          hasSchool: !!createdSchool
        });
        const serviceMessage = typeof result?.message === "string" ? result.message.trim() : "";
        throw new Error(
          "The school creation service returned an unexpected response."
          + (serviceMessage ? " Supabase says: " + serviceMessage : "")
          + " Do not submit again until you confirm whether the school was created."
        );
      }
      state.activeSchoolId = createdSchool.id;
      if (adminEmail) {
        if (!adminName) throw new Error("The school was created. Enter the first administrator's name and create the administrator separately.");
        await invokeTenant("create_user", {
          school_id: createdSchool.id, name: adminName, email: adminEmail,
          role: "SCHOOL_ADMIN", permissions: DEFAULT_ADMIN_PERMISSIONS, temporary_password: adminPassword
        });
      }
      await openTenantManagementPortal("overview");
      toast(adminEmail
        ? `${createdSchool.name || name} was created successfully. The school administrator account was also created.`
        : `${createdSchool.name || name} was created successfully.`);
    } catch (error) {
      if (createdSchool) {
        try { await openTenantManagementPortal("overview"); } catch (refreshError) { console.error("Could not refresh the school portal:", refreshError); }
        toast(`${createdSchool.name || name} was created, but the next step failed: ${error.message || "Unknown error"}. Do not create the school again; manage the administrator separately.`, "err");
      } else {
        toast(error.message || "Could not create the school.", "err");
      }
    } finally {
      const currentButton = document.getElementById("tenantCreateSchoolButton");
      if (currentButton) { currentButton.disabled = false; currentButton.textContent = "Create school"; }
    }
  };

  window.tenantSetSchoolNature = async (schoolId, schoolNature) => {
    if (!master()) return toast("Only the Master Super Admin can change an institution's nature.", "err");
    const value = String(schoolNature || "").toUpperCase();
    if (!["PRIMARY","SECONDARY","COLLEGE","UNIVERSITY"].includes(value)) return toast("Choose a valid institution type.", "err");
    if (!window.confirm("Change this school's nature to " + value + "? Its academic navigation and available curriculum will change accordingly. Existing academic records will be preserved.")) return;
    try {
      await invokeTenant("set_school_nature", { school_id: schoolId, school_nature: value });
      if (state.activeSchoolId === schoolId) {
        state.schoolNature = value;
        await refreshData();
      }
      toast("Institution type updated. Academic structure refreshed.");
      await openTenantManagementPortal("overview");
    } catch (error) { toast(error.message || "Could not update institution type.", "err"); }
  };

  window.tenantOpenAdminInvite = schoolId => {
    if (!master()) return;
    openModalContent(`
      <h2>Appoint school administrator</h2>
      <form onsubmit="tenantCreateAdminForSchool(event,'${escHtml(schoolId)}')">
        <label>Administrator full name</label><input id="tenantAdminName" required>
        <label>Administrator email</label><input id="tenantAdminEmail" type="email" autocomplete="email" required>
        <label>Temporary password (minimum 8 characters)</label><input id="tenantAdminPassword" type="password" minlength="8" required autocomplete="new-password">
        <p class="muted small">The invitation is sent by email. You can regulate the administrator's powers after the account is created.</p>
        <button class="btn primary">Send administrator invitation</button>
      </form>`);
  };

  window.tenantCreateAdminForSchool = async (event, schoolId) => {
    event.preventDefault();
    try {
      await invokeTenant("create_user", {
        school_id: schoolId,
        name: document.getElementById("tenantAdminName").value.trim(),
        email: document.getElementById("tenantAdminEmail").value.trim(),
        role: "SCHOOL_ADMIN",
        permissions: DEFAULT_ADMIN_PERMISSIONS,
        temporary_password: document.getElementById("tenantAdminPassword").value
      });
      toast("School administrator invitation sent.");
      await openTenantManagementPortal("overview");
    } catch (error) { toast(error.message || "Could not invite the administrator.", "err"); }
  };

  window.tenantCreateUser = async event => {
    event.preventDefault();
    const role = document.getElementById("tenantUserRole").value;
    const schoolId = master() ? document.getElementById("tenantUserSchool").value : state.profile.school_id;
    try {
      await invokeTenant("create_user", {
        school_id: schoolId,
        name: document.getElementById("tenantUserName").value.trim(),
        email: document.getElementById("tenantUserEmail").value.trim(),
        role,
        temporary_password: document.getElementById("tenantUserTemporaryPassword")?.value || ""
      });
      toast(document.getElementById("tenantUserTemporaryPassword")?.value ? "Account created. The user must change the temporary password at first login." : "Invitation sent. The new user must accept the email invitation to activate their account.");
      await openTenantManagementPortal("users");
    } catch (error) { toast(error.message || "Could not create the account.", "err"); }
  };

  window.tenantSetTemporaryPassword = async (userId, displayName) => {
    if (!master() && !(schoolAdmin() && can("manage_account_passwords"))) return toast("The Master Super Admin has not authorised your account to set temporary passwords.", "err");
    const password = window.prompt("Enter a temporary password of at least 8 characters for " + (displayName || userId) + ". The user must change it at next login:");
    if (password === null) return;
    if (password.length < 8) return toast("Use a password with at least 8 characters.", "err");
    try { await invokeTenant("set_temporary_password", { user_id: userId, temporary_password: password }); toast("Temporary password set. The user must change it at next login."); }
    catch (error) { toast(error.message || "Could not set the temporary password.", "err"); }
  };

  window.tenantUploadSchoolLogo = async (schoolId, file) => {
    if (!master()) return toast("Only the Master Super Admin can upload school logos.", "err");
    if (!file) return;
    if (!["image/png","image/jpeg","image/webp","image/svg+xml"].includes(file.type) || file.size > 5 * 1024 * 1024) {
      return toast("Choose a PNG, JPEG, WebP or SVG logo smaller than 5 MB.", "err");
    }
    try {
      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
      const path = schoolId + "/" + Date.now() + "-" + safeName;
      const { error } = await sb.storage.from("school-logos").upload(path, file, { upsert: false, contentType: file.type });
      if (error) throw error;
      await invokeTenant("set_school_logo", { school_id: schoolId, logo_path: path });
      toast("School logo uploaded successfully.");
      await openTenantManagementPortal("overview");
    } catch (error) { toast(error.message || "Could not upload school logo.", "err"); }
  };

  window.tenantUpdateSchoolDetails = async (event, schoolId) => {
    event.preventDefault();
    const name = document.getElementById("tenantEditSchoolName").value.trim();
    const contactEmail = document.getElementById("tenantEditSchoolEmail").value.trim();
    try {
      await invokeTenant("update_school_details", {
        school_id: schoolId, name, contact_email: contactEmail
      });
      toast("School profile updated.");
      await openTenantManagementPortal("overview");
    } catch (error) { toast(error.message || "Could not update school details.", "err"); }
  };

  window.tenantAssignPendingSchool = async (userId) => {
    if (!master()) return toast("Only the Master Super Admin can assign institutions to pending registrations.", "err");
    const select = document.getElementById("pendingSchool_" + userId);
    const schoolId = select?.value || "";
    if (!schoolId) return toast("Choose an active institution first.", "err");
    const institutionName = select.options[select.selectedIndex]?.text || "the selected institution";
    if (!window.confirm("Assign this pending registration to " + institutionName + "?")) return;
    try {
      await invokeTenant("assign_pending_user_school", { user_id: userId, school_id: schoolId });
      toast("Institution assigned. You can now approve the account.");
      await openTenantManagementPortal("users");
    } catch (error) { toast(error.message || "Could not assign institution.", "err"); }
  };

  window.tenantSetUserStatus = async (userId, status) => {
    const normalizedStatus = String(status || "").toUpperCase();
    const actionLabel = normalizedStatus === "ACTIVE" ? "approve or re-enable" : normalizedStatus === "SUSPENDED" ? "suspend" : "disable";
    if (!window.confirm("Are you sure you want to " + actionLabel + " this account?")) return;
    try {
      await invokeTenant("set_user_status", { user_id: userId, status: normalizedStatus });
      const successMessage = normalizedStatus === "ACTIVE" ? "Account approved or re-enabled successfully." : normalizedStatus === "SUSPENDED" ? "Account suspended successfully." : "Account disabled successfully.";
      toast(successMessage);
      await openTenantManagementPortal("users");
    } catch (error) { toast(error.message || "Could not change account status.", "err"); }
  };

  window.tenantDeleteUser = async (userId, displayName) => {
    const confirmed = window.confirm("Permanently delete " + displayName + "? This removes their LMS account and cannot be undone.");
    if (!confirmed) return;
    try {
      await invokeTenant("delete_user", { user_id: userId });
      toast("Account permanently deleted.");
      await openTenantManagementPortal("users");
    } catch (error) { toast(error.message || "Could not delete this account.", "err"); }
  };

  window.tenantSetSchoolStatus = async (schoolId, status) => {
    if (!master()) return toast("Only the Master Super Admin can change school status.", "err");
    const labels = { ACTIVE: "enable", DISABLED: "disable", PAUSED: "pause", SUSPENDED: "suspend" };
    const action = labels[String(status).toUpperCase()];
    if (!action) return toast("Choose a valid school action.", "err");
    if (status !== "ACTIVE" && !window.confirm("Are you sure you want to " + action + " this school? Its records will be preserved, but school users will lose access until it is enabled again.")) return;
    try {
      await invokeTenant("set_school_status", { school_id: schoolId, status });
      const completedLabels = { ACTIVE: "enabled", DISABLED: "disabled", PAUSED: "paused", SUSPENDED: "suspended" };
      toast("School " + (completedLabels[String(status).toUpperCase()] || "updated") + " successfully.");
      if (state.activeSchoolId === schoolId && status !== "ACTIVE") state.activeSchoolId = null;
      await openTenantManagementPortal("overview");
    } catch (error) { toast(error.message || "Could not change school status.", "err"); }
  };

  window.tenantDeleteSchool = async (schoolId, schoolName) => {
    if (!master()) return toast("Only the Master Super Admin can delete a school.", "err");
    const confirmed = window.confirm(
      "Delete " + schoolName + "? This is a safe archive, not a permanent data erasure. All learners, staff, lessons, resources and records will be retained, but nobody in the school will be able to access them. You can restore the school later."
    );
    if (!confirmed) return;
    try {
      await invokeTenant("delete_school", { school_id: schoolId });
      if (state.activeSchoolId === schoolId) state.activeSchoolId = null;
      toast("School archived. Its data has been preserved and can be restored.");
      await openTenantManagementPortal("overview");
    } catch (error) { toast(error.message || "Could not archive this school.", "err"); }
  };

  window.tenantEditPermissions = async userId => {
    if (!master()) return toast("Only the Master Super Admin can assign administrator powers.", "err");
    try {
      const { data, error } = await sb.from("profiles").select("id,name,email,permissions").eq("id", userId).single();
      if (error) throw error;
      const current = data.permissions || {};
      openModalContent(`
        <h2>Regulate administrator powers</h2>
        <p class="muted">${escHtml(data.name || data.email)} — ${escHtml(data.email)}</p>
        <form onsubmit="tenantSavePermissions(event,'${escHtml(userId)}')">
          <div class="permission-grid">
            ${PERMISSIONS.map(([key,label]) => `<label class="permission-item">
              <input type="checkbox" data-tenant-permission="${key}" ${current[key] === true ? "checked" : ""}>
              <span>${escHtml(label)}</span>
            </label>`).join("")}
          </div>
          <div class="row wrap" style="justify-content:flex-end;margin-top:18px">
            <button type="button" class="btn" onclick="closeModal()">Cancel</button>
            <button class="btn primary">Save permissions</button>
          </div>
        </form>`);
    } catch (error) { toast(error.message || "Could not load permissions.", "err"); }
  };

  const TEACHER_PERMISSIONS = [
    ["viewCurriculum","View curriculum"],["viewLessons","View lessons"],
    ["viewPaidLessons","View paid lessons"],["createLessons","Create lessons"],["editLessons","Edit lessons"],["deleteLessons","Delete lessons"],["upload_content","Upload learning resources"],
    ["edit_own_content","Edit own uploaded resources"],["delete_own_content","Delete own uploaded resources"],
    ["publish_content","Publish own uploaded resources"],["liveStudio","Use Live Studio"],
    ["camera","Use camera"],["microphone","Use microphone"],["screen","Share screen"],
    ["chat","Use classroom chat"],["whiteboard","Use classroom whiteboard"],
    ["sharePlatform","Share platform links"],["changePassword","Change own password"],
    ["viewNotifications","View notifications"],["view_school_spaces","View authorised school spaces"],
    ["manage_space_digital_library","Manage Digital Library"],["manage_space_science_lab","Manage Science Laboratory"],
    ["manage_space_geography_lab","Manage Geography Laboratory"],["manage_space_podcast_studio","Manage Podcast Studio"],
    ["manage_space_other_departments","Manage other authorised departments"]
  ];

  window.tenantEditTeacherPermissions = async userId => {
    if (!master() && !can("manage_teachers")) return toast("You are not authorised to manage teacher permissions.", "err");
    try {
      const { data, error } = await sb.from("profiles").select("id,name,email,permissions").eq("id", userId).single();
      if (error) throw error;
      const current = data.permissions || {};
      openModalContent(`
        <h2>Teacher permissions</h2>
        <p class="muted">${escHtml(data.name || data.email)} — ${escHtml(data.email)}</p>
        <p class="small muted">You may grant only powers delegated to your school by the Master Super Admin. Account-management and administrator-appointment powers are never delegated to teachers.</p>
        <form onsubmit="tenantSaveTeacherPermissions(event,'${escHtml(userId)}')">
          <div class="permission-grid">
            ${TEACHER_PERMISSIONS.map(([key,label]) => {
              const permitted = master() || can(key);
              return `<label class="permission-item"><input type="checkbox" data-teacher-permission="${key}" ${current[key] === true ? "checked" : ""} ${permitted ? "" : "disabled"}><span>${escHtml(label)}${permitted ? "" : " (not delegated)"}</span></label>`;
            }).join("")}
          </div>
          <div class="row wrap" style="justify-content:flex-end;margin-top:18px">
            <button type="button" class="btn" onclick="closeModal()">Cancel</button>
            <button class="btn primary">Save teacher permissions</button>
          </div>
        </form>`);
    } catch (error) { toast(error.message || "Could not load teacher permissions.", "err"); }
  };

  window.tenantSaveTeacherPermissions = async (event, userId) => {
    event.preventDefault();
    const permissions = {};
    document.querySelectorAll("[data-teacher-permission]").forEach(el => {
      permissions[el.dataset.teacherPermission] = el.checked;
    });
    try {
      await invokeTenant("set_teacher_permissions", { user_id: userId, permissions });
      toast("Teacher permissions updated.");
      await openTenantManagementPortal("users");
    } catch (error) { toast(error.message || "Could not save teacher permissions.", "err"); }
  };

  window.tenantSavePermissions = async (event, userId) => {
    event.preventDefault();
    const permissions = {};
    document.querySelectorAll("[data-tenant-permission]").forEach(el => {
      permissions[el.dataset.tenantPermission] = el.checked;
    });
    try {
      await invokeTenant("set_school_admin_permissions", { user_id: userId, permissions });
      toast("School administrator permissions updated.");
      await openTenantManagementPortal("overview");
    } catch (error) { toast(error.message || "Could not save permissions.", "err"); }
  };

  window.tenantManageLessonAccess = async (learnerId, learnerName) => {
    if (!master() && !can("grant_content_access")) return toast("You do not have permission to grant content access.", "err");
    try {
      const { data: learner, error: learnerError } = await sb.from("profiles").select("school_id").eq("id", learnerId).single();
      if (learnerError) throw learnerError;
      let query = sb.from("lessons").select("id,title,level,class,subject,access").eq("school_id", learner.school_id).order("title");
      const [{ data: lessons, error: lessonError }, { data: grants, error: grantError }] = await Promise.all([
        query,
        sb.from("learner_lesson_access").select("lesson_id,enabled").eq("learner_id", learnerId)
      ]);
      if (lessonError) throw lessonError;
      if (grantError) throw grantError;
      const granted = new Map((grants || []).map(g => [g.lesson_id, g.enabled]));
      openModalContent(`
        <h2>Learning content access</h2>
        <p class="muted">Learner: ${escHtml(learnerName)}. Choose exactly which lessons this learner can access. Free lessons are available by default unless you explicitly deny them; paid lessons require an explicit grant.</p>
        <div class="list" style="max-height:60vh;overflow:auto">
          ${(lessons || []).map(l => `<label class="permission-item">
            <input type="checkbox" ${granted.has(l.id) ? (granted.get(l.id) === true ? "checked" : "") : (String(l.access || "FREE").toUpperCase() !== "PAID" ? "checked" : "")}
              onchange="tenantSetLessonAccess('${escHtml(learnerId)}','${escHtml(l.id)}',this.checked)">
            <span><strong>${escHtml(l.title)}</strong><small class="muted" style="display:block">${escHtml([l.level,l.class,l.subject,l.access].filter(Boolean).join(" · "))}</small></span>
          </label>`).join("") || '<p class="muted">No paid/restricted lessons are configured for this school yet.</p>'}
        </div>
        <div style="text-align:right;margin-top:16px"><button class="btn" onclick="openTenantManagementPortal('users')">Back to accounts</button></div>`);
    } catch (error) { toast(error.message || "Could not load lesson access.", "err"); }
  };

  window.tenantSetLessonAccess = async (learnerId, lessonId, enabled) => {
    try {
      await invokeTenant("set_lesson_access", { learner_id: learnerId, lesson_id: lessonId, enabled });
      toast(enabled ? "Lesson access granted." : "Lesson access revoked.");
    } catch (error) {
      toast(error.message || "Could not update lesson access.", "err");
      await window.tenantManageLessonAccess(learnerId, "Learner");
    }
  };

  window.openSchoolContentLibrary = async () => {
    if (!master() && !state.profile?.school_id) return toast("Your account is not assigned to a school.", "err");
    const canUpload = master() || can("upload_content");
    const canReview = master() || can("approve_content") || can("manage_school_content");
    try {
      const schoolId = master() ? state.activeSchoolId : state.profile.school_id;
      if (!schoolId) throw new Error("Select a school first.");
      let query = sb.from("content_resources").select("id,title,description,category,file_name,storage_path,mime_type,file_size,status,uploaded_by,created_at,education_level_id,class_id,subject_id").eq("school_id", schoolId).order("created_at", { ascending: false }).limit(100);
      const { data: rows, error } = await query;
      if (error) throw error;
      const [levelsResult,classesResult,subjectsResult]=await Promise.all([
        sb.from("education_levels").select("id,name").order("name"),
        sb.from("classes").select("id,name,level_id").order("name"),
        sb.from("subjects").select("id,name,class_id").order("name")
      ]);
      for(const result of [levelsResult,classesResult,subjectsResult]) if(result.error) throw result.error;
      const levelNames=new Map((levelsResult.data||[]).map(x=>[x.id,x.name]));
      const classNames=new Map((classesResult.data||[]).map(x=>[x.id,x.name]));
      const levelOptions='<option value="">Not specified</option>'+(levelsResult.data||[]).map(x=>'<option value="'+escHtml(x.id)+'">'+escHtml(x.name)+'</option>').join("");
      const classOptions='<option value="">Not specified</option>'+(classesResult.data||[]).map(x=>'<option value="'+escHtml(x.id)+'" data-level-id="'+escHtml(x.level_id||'')+'">'+escHtml([levelNames.get(x.level_id),x.name].filter(Boolean).join(" — "))+'</option>').join("");
      const subjectNames=new Map((subjectsResult.data||[]).map(x=>[x.id,x.name]));
      const subjectOptions='<option value="">General / Cross-curricular</option>'+(subjectsResult.data||[]).map(x=>{
        const className=classNames.get(x.class_id)||"General / Cross-curricular";
        const classRow=classesResult.data?.find(c=>c.id===x.class_id);const levelName=levelNames.get(classRow?.level_id)||"";return '<option value="'+escHtml(x.id)+'" data-class-id="'+escHtml(x.class_id||'')+'" data-level-id="'+escHtml(classRow?.level_id||'')+'">'+escHtml([levelName,className,x.name].filter(Boolean).join(" — "))+'</option>';
      }).join("");
      openModalContent(`
        <div class="row wrap" style="justify-content:space-between"><h2>📚 School Learning Resources</h2><button class="btn" onclick="closeModal()">Close</button></div>
        ${canUpload ? `<section class="panel">
          <h3>Upload learning material</h3>
          <form onsubmit="tenantUploadLearningResource(event,'${escHtml(schoolId)}')">
            <label>Title (optional)</label><input id="resourceTitle" maxlength="180" placeholder="Leave blank to use the file name">
            <label>Description (optional)</label><textarea id="resourceDescription" rows="2" maxlength="2000"></textarea>
            <label>Education level (optional)</label><select id="resourceLevel" onchange="tenantFilterResourceSubjects()">${levelOptions}</select>
            <label>Class (optional)</label><select id="resourceClass" onchange="tenantFilterResourceSubjects(true)">${classOptions}</select>
            <label>Subject (optional)</label><select id="resourceSubject" onchange="tenantFilterResourceSubjects()">${subjectOptions}</select>
            <label>Category (optional)</label><select id="resourceCategory"><option>GENERAL</option><option>NOTES</option><option>WORKSHEET</option><option>ASSIGNMENT</option><option>VIDEO</option><option>AUDIO</option><option>PODCAST</option><option>EXAM</option><option>PRESENTATION</option></select>
            <label>Choose file</label><input id="resourceFile" type="file" required accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.mp3,.wav,.ogg,.m4a,.aac,.mp4,.webm,.mov,.avi,.jpg,.jpeg,.png,.webp">
            <p class="small muted">PDF, Word, Excel, PowerPoint, videos, MP3, podcasts, audio and images. Maximum 500 MB per file. New uploads are pending approval unless your school administrator has granted publishing authority.</p>
            <button class="btn primary">Upload resource</button>
          </form>
        </section>` : ""}
        <section class="panel"><h3>Available resources</h3>
          <div class="list" style="max-height:48vh;overflow:auto">
            ${(rows || []).map(row => `<div class="item"><div style="min-width:0;flex:1"><strong>${escHtml(row.title)}</strong><br><small class="muted">${escHtml(row.file_name)} · ${(row.file_size/1048576).toFixed(1)} MB · ${escHtml(row.status)} · ${escHtml(row.category)}<br>Level: ${escHtml(levelNames.get(row.education_level_id)||"Not specified")} · Class: ${escHtml(classNames.get(row.class_id)||"Not specified")} · Subject: ${escHtml(subjectNames.get(row.subject_id)||"General / Cross-curricular")}</small><p class="small">${escHtml(row.description || "")}</p></div><div class="row wrap"><button class="btn" onclick="tenantOpenResource('${escHtml(row.id)}')">Open</button>${canReview && row.status === "PENDING" ? `<button class="btn success" onclick="tenantReviewResource('${escHtml(row.id)}','APPROVED')">Approve</button><button class="btn danger" onclick="tenantReviewResource('${escHtml(row.id)}','REJECTED')">Reject</button>` : ""}</div></div>`).join("") || '<p class="muted">No learning resources have been uploaded yet.</p>'}
          </div>
        </section>`);
    } catch (error) { toast(error.message || "Could not load learning resources.", "err"); }
  };

  window.tenantFilterResourceSubjects = (classChanged=false) => {
    const levelSelect=document.getElementById("resourceLevel");
    const classSelect=document.getElementById("resourceClass");
    const subjectSelect=document.getElementById("resourceSubject");
    if(!classSelect||!subjectSelect) return;
    if(classChanged&&classSelect.value&&levelSelect){
      const selected=classSelect.options[classSelect.selectedIndex];
      if(selected?.dataset.levelId) levelSelect.value=selected.dataset.levelId;
    }
    const selectedLevel=levelSelect?.value||"";
    Array.from(classSelect.options).forEach(option=>{
      if(!option.value)return;
      const visible=!selectedLevel||!option.dataset.levelId||option.dataset.levelId===selectedLevel;
      option.hidden=!visible;option.disabled=!visible;
    });
    if(classSelect.selectedOptions[0]?.hidden) classSelect.value="";
    const selectedClass=classSelect.value;
    Array.from(subjectSelect.options).forEach(option=>{
      if(!option.value)return;
      const visible=(!selectedLevel||!option.dataset.levelId||option.dataset.levelId===selectedLevel)&&(!selectedClass||!option.dataset.classId||option.dataset.classId===selectedClass);
      option.hidden=!visible;option.disabled=!visible;
    });
    if(subjectSelect.selectedOptions[0]?.hidden) subjectSelect.value="";
  };

  window.tenantUploadLearningResource = async (event, schoolId) => {
    event.preventDefault();
    const file = document.getElementById("resourceFile")?.files?.[0];
    const title = document.getElementById("resourceTitle")?.value?.trim() || file?.name?.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ");
    if (!file) return toast("Choose a file to upload.", "err");
    if (file.size > 500 * 1024 * 1024) return toast("The maximum file size is 500 MB.", "err");
    const userId = state.profile.id;
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
    const path = schoolId + "/" + userId + "/" + crypto.randomUUID() + "-" + safeName;
    try {
      const subjectId=document.getElementById("resourceSubject").value||null;
      const selectedSubject=subjectId?await sb.from("subjects").select("class_id").eq("id",subjectId).maybeSingle():{data:null,error:null};
      if(selectedSubject.error)throw selectedSubject.error;
      const classId=document.getElementById("resourceClass").value||selectedSubject.data?.class_id||null;
      if(document.getElementById("resourceClass").value&&selectedSubject.data?.class_id&&document.getElementById("resourceClass").value!==selectedSubject.data.class_id)throw new Error("Choose a subject belonging to the selected class, or clear the class selection.");
      const selectedClass=classId?await sb.from("classes").select("level_id").eq("id",classId).maybeSingle():{data:null,error:null};
      if(selectedClass.error)throw selectedClass.error;
      const educationLevelId=document.getElementById("resourceLevel").value||selectedClass.data?.level_id||null;
      const { error: uploadError } = await sb.storage.from("school-content").upload(path, file, { upsert: false, contentType: file.type || "application/octet-stream" });
      if (uploadError) throw uploadError;
      const canPublish = master() || can("publish_content");
      const { error } = await sb.from("content_resources").insert({
        school_id: schoolId, uploaded_by: userId, title,
        description: document.getElementById("resourceDescription").value.trim(),
        education_level_id: educationLevelId,
        class_id: classId,
        subject_id: subjectId,
        category: document.getElementById("resourceCategory").value,
        file_name: file.name, storage_path: path, mime_type: file.type || "application/octet-stream",
        file_size: file.size, status: canPublish ? "APPROVED" : "PENDING",
        published_at: canPublish ? new Date().toISOString() : null
      });
      if (error) {
        await sb.storage.from("school-content").remove([path]);
        throw error;
      }
      toast(canPublish ? "Resource uploaded and published." : "Resource uploaded and submitted for approval.");
      await window.openSchoolContentLibrary();
    } catch (error) { toast(error.message || "Could not upload resource.", "err"); }
  };

  window.tenantOpenResource = async resourceId => {
    try {
      const { data: row, error } = await sb.from("content_resources").select("storage_path,file_name").eq("id", resourceId).single();
      if (error) throw error;
      const { data, error: urlError } = await sb.storage.from("school-content").createSignedUrl(row.storage_path, 300);
      if (urlError) throw urlError;
      window.open(data.signedUrl, "_blank", "noopener");
    } catch (error) { toast(error.message || "Could not open this resource.", "err"); }
  };

  window.tenantReviewResource = async (resourceId, status) => {
    if (!master() && !can("approve_content") && !can("manage_school_content")) return toast("You are not authorised to review uploads.", "err");
    try {
      const { error } = await sb.from("content_resources").update({
        status, reviewed_by: state.profile.id, reviewed_at: new Date().toISOString(),
        published_at: status === "APPROVED" ? new Date().toISOString() : null
      }).eq("id", resourceId);
      if (error) throw error;
      toast("Resource " + status.toLowerCase() + ".");
      await window.openSchoolContentLibrary();
    } catch (error) { toast(error.message || "Could not review this resource.", "err"); }
  };

  window.updateUserRole = async () => toast("Role changes are controlled by the Master Super Admin through the school appointment process.", "err");
  window.repairUserRole = async () => toast("Account role repair is reserved for the Master Super Admin.", "err");
  window.toggleUserStatus = async (userId, currentStatus) =>
    window.tenantSetUserStatus(userId, String(currentStatus).toUpperCase() === "DISABLED" ? "ACTIVE" : "DISABLED");
  window.adminGrantPurchasePrompt = async userId => {
    const { data, error } = await sb.from("profiles").select("name,email").eq("id", userId).maybeSingle();
    if (error) return toast(error.message, "err");
    return window.tenantManageLessonAccess(userId, data?.name || data?.email || "Learner");
  };
  const originalLoadProfile = window.loadProfile;
  window.loadProfile = async userId => {
    if (typeof originalLoadProfile !== "function") return null;
    const profile = await originalLoadProfile(userId);
    if (!profile) return null;
    const accountStatus = String(profile.status || "ACTIVE").toUpperCase();
    if (accountStatus !== "ACTIVE") {
      const message = accountStatus === "PENDING"
        ? "Your learner registration is awaiting approval from your school administrator."
        : accountStatus === "SUSPENDED"
          ? "Your account has been suspended by your school administrator. Contact the school."
          : "Your account is disabled. Contact your school administrator.";
      toast(message, "err");
      return null;
    }
    if (profile.platform_role === "MASTER_SUPER_ADMIN") {
      if (!state.activeSchoolId) {
        const { data: legacySchool } = await sb.from("schools").select("id").eq("slug", "mboineki-lms-existing").maybeSingle();
        if (legacySchool?.id) state.activeSchoolId = legacySchool.id;
      }
    } else {
      if (String(profile.role || "").toUpperCase() === "TUTOR") {
        const { data: effectivePermissions, error: permissionError } = await sb.rpc("effective_school_permissions");
        if (!permissionError && effectivePermissions && typeof effectivePermissions === "object") {
          profile.permissions = effectivePermissions;
        }
      }
      if (!profile.school_id) {
        toast("Your account is not assigned to a school. Contact the Master Super Admin.", "err");
        return null;
      }
      const { data: school, error } = await sb.from("schools").select("status,name").eq("id", profile.school_id).maybeSingle();
      if (error || !school || school.status !== "ACTIVE") {
        toast("Your school account is currently suspended or unavailable. Contact the Master Super Admin.", "err");
        return null;
      }
    }
    return profile;
  };

  window.openPlatformSettings = () => {
    if (!master()) return toast("Only the Master Super Admin can change platform-wide settings.", "err");
    return typeof originalOpenPlatformSettings === "function" ? originalOpenPlatformSettings() : toast("Platform settings are unavailable.", "err");
  };

  // Initialise after the authenticated profile is loaded. bootUI is wrapped
  // above so this also runs after subsequent sign-ins.
  ensurePortalButton();
})();
