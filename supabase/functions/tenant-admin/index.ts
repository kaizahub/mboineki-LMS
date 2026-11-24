import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS"
};

const permissionKeys = new Set([
  "manage_learners", "admit_learners", "manage_teachers",
  "manage_content", "grant_content_access", "liveStudio",
  "camera", "microphone", "screen", "chat", "whiteboard",
  "sharePlatform", "view_reports", "manage_school_settings",
  "viewDashboard", "viewCurriculum", "viewLessons",
  "viewPaidLessons", "createLessons", "editLessons",
  "deleteLessons", "changePassword", "viewNotifications",
  "upload_content", "edit_own_content", "delete_own_content",
  "publish_content", "approve_content", "manage_school_content",
  "manage_account_passwords", "view_school_spaces", "manage_learning_spaces",
  "manage_space_digital_library", "manage_space_science_lab",
  "manage_space_geography_lab", "manage_space_podcast_studio",
  "manage_space_other_departments",
  "manage_academic_terms", "manage_weekly_content", "manage_assessments",
  "view_academic_results", "manage_results", "manage_signatures", "manage_activity_logs", "manage_checklist_assessments", "delete_checklist_assessments",
  "edit_checklist_records", "delete_checklist_records",
  "view_uploaded_resources", "edit_uploaded_resources",
  "toggle_uploaded_resources", "delete_uploaded_resources"
]);

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" }
  });

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);

  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    return json({ error: "The tenant management function is missing Supabase environment configuration." }, 500);
  }

  const authorization = req.headers.get("Authorization") || "";
  const token = authorization.replace(/^Bearer\s+/i, "").trim();
  if (!token) return json({ error: "Sign in before using school management." }, 401);

  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false }
  });
  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false }
  });

  const { data: authData, error: authError } = await userClient.auth.getUser(token);
  if (authError || !authData.user) return json({ error: "Your session is invalid or has expired. Sign in again." }, 401);

  const actorId = authData.user.id;
  const { data: actor, error: actorError } = await admin
    .from("profiles")
    .select("id,email,name,role,status,platform_role,school_id,permissions")
    .eq("id", actorId)
    .maybeSingle();

  if (actorError || !actor || String(actor.status || "ACTIVE").toUpperCase() !== "ACTIVE") {
    return json({ error: "Your LMS profile is missing or disabled." }, 403);
  }

  const isMaster = actor.platform_role === "MASTER_SUPER_ADMIN";
  const isSchoolAdmin = actor.platform_role === "SCHOOL_ADMIN" && actor.role === "ADMIN";
  const permissions = (actor.permissions && typeof actor.permissions === "object") ? actor.permissions : {};
  const has = (key: string) => isMaster || permissions[key] === true;

  if (!isMaster && !isSchoolAdmin) return json({ error: "Only authorised school administrators can use this service." }, 403);

  if (!isMaster) {
    const { data: school } = await admin.from("schools").select("status").eq("id", actor.school_id).maybeSingle();
    if (!actor.school_id || !school || school.status !== "ACTIVE") {
      return json({ error: "Your school is inactive. Contact the platform Master Super Admin." }, 403);
    }
  }

  let body: Record<string, unknown>;
  try { body = await req.json(); }
  catch { return json({ error: "Request body must be valid JSON." }, 400); }

  const action = String(body.action || "");
  const audit = async (schoolId: string | null, actionName: string, targetId: string | null, details: Record<string, unknown> = {}) => {
    await admin.from("tenant_audit_logs").insert({
      school_id: schoolId, actor_id: actorId, action: actionName,
      target_id: targetId, details
    });
  };

  if (action === "list_platform_accounts") {
    if (!isMaster) return json({ error: "Only the Master Super Admin may list platform accounts globally." }, 403);
    const { data, error } = await admin.from("profiles")
      .select("id,name,email,role,platform_role,school_id,status,permissions,phone,institution_name")
      .order("name").limit(1000);
    if (error) return json({ error: "Could not load accounts: " + error.message }, 400);
    return json({ accounts: data || [] });
  }

  if (action === "assign_pending_user_school") {
    if (!isMaster) return json({ error: "Only the Master Super Admin may assign institutions to pending registrations." }, 403);
    const targetId = String(body.user_id || "").trim();
    const schoolId = String(body.school_id || "").trim();
    if (!targetId || !schoolId) return json({ error: "Select a pending account and an active institution." }, 400);
    const { data: target, error: targetError } = await admin.from("profiles")
      .select("id,name,email,role,platform_role,school_id,status")
      .eq("id", targetId).maybeSingle();
    if (targetError || !target) return json({ error: "The selected account was not found." }, 404);
    if (target.platform_role === "MASTER_SUPER_ADMIN") return json({ error: "The Master Super Admin account cannot be reassigned." }, 403);
    if (String(target.status || "").toUpperCase() !== "PENDING") return json({ error: "Institution assignment is only available for accounts awaiting approval." }, 400);
    if (target.school_id) return json({ error: "This account is already assigned to an institution." }, 409);
    const { data: school, error: schoolError } = await admin.from("schools")
      .select("id,name,status").eq("id", schoolId).maybeSingle();
    if (schoolError || !school || school.status !== "ACTIVE") return json({ error: "Choose an active institution." }, 400);
    const { data: assigned, error: updateError } = await admin.from("profiles")
      .update({ school_id: school.id }).eq("id", targetId).is("school_id", null).eq("status", "PENDING").select("id").maybeSingle();
    if (updateError) return json({ error: updateError.message }, 400);
    if (!assigned) return json({ error: "This registration has changed. Refresh the account list and try again." }, 409);
    await audit(school.id, "registration.school_assigned", targetId, { email: target.email, school_name: school.name });
    return json({ success: true, message: "Institution assigned. The registration is ready for approval.", school_id: school.id });
  }

  if (action === "set_platform_account_role") {
    if (!isMaster) return json({ error: "Only the Master Super Admin may change platform account roles." }, 403);
    const targetId = String(body.user_id || "").trim();
    const requestedRole = String(body.role || "").trim().toUpperCase();
    if (!targetId || !["STUDENT", "TUTOR", "SCHOOL_ADMIN"].includes(requestedRole)) {
      return json({ error: "Choose Learner, Teacher / Tutor or School Administrator." }, 400);
    }
    const { data: target, error: lookupError } = await admin.from("profiles")
      .select("id,name,email,role,platform_role,school_id,status,permissions")
      .eq("id", targetId).maybeSingle();
    if (lookupError || !target) return json({ error: "The selected account was not found." }, 404);
    if (target.platform_role === "MASTER_SUPER_ADMIN") {
      return json({ error: "The Master Super Admin account is protected and its role cannot be changed." }, 403);
    }
    if (!target.school_id) return json({ error: "Assign the account to an institution before changing its role." }, 400);
    const { data: school, error: schoolError } = await admin.from("schools")
      .select("id,status").eq("id", target.school_id).maybeSingle();
    if (schoolError || !school || school.status !== "ACTIVE") {
      return json({ error: "The account's institution must be active before its role can be changed." }, 400);
    }
    const nextRole = requestedRole === "SCHOOL_ADMIN" ? "ADMIN" : requestedRole;
    const nextPlatformRole = requestedRole === "SCHOOL_ADMIN" ? "SCHOOL_ADMIN" : "MEMBER";
    const previousRole = String(target.role || "").toUpperCase();
    const previousPlatformRole = String(target.platform_role || "MEMBER").toUpperCase();
    if (previousRole === nextRole && previousPlatformRole === nextPlatformRole) {
      return json({ success: true, unchanged: true, role: nextRole, platform_role: nextPlatformRole, permissions: target.permissions || {} });
    }
    // A change away from School Administrator must not leave administrator powers behind.
    // Promotion to School Administrator starts with no delegated powers; the Master may
    // grant each permission explicitly in the adjacent permissions editor.
    const permissions = requestedRole === "SCHOOL_ADMIN" && previousPlatformRole === "SCHOOL_ADMIN"
      ? ((target.permissions && typeof target.permissions === "object" && !Array.isArray(target.permissions)) ? target.permissions : {})
      : {};
    const { data: updated, error: updateError } = await admin.from("profiles")
      .update({ role: nextRole, platform_role: nextPlatformRole, permissions })
      .eq("id", targetId)
      .neq("platform_role", "MASTER_SUPER_ADMIN")
      .select("id,role,platform_role,permissions")
      .maybeSingle();
    if (updateError) return json({ error: "Role update failed: " + updateError.message }, 400);
    if (!updated) return json({ error: "The account was not updated. Refresh the account list and try again." }, 409);
    await audit(target.school_id, "platform.account.role_changed", targetId, {
      email: target.email, previous_role: previousRole, previous_platform_role: previousPlatformRole,
      role: updated.role, platform_role: updated.platform_role
    });
    return json({ success: true, role: updated.role, platform_role: updated.platform_role, permissions: updated.permissions || {} });
  }

  if (action === "set_platform_account_permissions") {
    if (!isMaster) return json({ error: "Only the Master Super Admin may grant global account permissions." }, 403);
    const targetId = String(body.user_id || "").trim();
    const requested = (body.permissions && typeof body.permissions === "object") ? body.permissions as Record<string, unknown> : {};
    if (!targetId) return json({ error: "Choose an account." }, 400);
    const next: Record<string, boolean> = {};
    for (const [key, value] of Object.entries(requested)) {
      if (permissionKeys.has(key) && typeof value === "boolean") next[key] = value;
    }
    const { data: target, error: lookupError } = await admin.from("profiles")
      .select("id,school_id,platform_role,permissions").eq("id", targetId).maybeSingle();
    if (lookupError || !target) return json({ error: "The selected account was not found." }, 404);
    if (target.platform_role === "MASTER_SUPER_ADMIN") return json({ error: "Master Super Admin powers cannot be modified through this editor." }, 403);
    // Preserve any permissions unknown to this editor; only allowlisted submitted keys are changed.
    const existing = (target.permissions && typeof target.permissions === "object" && !Array.isArray(target.permissions))
      ? target.permissions as Record<string, unknown> : {};
    const merged: Record<string, unknown> = { ...existing };
    for (const [key, value] of Object.entries(next)) merged[key] = value;
    const { error } = await admin.from("profiles").update({ permissions: merged }).eq("id", targetId);
    if (error) return json({ error: "Permission update failed: " + error.message }, 400);
    await audit(target.school_id, "platform.account.permissions_changed", targetId, { permissions: next });
    return json({ success: true, permissions: merged });
  }

  if (action === "clear_management_activity_logs") {
    const requestedSchoolId = String(body.school_id || "").trim() || null;
    if (!isMaster && (!isSchoolAdmin || !has("manage_activity_logs"))) {
      return json({ error: "The Master Super Admin has not delegated permission to clear management activity logs." }, 403);
    }
    if (!isMaster && requestedSchoolId !== actor.school_id) {
      return json({ error: "School administrators may clear activity logs for their own school only." }, 403);
    }
    const { data: deletedCount, error } = await admin.rpc("clear_management_activity_logs", {
      p_actor_id: actorId,
      p_school_id: requestedSchoolId
    });
    if (error) {
      const denied = error.code === "42501";
      return json({ error: error.message || "Could not clear management activity logs." }, denied ? 403 : 400);
    }
    return json({
      success: true,
      deleted_count: Number(deletedCount || 0),
      scope: requestedSchoolId ? "SCHOOL" : "PLATFORM"
    });
  }

  if (action === "create_school") {
    if (!isMaster) return json({ error: "Only the Master Super Admin can create schools." }, 403);
    const name = String(body.name || "").trim();
    const contactEmail = String(body.contact_email || "").trim().toLowerCase() || null;
    const schoolNature = String(body.school_nature || "").trim().toUpperCase();
    if (!["PRIMARY","SECONDARY","COLLEGE","UNIVERSITY"].includes(schoolNature)) {
      return json({ error: "Choose whether this institution is a Primary School, Secondary School, College or University." }, 400);
    }
    if (contactEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail)) return json({ error: "Enter a valid school contact email." }, 400);
    const slug = String(body.slug || name).trim().toLowerCase()
      .normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);
    if (name.length < 2 || !slug) return json({ error: "Enter a valid school name." }, 400);

    // Make create_school safe to retry after a network timeout or a lost
    // response. A slug is unique platform-wide; only the original creator may
    // recover their own school through an identical retry.
    const { data: school, error } = await admin.from("schools")
      .insert({ name, slug, contact_email: contactEmail, school_nature: schoolNature, created_by: actorId, status: "ACTIVE" })
      .select("*").single();

    if (error) {
      if (error.code === "23505") {
        const { data: existing, error: lookupError } = await admin.from("schools")
          .select("*")
          .eq("slug", slug)
          .maybeSingle();
        if (!lookupError && existing && existing.created_by === actorId && existing.school_nature === schoolNature) {
          return json({ school: existing, already_exists: true });
        }
      }
      return json({ error: error.message, code: error.code || null }, 400);
    }

    await audit(school.id, "school.created", school.id, { name: school.name });
    return json({ school, already_exists: false });
  }

  if (action === "set_school_nature") {
    if (!isMaster) return json({ error: "Only the Master Super Admin can change an institution's nature." }, 403);
    const schoolId = String(body.school_id || "").trim();
    const schoolNature = String(body.school_nature || "").trim().toUpperCase();
    if (!schoolId || !["PRIMARY","SECONDARY","COLLEGE","UNIVERSITY"].includes(schoolNature)) {
      return json({ error: "Select a school and a valid institution type." }, 400);
    }
    const { data: school, error } = await admin.from("schools")
      .update({ school_nature: schoolNature })
      .eq("id", schoolId)
      .select("id,name,school_nature")
      .maybeSingle();
    if (error) return json({ error: error.message || "Could not update institution type." }, 400);
    if (!school) return json({ error: "The selected school could not be found." }, 404);
    await audit(schoolId, "school.nature.updated", schoolId, { school_nature: schoolNature });
    return json({ school });
  }

  if (action === "create_user") {
    const name = String(body.name || "").trim();
    const email = String(body.email || "").trim().toLowerCase();
    const requestedRole = String(body.role || "STUDENT").toUpperCase();
    const schoolId = isMaster ? String(body.school_id || "") : String(actor.school_id || "");

    if (name.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return json({ error: "Enter a valid full name and email address." }, 400);
    }
    if (!schoolId) return json({ error: "Select a school before creating this account." }, 400);

    const { data: school, error: schoolError } = await admin.from("schools")
      .select("id,status").eq("id", schoolId).maybeSingle();
    if (schoolError || !school || school.status !== "ACTIVE") return json({ error: "The selected school does not exist or is inactive." }, 400);

    let role = "STUDENT";
    let platformRole = "MEMBER";
    let grantedPermissions: Record<string, boolean> = {};

    if (requestedRole === "SCHOOL_ADMIN") {
      if (!isMaster) return json({ error: "Only the Master Super Admin can appoint school administrators." }, 403);
      role = "ADMIN";
      platformRole = "SCHOOL_ADMIN";
      // All newly appointed school administrators receive school-scoped activity-log clearing by default.
      // The Master Super Admin may explicitly revoke this permission in the submitted permission set.
      grantedPermissions.manage_activity_logs = true;
      const requested = (body.permissions && typeof body.permissions === "object") ? body.permissions as Record<string, unknown> : {};
      for (const [key, value] of Object.entries(requested)) {
        if (permissionKeys.has(key) && typeof value === "boolean") grantedPermissions[key] = value;
      }
    } else if (requestedRole === "TUTOR") {
      if (!isMaster && !has("manage_teachers")) return json({ error: "Your administrator account is not permitted to admit teachers." }, 403);
      role = "TUTOR";
      // Teachers start with no delegated content powers. Their school administrator
      // may grant only the subset that the Master Super Admin delegated to that admin.
      grantedPermissions = {};
    } else if (requestedRole === "STUDENT") {
      if (!isMaster && !has("admit_learners")) return json({ error: "Your administrator account is not permitted to admit learners." }, 403);
      role = "STUDENT";
    } else {
      return json({ error: "Choose Learner, Teacher or School Administrator." }, 400);
    }

    const temporaryPassword = String(body.temporary_password || "");
    if (temporaryPassword && temporaryPassword.length < 8) return json({ error: "Temporary passwords must contain at least 8 characters." }, 400);
    if ((isMaster || has("manage_account_passwords")) && !temporaryPassword) return json({ error: "Enter a temporary password. The user must change it at first login." }, 400);
    if (temporaryPassword && !isMaster && !has("manage_account_passwords")) return json({ error: "The Master Super Admin has not authorised your account to set temporary passwords." }, 403);
    const userMetadata = { name, role, school_id: schoolId };
    const created = temporaryPassword
      ? await admin.auth.admin.createUser({ email, password: temporaryPassword, email_confirm: true, user_metadata: { ...userMetadata, must_change_password: true } })
      : await admin.auth.admin.inviteUserByEmail(email, { data: userMetadata, redirectTo: Deno.env.get("APP_SITE_URL") || undefined });
    if (created.error || !created.data.user) return json({ error: created.error?.message || "The account could not be created." }, 400);
    const newUser = created.data.user;
    const { error: profileError } = await admin.from("profiles").upsert({
      id: newUser.id, email, name, role, platform_role: platformRole, school_id: schoolId,
      permissions: grantedPermissions, status: "ACTIVE"
    }, { onConflict: "id" });
    if (profileError) {
      await admin.auth.admin.deleteUser(newUser.id);
      return json({ error: "The account was created but the LMS profile could not be saved: " + profileError.message }, 500);
    }
    await audit(schoolId, temporaryPassword ? "account.created_with_temporary_password" : "account.invited", newUser.id, { email, role: platformRole === "SCHOOL_ADMIN" ? "SCHOOL_ADMIN" : role });
    return json({ user: { id: newUser.id, email, name, role, platform_role: platformRole }, message: temporaryPassword ? "Account created. The user must change the temporary password at first login." : "Invitation email sent. The user must accept the invitation and set a password." });
  }

  if (action === "set_temporary_password") {
    const targetId = String(body.user_id || "");
    const temporaryPassword = String(body.temporary_password || "");
    if (!targetId || temporaryPassword.length < 8) return json({ error: "Select an account and provide a temporary password of at least 8 characters." }, 400);
    if (!isMaster && !has("manage_account_passwords")) return json({ error: "The Master Super Admin has not authorised your account to set temporary passwords." }, 403);
    const { data: target, error: targetError } = await admin.from("profiles").select("id,role,platform_role,school_id,email").eq("id", targetId).maybeSingle();
    if (targetError || !target) return json({ error: "The selected account was not found." }, 404);
    if (target.platform_role === "MASTER_SUPER_ADMIN") return json({ error: "The Master Super Admin password cannot be reset through school account management." }, 403);
    if (!isMaster && (target.school_id !== actor.school_id || target.platform_role === "SCHOOL_ADMIN")) return json({ error: "You may only set temporary passwords for eligible accounts in your own school. School administrator accounts are controlled by the Master Super Admin." }, 403);
    const { data: authTarget, error: lookupError } = await admin.auth.admin.getUserById(targetId);
    if (lookupError || !authTarget.user) return json({ error: "The authentication account could not be found." }, 404);
    const { error: passwordError } = await admin.auth.admin.updateUserById(targetId, { password: temporaryPassword, user_metadata: { ...(authTarget.user.user_metadata || {}), must_change_password: true } });
    if (passwordError) return json({ error: passwordError.message }, 400);
    await audit(target.school_id, "account.temporary_password_reset", targetId, { email: target.email });
    return json({ success: true, message: "Temporary password set. The user must change it at next login." });
  }
  if (action === "set_user_status") {
    const targetId = String(body.user_id || "");
    const status = String(body.status || "").toUpperCase();
    if (!targetId || !["ACTIVE", "DISABLED", "SUSPENDED"].includes(status)) return json({ error: "A valid account and status are required." }, 400);
    const { data: target, error } = await admin.from("profiles")
      .select("id,role,platform_role,school_id,email,status")
      .eq("id", targetId).maybeSingle();
    if (error || !target) return json({ error: "The selected account was not found." }, 404);
    if (target.platform_role === "MASTER_SUPER_ADMIN") return json({ error: "The Master Super Admin account cannot be disabled." }, 403);
    if (!isMaster) {
      if (target.school_id !== actor.school_id) return json({ error: "You cannot manage accounts belonging to another school." }, 403);
      if (target.platform_role === "SCHOOL_ADMIN") return json({ error: "Only the Master Super Admin can manage a school administrator account." }, 403);
      const targetRole = String(target.role || "").toUpperCase();
      const allowed = targetRole === "TUTOR"
        ? has("manage_teachers")
        : ["STUDENT", "STUDENT_FREE"].includes(targetRole) && has("manage_learners");
      if (!allowed) return json({ error: "Your permissions do not allow you to change this account's status." }, 403);
    }
    // Update the LMS profile first. If Supabase Auth cannot apply the
    // matching ban/unban, restore the previous profile status before returning.
    const previousStatus = String(target.status || "ACTIVE").toUpperCase();
    const { error: profileUpdateError } = await admin.from("profiles")
      .update({ status }).eq("id", targetId);
    if (profileUpdateError) return json({ error: profileUpdateError.message }, 400);

    const banDuration = status === "ACTIVE" ? "none" : "876000h";
    const { error: authUpdateError } = await admin.auth.admin.updateUserById(
      targetId, { ban_duration: banDuration }
    );
    if (authUpdateError) {
      const { error: rollbackError } = await admin.from("profiles")
        .update({ status: previousStatus }).eq("id", targetId);
      if (rollbackError) {
        return json({
          error: "Supabase Auth could not update the account (" + authUpdateError.message +
            "), and the profile rollback also failed (" + rollbackError.message +
            "). Contact the platform administrator before retrying."
        }, 500);
      }
      return json({ error: authUpdateError.message }, 400);
    }

    await audit(target.school_id, "account.status_changed", targetId, { status });
    return json({ success: true, status });
  }

  if (action === "delete_user") {
    const targetId = String(body.user_id || "");
    if (!targetId) return json({ error: "Select an account to delete." }, 400);
    const { data: target, error: lookupError } = await admin.from("profiles")
      .select("id,role,platform_role,school_id,email")
      .eq("id", targetId).maybeSingle();
    if (lookupError || !target) return json({ error: "The selected account was not found." }, 404);
    if (target.platform_role === "MASTER_SUPER_ADMIN") {
      return json({ error: "The Master Super Admin account is protected and cannot be deleted here." }, 403);
    }
    if (!isMaster) {
      const isLearner = ["STUDENT", "STUDENT_FREE"].includes(String(target.role || "").toUpperCase());
      if (!isLearner || target.platform_role === "SCHOOL_ADMIN" || target.school_id !== actor.school_id || !has("manage_learners")) {
        return json({ error: "You may delete only learner accounts in your own school when learner-management permission has been granted." }, 403);
      }
    }
    // Do not retain the deleted auth/profile ID in the audit target FK. Keep identity in details instead.
    await audit(target.school_id, "account.deleted", null, { deleted_user_id: targetId, email: target.email, role: target.role });
    const { error: deleteError } = await admin.auth.admin.deleteUser(targetId);
    if (deleteError) return json({ error: "The account could not be deleted: " + deleteError.message }, 400);
    return json({ success: true, deleted_user_id: targetId });
  }

  if (action === "set_school_admin_permissions") {
    if (!isMaster) return json({ error: "Only the Master Super Admin can regulate school administrator permissions." }, 403);
    const targetId = String(body.user_id || "");
    const requested = (body.permissions && typeof body.permissions === "object") ? body.permissions as Record<string, unknown> : {};
    const next: Record<string, boolean> = {};
    for (const [key, value] of Object.entries(requested)) {
      if (permissionKeys.has(key) && typeof value === "boolean") next[key] = value;
    }
    const { data: target, error: lookupError } = await admin.from("profiles")
      .select("id,school_id,platform_role,permissions").eq("id", targetId).maybeSingle();
    if (lookupError || !target || target.platform_role !== "SCHOOL_ADMIN") return json({ error: "The selected school administrator was not found." }, 404);
    const existing = (target.permissions && typeof target.permissions === "object" && !Array.isArray(target.permissions))
      ? target.permissions as Record<string, unknown> : {};
    const merged: Record<string, unknown> = { ...existing };
    for (const [key, value] of Object.entries(next)) merged[key] = value;
    const { error } = await admin.from("profiles").update({ permissions: merged }).eq("id", targetId);
    if (error) return json({ error: error.message }, 400);
    await audit(target.school_id, "school_admin.permissions_changed", targetId, { permissions: next });
    return json({ success: true, permissions: merged });
  }

  if (action === "list_uploaded_resources") {
    if (!isMaster && (!isSchoolAdmin || ![
      "view_uploaded_resources", "edit_uploaded_resources",
      "toggle_uploaded_resources", "delete_uploaded_resources", "manage_school_content"
    ].some(has))) {
      return json({ error: "The Master Super Admin has not granted access to uploaded-resource management." }, 403);
    }
    let fileQuery = admin.from("content_resources").select("*").order("created_at", { ascending: false }).limit(1000);
    let linkQuery = admin.from("learning_space_links").select("*").order("created_at", { ascending: false }).limit(1000);
    if (!isMaster) {
      fileQuery = fileQuery.eq("school_id", actor.school_id);
      linkQuery = linkQuery.eq("school_id", actor.school_id);
    }
    const [fileResult, linkResult] = await Promise.all([fileQuery, linkQuery]);
    if (fileResult.error || linkResult.error) {
      const error = fileResult.error || linkResult.error;
      return json({
        error: "Could not load uploaded resources. Apply the global uploaded-resource management migration first. " + (error?.message || ""),
        code: error?.code || null
      }, 400);
    }
    const files = fileResult.data || [];
    const links = linkResult.data || [];
    const uploaderIds = [...new Set([
      ...files.map((row: Record<string, any>) => row.uploaded_by).filter(Boolean),
      ...links.map((row: Record<string, any>) => row.created_by).filter(Boolean)
    ])];
    const schoolIds = [...new Set([
      ...files.map((row: Record<string, any>) => row.school_id).filter(Boolean),
      ...links.map((row: Record<string, any>) => row.school_id).filter(Boolean)
    ])];
    const spaceIds = [...new Set([
      ...files.map((row: Record<string, any>) => row.space_id).filter(Boolean),
      ...links.map((row: Record<string, any>) => row.space_id).filter(Boolean)
    ])];
    const [profileResult, schoolResult, spaceResult] = await Promise.all([
      uploaderIds.length ? admin.from("profiles").select("id,name,email").in("id", uploaderIds) : Promise.resolve({ data: [], error: null }),
      schoolIds.length ? admin.from("schools").select("id,name").in("id", schoolIds) : Promise.resolve({ data: [], error: null }),
      spaceIds.length ? admin.from("global_learning_spaces").select("id,name,slug").in("id", spaceIds) : Promise.resolve({ data: [], error: null })
    ]);
    if (profileResult.error || schoolResult.error || spaceResult.error) {
      return json({ error: "Resource records loaded, but uploader or institution details could not be resolved." }, 400);
    }
    const profiles = new Map((profileResult.data || []).map((row: Record<string, any>) => [row.id, row]));
    const schools = new Map((schoolResult.data || []).map((row: Record<string, any>) => [row.id, row]));
    const spaces = new Map((spaceResult.data || []).map((row: Record<string, any>) => [row.id, row]));
    const fileItems = files.map((row: Record<string, any>) => {
      const uploader = profiles.get(row.uploaded_by);
      return {
        resource_type: "FILE", resource_id: row.id, title: row.title,
        description: row.description, school_id: row.school_id,
        school_name: row.school_id ? schools.get(row.school_id)?.name || "Unknown school" : "Global — all schools",
        space_id: row.space_id, space_name: spaces.get(row.space_id)?.name || "Learning space",
        uploader_id: row.uploaded_by, uploader_name: uploader?.name || row.uploaded_by_name || row.created_by_name || "Unavailable uploader",
        uploader_email: uploader?.email || row.uploaded_by_email || row.created_by_email || "", uploaded_at: row.created_at || null,
        uploaded_by_master: row.uploaded_by_master === true,
        status: row.status || "APPROVED", is_enabled: row.is_enabled !== false,
        category: row.category || "GENERAL", file_name: row.file_name || "",
        file_size: Number(row.file_size) || 0, mime_type: row.mime_type || "",
        subject_id: row.subject_id || null, class_id: row.class_id || null,
        education_level_id: row.education_level_id || null
      };
    });
    const linkItems = links.map((row: Record<string, any>) => {
      const uploader = profiles.get(row.created_by);
      return {
        resource_type: "LINK", resource_id: row.id, title: row.title,
        description: row.description, school_id: row.school_id,
        school_name: row.school_id ? schools.get(row.school_id)?.name || "Unknown school" : "Global — all schools",
        space_id: row.space_id, space_name: spaces.get(row.space_id)?.name || "Learning space",
        uploader_id: row.created_by, uploader_name: uploader?.name || row.created_by_name || "Unavailable uploader",
        uploader_email: uploader?.email || row.created_by_email || "", uploaded_at: row.created_at || null,
        uploaded_by_master: row.created_by_master === true,
        status: row.status || "APPROVED", is_enabled: row.is_enabled !== false,
        category: row.link_type || "REFERENCE", url: row.url || "",
        subject_id: row.subject_id || null, class_id: row.class_id || null,
        education_level_id: row.education_level_id || null
      };
    });
    return json({ resources: [...fileItems, ...linkItems].sort((a, b) =>
      String(b.uploaded_at || "").localeCompare(String(a.uploaded_at || ""))
    ) });
  }

  if (action === "update_uploaded_resource") {
    const resourceType = String(body.resource_type || "").toUpperCase();
    const resourceId = String(body.resource_id || "").trim();
    if (!resourceId || !["FILE", "LINK"].includes(resourceType)) return json({ error: "Choose a valid resource." }, 400);
    if (!isMaster && (!isSchoolAdmin || !(has("edit_uploaded_resources") || has("manage_school_content")))) {
      return json({ error: "The Master Super Admin has not granted resource-editing permission." }, 403);
    }
    let row: Record<string, any> | null = null;
    let lookupError: any = null;
    if (resourceType === "FILE") {
      const result = await admin.from("content_resources").select("id,school_id,uploaded_by_master,title").eq("id", resourceId).maybeSingle();
      row = result.data; lookupError = result.error;
    } else {
      const result = await admin.from("learning_space_links").select("id,school_id,created_by_master,title").eq("id", resourceId).maybeSingle();
      row = result.data; lookupError = result.error;
    }
    if (lookupError || !row) return json({ error: "The selected resource was not found." }, 404);
    if (!isMaster && (row.school_id !== actor.school_id || row.school_id === null ||
      (resourceType === "FILE" ? row.uploaded_by_master : row.created_by_master))) {
      return json({ error: "School administrators may edit only non-global resources belonging to their own school." }, 403);
    }
    const title = String(body.title || "").trim().slice(0, 180);
    const description = String(body.description || "").trim().slice(0, 2000) || null;
    if (!title) return json({ error: "A resource title is required." }, 400);
    const changes: Record<string, unknown> = { title, description, updated_at: new Date().toISOString() };
    if (resourceType === "FILE") {
      const category = String(body.category || "GENERAL").toUpperCase();
      const allowed = new Set(["GENERAL","NOTES","WORKSHEET","ASSIGNMENT","EXAM","VIDEO","AUDIO","PODCAST","MAP","EXPERIMENT","SIMULATION_GUIDE","PRESENTATION"]);
      if (!allowed.has(category)) return json({ error: "Choose a valid learning-resource category." }, 400);
      changes.category = category;
    } else {
      const linkType = String(body.category || "REFERENCE").toUpperCase();
      const allowed = new Set(["REFERENCE","SIMULATION","VIRTUAL_LAB","MAP","VIDEO","PODCAST"]);
      const url = String(body.url || "").trim();
      if (!allowed.has(linkType) || !/^https:\/\//i.test(url)) return json({ error: "Choose a valid link type and HTTPS address." }, 400);
      changes.link_type = linkType;
      changes.url = url;
    }
    const table = resourceType === "FILE" ? "content_resources" : "learning_space_links";
    const { error } = await admin.from(table).update(changes).eq("id", resourceId);
    if (error) return json({ error: "Resource update failed: " + error.message }, 400);
    await audit(row.school_id, "resource.updated", resourceId, { resource_type: resourceType, title });
    return json({ success: true });
  }

  if (action === "set_uploaded_resource_enabled") {
    const resourceType = String(body.resource_type || "").toUpperCase();
    const resourceId = String(body.resource_id || "").trim();
    const enabled = body.enabled === true;
    if (!resourceId || !["FILE", "LINK"].includes(resourceType)) return json({ error: "Choose a valid resource." }, 400);
    if (!isMaster && (!isSchoolAdmin || !(has("toggle_uploaded_resources") || has("manage_school_content")))) {
      return json({ error: "The Master Super Admin has not granted resource activation/deactivation permission." }, 403);
    }
    let row: Record<string, any> | null = null;
    let lookupError: any = null;
    if (resourceType === "FILE") {
      const result = await admin.from("content_resources").select("id,school_id,uploaded_by_master,title").eq("id", resourceId).maybeSingle();
      row = result.data; lookupError = result.error;
    } else {
      const result = await admin.from("learning_space_links").select("id,school_id,created_by_master,title").eq("id", resourceId).maybeSingle();
      row = result.data; lookupError = result.error;
    }
    if (lookupError || !row) return json({ error: "The selected resource was not found." }, 404);
    if (!isMaster && (row.school_id !== actor.school_id || row.school_id === null ||
      (resourceType === "FILE" ? row.uploaded_by_master : row.created_by_master))) {
      return json({ error: "School administrators may change availability only for non-global resources in their own school." }, 403);
    }
    const table = resourceType === "FILE" ? "content_resources" : "learning_space_links";
    const { error } = await admin.from(table).update({ is_enabled: enabled, updated_at: new Date().toISOString() }).eq("id", resourceId);
    if (error) return json({ error: "Resource availability could not be changed: " + error.message }, 400);
    await audit(row.school_id, enabled ? "resource.enabled" : "resource.disabled", resourceId, { resource_type: resourceType, title: row.title });
    return json({ success: true, is_enabled: enabled });
  }

  if (action === "delete_uploaded_resource") {
    const resourceType = String(body.resource_type || "").toUpperCase();
    const resourceId = String(body.resource_id || "").trim();
    if (!resourceId || !["FILE", "LINK"].includes(resourceType)) return json({ error: "Choose a valid resource." }, 400);
    if (!isMaster && (!isSchoolAdmin || !(has("delete_uploaded_resources") || has("manage_school_content")))) {
      return json({ error: "The Master Super Admin has not granted permanent resource-deletion permission." }, 403);
    }
    let row: Record<string, any> | null = null;
    let lookupError: any = null;
    if (resourceType === "FILE") {
      const result = await admin.from("content_resources").select("id,school_id,uploaded_by_master,title,storage_path").eq("id", resourceId).maybeSingle();
      row = result.data; lookupError = result.error;
    } else {
      const result = await admin.from("learning_space_links").select("id,school_id,created_by_master,title").eq("id", resourceId).maybeSingle();
      row = result.data; lookupError = result.error;
    }
    if (lookupError || !row) return json({ error: "The selected resource was not found." }, 404);
    if (!isMaster && (row.school_id !== actor.school_id || row.school_id === null ||
      (resourceType === "FILE" ? row.uploaded_by_master : row.created_by_master))) {
      return json({ error: "School administrators may permanently delete only non-global resources belonging to their own school." }, 403);
    }
    if (resourceType === "FILE" && row.storage_path) {
      const { error: storageError } = await admin.storage.from("school-content").remove([row.storage_path]);
      if (storageError) return json({ error: "The file could not be removed from Storage; its catalogue record was preserved. " + storageError.message }, 400);
    }
    const table = resourceType === "FILE" ? "content_resources" : "learning_space_links";
    const { error } = await admin.from(table).delete().eq("id", resourceId);
    if (error) return json({ error: "The Storage object was removed, but the catalogue record could not be deleted. Contact the platform administrator. " + error.message }, 400);
    await audit(row.school_id, "resource.permanently_deleted", resourceId, { resource_type: resourceType, title: row.title });
    return json({ success: true, deleted_resource_id: resourceId });
  }

  if (action === "update_school_details") {
    const schoolId = isMaster ? String(body.school_id || "") : String(actor.school_id || "");
    if (!isMaster && !has("manage_school_settings")) {
      return json({ error: "Your Master Super Admin has not granted school-settings permission." }, 403);
    }
    if (!schoolId || (!isMaster && schoolId !== actor.school_id)) {
      return json({ error: "You cannot edit another school's details." }, 403);
    }
    const name = String(body.name || "").trim();
    const contactEmail = String(body.contact_email || "").trim().toLowerCase() || null;
    if (name.length < 2) return json({ error: "School name must contain at least two characters." }, 400);
    if (contactEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail)) return json({ error: "Enter a valid school contact email." }, 400);
    const { data: updatedSchool, error } = await admin.from("schools")
      .update({ name, contact_email: contactEmail, updated_at: new Date().toISOString() })
      .eq("id", schoolId).select("id").maybeSingle();
    if (error) return json({ error: error.message }, 400);
    if (!updatedSchool) return json({ error: "The selected school was not found." }, 404);
    await audit(schoolId, "school.details_updated", schoolId, { name, contact_email: contactEmail });
    return json({ success: true });
  }


  if (action === "set_teacher_permissions") {
    const targetId = String(body.user_id || "");
    const requested = (body.permissions && typeof body.permissions === "object") ? body.permissions as Record<string, unknown> : {};
    const teacherKeys = new Set(["manage_checklist_assessments","delete_checklist_assessments","edit_checklist_records","delete_checklist_records","viewCurriculum","viewLessons","viewPaidLessons","createLessons","editLessons","deleteLessons","upload_content","edit_own_content","delete_own_content","publish_content","liveStudio","camera","microphone","screen","chat","whiteboard","sharePlatform","changePassword","viewNotifications","view_school_spaces",
        "manage_space_digital_library","manage_space_science_lab","manage_space_geography_lab",
        "manage_space_podcast_studio","manage_space_other_departments",
        "manage_weekly_content","manage_assessments","view_academic_results","manage_results"]);
    const { data: target, error: lookupError } = await admin.from("profiles")
      .select("id,school_id,role,platform_role,permissions").eq("id", targetId).maybeSingle();
    if (lookupError || !target || target.platform_role === "SCHOOL_ADMIN" || String(target.role).toUpperCase() !== "TUTOR") {
      return json({ error: "The selected teacher account was not found." }, 404);
    }
    if (!isMaster && !has("manage_teachers")) return json({ error: "Your Master Super Admin has not granted teacher-management authority." }, 403);
    if (!isMaster && target.school_id !== actor.school_id) return json({ error: "You cannot manage a teacher from another school." }, 403);
    const next: Record<string, boolean> = { ...((target.permissions && typeof target.permissions === "object") ? target.permissions : {}) };
    for (const key of teacherKeys) {
      if (!isMaster && (["manage_checklist_assessments","delete_checklist_assessments","edit_checklist_records","delete_checklist_records"].includes(key) || !has(key))) continue; // Checklist edit/delete powers are Master-only delegations.
      if (typeof requested[key] === "boolean") next[key] = requested[key];
    }
    const { error } = await admin.from("profiles").update({ permissions: next }).eq("id", targetId);
    if (error) return json({ error: error.message }, 400);
    await audit(target.school_id, "teacher.permissions_changed", targetId, { permissions: next });
    return json({ success: true, permissions: next });
  }

  if (action === "set_school_logo") {
    if (!isMaster) return json({ error: "Only the Master Super Admin can change school logos." }, 403);
    const schoolId = String(body.school_id || "");
    const logoPath = String(body.logo_path || "");
    if (!schoolId || !logoPath || !logoPath.startsWith(schoolId + "/") || logoPath.includes("..")) {
      return json({ error: "Invalid school logo path." }, 400);
    }
    const { data: updated, error } = await admin.from("schools")
      .update({ logo_path: logoPath, updated_at: new Date().toISOString() })
      .eq("id", schoolId).select("id").maybeSingle();
    if (error) return json({ error: error.message }, 400);
    if (!updated) return json({ error: "School not found." }, 404);
    await audit(schoolId, "school.logo_updated", schoolId, { logo_path: logoPath });
    return json({ success: true, logo_path: logoPath });
  }

  if (action === "set_school_status") {
    if (!isMaster) return json({ error: "Only the Master Super Admin can change a school's status." }, 403);
    const schoolId = String(body.school_id || "");
    const status = String(body.status || "").toUpperCase();
    if (!schoolId || !["ACTIVE", "DISABLED", "PAUSED", "SUSPENDED"].includes(status)) return json({ error: "A valid school and status are required." }, 400);
    const { data: updatedSchool, error } = await admin.from("schools")
      .update({ status, updated_at: new Date().toISOString() })
      .eq("id", schoolId).select("id").maybeSingle();
    if (error) return json({ error: error.message }, 400);
    if (!updatedSchool) return json({ error: "The selected school was not found." }, 404);
    await audit(schoolId, "school.status_changed", schoolId, { status });
    return json({ success: true, status });
  }

  if (action === "delete_school") {
    if (!isMaster) return json({ error: "Only the Master Super Admin can delete or archive schools." }, 403);
    const schoolId = String(body.school_id || "");
    if (!schoolId) return json({ error: "Select a school to delete." }, 400);
    const { data: target, error: lookupError } = await admin.from("schools")
      .select("id,name,slug,status").eq("id", schoolId).maybeSingle();
    if (lookupError || !target) return json({ error: "The selected school was not found." }, 404);
    if (target.status === "DELETED") return json({ success: true, status: "DELETED", already_deleted: true });
    const { data: updated, error } = await admin.from("schools")
      .update({ status: "DELETED", updated_at: new Date().toISOString() })
      .eq("id", schoolId).select("id").maybeSingle();
    if (error) return json({ error: error.message }, 400);
    if (!updated) return json({ error: "The selected school was not found." }, 404);
    await audit(schoolId, "school.deleted_archived", schoolId, {
      name: target.name, slug: target.slug, previous_status: target.status,
      deletion_mode: "SOFT_DELETE_DATA_PRESERVED"
    });
    return json({ success: true, status: "DELETED", data_preserved: true });
  }

  if (action === "update_school_dashboard_settings") {
    if (!isMaster) return json({ error: "Only the Master Super Admin can configure school dashboards." }, 403);
    const schoolId = String(body.school_id || "");
    const enabled = body.dashboard_enabled === true;
    const raw = (body.dashboard_settings && typeof body.dashboard_settings === "object")
      ? body.dashboard_settings as Record<string, unknown> : {};
    const title = String(raw.title || "").trim().slice(0, 100);
    const welcome = String(raw.welcome_message || "").trim().slice(0, 240);
    const settings = {
      title, welcome_message: welcome,
      show_stats: raw.show_stats !== false,
      show_activity: raw.show_activity !== false,
      show_learning: raw.show_learning !== false
    };
    if (!schoolId) return json({ error: "Select a school before saving dashboard settings." }, 400);
    const { data: updated, error } = await admin.from("schools")
      .update({ dashboard_enabled: enabled, dashboard_settings: settings, updated_at: new Date().toISOString() })
      .eq("id", schoolId).select("id").maybeSingle();
    if (error) {
      const missingDashboardColumn = error.code === "42703" ||
        /dashboard_enabled|dashboard_settings|column .* does not exist/i.test(error.message || "");
      return json({
        error: missingDashboardColumn
          ? "The live schools table is missing dashboard settings columns. Apply the dashboard settings repair migration, then retry."
          : error.message,
        code: error.code || null,
        details: error.details || null,
        hint: error.hint || null,
        action: "update_school_dashboard_settings"
      }, missingDashboardColumn ? 500 : 400);
    }
    if (!updated) return json({ error: "The selected school was not found." }, 404);
    await audit(schoolId, "school.dashboard_settings_updated", schoolId, {
      dashboard_enabled: enabled, dashboard_settings: settings
    });
    return json({ success: true, dashboard_enabled: enabled, dashboard_settings: settings });
  }

  if (action === "set_lesson_access") {
    const learnerId = String(body.learner_id || "");
    const lessonId = String(body.lesson_id || "");
    const enabled = body.enabled === true;
    const { data: learner } = await admin.from("profiles")
      .select("id,role,school_id").eq("id", learnerId).maybeSingle();
    const { data: lesson } = await admin.from("lessons")
      .select("id,school_id").eq("id", lessonId).maybeSingle();
    if (!learner || !['STUDENT', 'STUDENT_FREE'].includes(String(learner.role || '').toUpperCase()) || !lesson || learner.school_id !== lesson.school_id) {
      return json({ error: "The learner and lesson must belong to the same school." }, 400);
    }
    if (!isMaster && (learner.school_id !== actor.school_id || !has("grant_content_access"))) {
      return json({ error: "Your permissions do not allow you to grant lesson access for this school." }, 403);
    }
    const { error } = await admin.from("learner_lesson_access").upsert({
      school_id: learner.school_id, learner_id: learnerId, lesson_id: lessonId,
      enabled, granted_by: actorId, updated_at: new Date().toISOString()
    }, { onConflict: "learner_id,lesson_id" });
    if (error) return json({ error: error.message }, 400);
    await audit(learner.school_id, enabled ? "lesson.access_granted" : "lesson.access_revoked", learnerId, { lesson_id: lessonId });
    return json({ success: true, enabled });
  }

  return json({ error: "Unknown tenant management action." }, 400);
});
