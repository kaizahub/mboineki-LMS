/* Mboineki LMS — tenant management portal.
   Depends on the existing global Supabase client and LMS UI helpers. */
(() => {
  "use strict";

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
    ["changePassword", "Change own password"],
    ["viewNotifications", "View notifications"],
    ["manage_school_settings", "Manage permitted school settings"]
  ];

  const DEFAULT_ADMIN_PERMISSIONS = Object.fromEntries(
    PERMISSIONS.map(([key]) => [key, [
      "viewDashboard", "viewCurriculum", "viewLessons", "viewPaidLessons",
      "admit_learners", "manage_learners", "manage_teachers", "manage_content",
      "grant_content_access", "liveStudio", "camera", "microphone", "screen",
      "chat", "whiteboard", "sharePlatform", "view_reports", "changePassword",
      "viewNotifications"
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
    const tools = document.getElementById("adminTools");
    if (tools) tools.classList.toggle("hidden", !(master() || schoolAdmin() || can("manage_content") || can("createLessons")));
    const badge = document.getElementById("roleBadge");
    if (badge) badge.textContent = master() ? "MASTER SUPER ADMIN" : schoolAdmin() ? "SCHOOL ADMIN" :
      String(state.profile?.role || "LEARNER").toUpperCase();
    const profileRole = document.getElementById("profileRole");
    if (profileRole && (master() || schoolAdmin())) {
      profileRole.textContent = master() ? "MASTER SUPER ADMIN · ALL SCHOOLS" : "SCHOOL ADMINISTRATOR · " + (state.profile?.status || "ACTIVE");
    }
  };

  function ensurePortalButton() {
    const tools = document.getElementById("adminTools");
    if (!tools) return;
    if (document.getElementById("tenantPortalButton")) {
      document.getElementById("tenantPortalButton").textContent = master() ? "🏫 Master Management Portal" : "🏫 School Management Portal";
      return;
    }
    const button = document.createElement("button");
    button.id = "tenantPortalButton";
    button.type = "button";
    button.className = "btn primary";
    button.textContent = master() ? "🏫 Master Management Portal" : "🏫 School Management Portal";
    button.addEventListener("click", () => openTenantManagementPortal("overview"));
    tools.prepend(button);
  }

  const originalBootUI = window.bootUI;
  window.bootUI = function () {
    if (typeof originalBootUI === "function") originalBootUI();
    ensurePortalButton();
    window.applyPermissionsToUI();
  };

  async function loadSchools() {
    const { data, error } = await sb.from("schools")
      .select("id,name,slug,status,contact_email,created_at")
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
      const selectedSchoolId = master() ? (state.activeSchoolId || schools[0]?.id || "") : state.profile.school_id;
      if (master() && !state.activeSchoolId && selectedSchoolId) state.activeSchoolId = selectedSchoolId;
      const selectedSchool = schoolMap.get(selectedSchoolId);
      let auditRows = [];
      if (master() || can("view_reports")) {
        let auditQuery = sb.from("tenant_audit_logs")
          .select("id,school_id,action,details,created_at")
          .order("created_at", { ascending: false }).limit(20);
        if (!master()) auditQuery = auditQuery.eq("school_id", state.profile.school_id);
        const auditResult = await auditQuery;
        if (!auditResult.error) auditRows = auditResult.data || [];
      }
      const counts = profiles.reduce((out, p) => {
        out[p.school_id] = out[p.school_id] || { learners: 0, teachers: 0, admins: 0 };
        if (["STUDENT", "STUDENT_FREE"].includes(String(p.role || "").toUpperCase())) out[p.school_id].learners++;
        else if (p.role === "TUTOR") out[p.school_id].teachers++;
        else if (p.platform_role === "SCHOOL_ADMIN") out[p.school_id].admins++;
        return out;
      }, {});
      const schoolOptions = master() ? schools.map(s =>
        `<option value="${escHtml(s.id)}" ${s.id === selectedSchoolId ? "selected" : ""}>${escHtml(s.name)}</option>`
      ).join("") : `<option value="${escHtml(state.profile.school_id)}">${escHtml(selectedSchool?.name || "My school")}</option>`;

      const schoolCards = master() ? `
        <section class="panel">
          <h3>🏫 Schools on the platform</h3>
          <div class="grid">
            ${schools.map(s => {
              const c = counts[s.id] || { learners: 0, teachers: 0, admins: 0 };
              return `<div class="item" style="align-items:flex-start">
                <div style="min-width:0;flex:1">
                  <strong>${escHtml(s.name)}</strong><br>
                  <small class="muted">${escHtml(s.slug)} · ${escHtml(s.contact_email || "No contact email")}</small><br>
                  <small class="muted">${c.admins} admins · ${c.learners} learners · ${c.teachers} teachers</small><br>
                  <span class="status ${s.status === "ACTIVE" ? "" : "disabled"}">${escHtml(s.status)}</span>
                </div>
                <div class="row wrap">
                  <button class="btn" type="button" onclick="tenantOpenAdminInvite('${escHtml(s.id)}')">Add admin</button>
                  <button class="btn ${s.status === "ACTIVE" ? "danger" : "success"}" type="button"
                    onclick="tenantSetSchoolStatus('${escHtml(s.id)}','${s.status === "ACTIVE" ? "PAUSED" : "ACTIVE"}')">
                    ${s.status === "ACTIVE" ? "Pause" : "Activate"}
                  </button>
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
        </section>`;

      const schoolDetails = selectedSchool && (master() || can("manage_school_settings")) ? `
        <section class="panel">
          <h3>🏫 School profile</h3>
          <form onsubmit="tenantUpdateSchoolDetails(event,'${escHtml(selectedSchool.id)}')">
            <label>School name</label><input id="tenantEditSchoolName" required minlength="2" value="${escHtml(selectedSchool.name)}">
            <label>School contact email</label><input id="tenantEditSchoolEmail" type="email" value="${escHtml(selectedSchool.contact_email || "")}">
            <button class="btn primary" type="submit">Save school details</button>
          </form>
        </section>` : "";

      const auditSection = (master() || can("view_reports")) ? `
        <section class="panel">
          <h3>🧾 Recent management activity</h3>
          <div class="list" style="max-height:260px;overflow:auto">
            ${auditRows.map(row => `<div class="item">
              <div><strong>${escHtml(row.action)}</strong><br>
              <small class="muted">${escHtml(schoolMap.get(row.school_id)?.name || "Platform")} · ${escHtml(new Date(row.created_at).toLocaleString())}</small><br>
              <small class="muted">${escHtml(JSON.stringify(row.details || {}))}</small></div>
            </div>`).join("") || '<p class="muted">No management activity has been recorded yet.</p>'}
          </div>
        </section>` : "";

      const createSchool = master() ? `
        <section class="panel">
          <h3>➕ Register a new school</h3>
          <form onsubmit="tenantCreateSchool(event)">
            <div class="grid">
              <div><label>School name</label><input id="tenantSchoolName" required minlength="2" placeholder="e.g. Green Valley Secondary School"></div>
              <div><label>Contact email (optional)</label><input id="tenantSchoolEmail" type="email" placeholder="school@example.com"></div>
            </div>
            <div class="grid">
              <div><label>School URL identifier (optional)</label><input id="tenantSchoolSlug" placeholder="green-valley-secondary"></div>
              <div><label>First school administrator name</label><input id="tenantFirstAdminName" placeholder="Administrator full name"></div>
            </div>
            <label>First school administrator email (optional)</label>
            <input id="tenantFirstAdminEmail" type="email" placeholder="admin@school.com">
            <p class="small muted">If an administrator email is supplied, an invitation will be sent after the school is created.</p>
            <button class="btn primary" type="submit">Create school</button>
          </form>
        </section>` : "";

      const createUser = `
        <section class="panel">
          <h3>➕ Admit a user</h3>
          <form onsubmit="tenantCreateUser(event)">
            ${master() ? `<label>School</label><select id="tenantUserSchool" required>${schoolOptions}</select>` : ""}
            <div class="grid">
              <div><label>Full name</label><input id="tenantUserName" required minlength="2"></div>
              <div><label>Email address</label><input id="tenantUserEmail" type="email" required></div>
            </div>
            <label>Account type</label>
            <select id="tenantUserRole">
              <option value="STUDENT">Learner</option>
              ${master() || can("manage_teachers") ? '<option value="TUTOR">Teacher / Tutor</option>' : ""}
              ${master() ? '<option value="SCHOOL_ADMIN">School Administrator</option>' : ""}
            </select>
            <button class="btn success" type="submit">Send account invitation</button>
            <p class="small muted">The user receives an invitation email to set their password. School administrators can admit only the account types allowed by their permissions.</p>
          </form>
        </section>`;

      const accountRows = profiles.map(p => {
        const isMasterAccount = p.platform_role === "MASTER_SUPER_ADMIN";
        const canToggle = master() ? !isMasterAccount : p.platform_role !== "SCHOOL_ADMIN" &&
          (p.role === "TUTOR" ? can("manage_teachers") : can("manage_learners"));
        const canGrant = (master() || can("grant_content_access")) && ["STUDENT", "STUDENT_FREE"].includes(String(p.role || "").toUpperCase());
        return `<div class="item" style="align-items:flex-start">
          <div style="min-width:0;flex:1">
            <strong>${escHtml(p.name || "User")}</strong><br>
            <small class="muted">${escHtml(p.email || "")} · ${escHtml(p.platform_role === "MASTER_SUPER_ADMIN" ? "MASTER SUPER ADMIN" : p.platform_role === "SCHOOL_ADMIN" ? "SCHOOL ADMIN" : (p.role || "STUDENT"))}</small><br>
            <small class="muted">${escHtml(schoolMap.get(p.school_id)?.name || (isMasterAccount ? "Platform owner" : ""))}</small>
            <span class="status ${p.status === "DISABLED" ? "disabled" : ""}">${escHtml(p.status || "ACTIVE")}</span>
          </div>
          <div class="row wrap">
            ${canToggle ? `<button class="btn ${p.status === "DISABLED" ? "success" : "danger"}" type="button"
              onclick="tenantSetUserStatus('${escHtml(p.id)}','${p.status === "DISABLED" ? "ACTIVE" : "DISABLED"}')">
              ${p.status === "DISABLED" ? "Enable" : "Disable"}
            </button>` : ""}
            ${master() && p.platform_role === "SCHOOL_ADMIN" ? `<button class="btn purple" type="button" onclick="tenantEditPermissions('${escHtml(p.id)}')">Permissions</button>` : ""}
            ${canGrant ? `<button class="btn primary" type="button" onclick="tenantManageLessonAccess('${escHtml(p.id)}','${escHtml(p.name || p.email || "Learner")}')">Content access</button>` : ""}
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
            ${schools.map(s => `<option value="${escHtml(s.id)}" ${s.id === selectedSchoolId ? "selected" : ""}>${escHtml(s.name)}</option>`).join("")}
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
            <button class="btn" type="button" onclick="openTenantManagementPortal('users')">Refresh</button>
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

  window.openTenantManagementPortal = openTenantManagementPortal;
  window.openUserManagementModal = () => openTenantManagementPortal("users");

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
    const contactEmail = document.getElementById("tenantSchoolEmail").value.trim();
    const slug = document.getElementById("tenantSchoolSlug").value.trim();
    const adminName = document.getElementById("tenantFirstAdminName").value.trim();
    const adminEmail = document.getElementById("tenantFirstAdminEmail").value.trim();
    if (adminEmail && !adminName) return toast("Enter the first administrator name or leave the email blank.", "err");
    try {
      const result = await invokeTenant("create_school", { name, slug, contact_email: contactEmail });
      state.activeSchoolId = result.school.id;
      if (adminEmail) {
        if (!adminName) throw new Error("The school was created. Enter the first administrator's name and create the administrator separately.");
        await invokeTenant("create_user", {
          school_id: result.school.id, name: adminName, email: adminEmail,
          role: "SCHOOL_ADMIN", permissions: DEFAULT_ADMIN_PERMISSIONS
        });
      }
      toast(adminEmail ? "School created and administrator invitation sent." : "School created successfully.");
      await openTenantManagementPortal("overview");
    } catch (error) {
      toast(error.message || "Could not create the school.", "err");
    }
  };

  window.tenantOpenAdminInvite = schoolId => {
    if (!master()) return;
    openModalContent(`
      <h2>Appoint school administrator</h2>
      <form onsubmit="tenantCreateAdminForSchool(event,'${escHtml(schoolId)}')">
        <label>Administrator full name</label><input id="tenantAdminName" required>
        <label>Administrator email</label><input id="tenantAdminEmail" type="email" required>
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
        permissions: DEFAULT_ADMIN_PERMISSIONS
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
        role
      });
      toast("Invitation sent. The new user must accept the email invitation to activate their account.");
      await openTenantManagementPortal("users");
    } catch (error) { toast(error.message || "Could not create the account.", "err"); }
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

  window.tenantSetUserStatus = async (userId, status) => {
    try {
      await invokeTenant("set_user_status", { user_id: userId, status });
      toast("Account status changed to " + status + ".");
      await openTenantManagementPortal("users");
    } catch (error) { toast(error.message || "Could not change account status.", "err"); }
  };

  window.tenantSetSchoolStatus = async (schoolId, status) => {
    try {
      await invokeTenant("set_school_status", { school_id: schoolId, status });
      toast("School status changed to " + status + ".");
      await openTenantManagementPortal("overview");
    } catch (error) { toast(error.message || "Could not change school status.", "err"); }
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
      let query = sb.from("lessons").select("id,title,level,class,subject,access").eq("school_id", learner.school_id).eq("access", "PAID").order("title");
      const [{ data: lessons, error: lessonError }, { data: grants, error: grantError }] = await Promise.all([
        query,
        sb.from("learner_lesson_access").select("lesson_id,enabled").eq("learner_id", learnerId)
      ]);
      if (lessonError) throw lessonError;
      if (grantError) throw grantError;
      const granted = new Map((grants || []).map(g => [g.lesson_id, g.enabled]));
      openModalContent(`
        <h2>Learning content access</h2>
        <p class="muted">Learner: ${escHtml(learnerName)}. Tick a paid/restricted lesson to grant access; untick it to revoke access. Free lessons remain available to active learners by default.</p>
        <div class="list" style="max-height:60vh;overflow:auto">
          ${(lessons || []).map(l => `<label class="permission-item">
            <input type="checkbox" ${granted.get(l.id) === true ? "checked" : ""}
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

  window.updateUserRole = async () => toast("Role changes are controlled by the Master Super Admin through the school appointment process.", "err");
  window.repairUserRole = async () => toast("Account role repair is reserved for the Master Super Admin.", "err");
  window.toggleUserStatus = async (userId, currentStatus) =>
    window.tenantSetUserStatus(userId, String(currentStatus).toUpperCase() === "DISABLED" ? "ACTIVE" : "DISABLED");
  window.adminGrantPurchasePrompt = async userId => {
    const { data, error } = await sb.from("profiles").select("name,email").eq("id", userId).maybeSingle();
    if (error) return toast(error.message, "err");
    return window.tenantManageLessonAccess(userId, data?.name || data?.email || "Learner");
  };
  const originalShowAuth = window.showAuth;
  window.showAuth = view => {
    if (view === "signup") {
      toast("Self-registration is disabled. Ask your school administrator to invite you to Mboineki LMS.", "err");
      return typeof originalShowAuth === "function" ? originalShowAuth("login") : undefined;
    }
    return typeof originalShowAuth === "function" ? originalShowAuth(view) : undefined;
  };
  window.signup = async event => {
    event?.preventDefault?.();
    toast("Accounts are created by the Master Super Admin or an authorised school administrator. Please request an invitation.", "err");
    if (typeof originalShowAuth === "function") originalShowAuth("login");
  };

  const originalLoadProfile = window.loadProfile;
  window.loadProfile = async userId => {
    if (typeof originalLoadProfile !== "function") return null;
    const profile = await originalLoadProfile(userId);
    if (!profile) return null;
    if (profile.platform_role === "MASTER_SUPER_ADMIN") {
      if (!state.activeSchoolId) {
        const { data: legacySchool } = await sb.from("schools").select("id").eq("slug", "mboineki-lms-existing").maybeSingle();
        if (legacySchool?.id) state.activeSchoolId = legacySchool.id;
      }
    } else {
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
