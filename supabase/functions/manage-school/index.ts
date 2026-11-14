import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { ...corsHeaders, "Content-Type": "application/json" },
});
const permissionDefaults = {
  can_invite_learners: true, can_invite_teachers: false, can_manage_learners: true,
  can_manage_content_access: true, can_manage_lessons: true, can_manage_curriculum: false,
  can_view_reports: true, can_view_curriculum: true, can_view_lessons: true,
  can_view_paid_lessons: true, can_change_password: true, can_use_live_studio: false,
  can_use_camera: false, can_use_microphone: false, can_share_screen: false,
  can_use_whiteboard: false, can_use_chat: false, can_share_platform: false,
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "POST required." }, 405);
  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  if (!supabaseUrl || !anonKey || !serviceKey) return json({ error: "Server configuration is incomplete." }, 500);

  const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  if (!token) return json({ error: "Authentication required." }, 401);
  const callerClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: "Bearer " + token } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const adminClient = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: authData, error: authError } = await callerClient.auth.getUser(token);
  if (authError || !authData.user) return json({ error: "Invalid or expired session." }, 401);
  const callerId = authData.user.id;

  const [{ data: callerProfile, error: profileError }, { data: rootRecord }] = await Promise.all([
    adminClient.from("profiles").select("id,role,status,school_id,email").eq("id", callerId).maybeSingle(),
    adminClient.from("platform_super_admins").select("user_id").eq("user_id", callerId).maybeSingle(),
  ]);
  if (profileError || !callerProfile) return json({ error: "Your LMS profile could not be verified." }, 403);
  const isRoot = !!rootRecord;
  const isSchoolAdmin = callerProfile.role === "ADMIN" && !!callerProfile.school_id && callerProfile.status === "ACTIVE";
  if (!isRoot && !isSchoolAdmin) return json({ error: "You are not authorized to manage schools or accounts." }, 403);

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return json({ error: "Invalid JSON body." }, 400); }
  const action = String(body.action || "");
  const schoolId = String(body.school_id || callerProfile.school_id || "");

  const getSchool = async (id: string) => {
    const { data, error } = await adminClient.from("schools").select("*").eq("id", id).maybeSingle();
    if (error || !data) throw new Error("School not found.");
    if (!isRoot && data.id !== callerProfile.school_id) throw new Error("You cannot manage another school's data.");
    if (data.status !== "ACTIVE" && !isRoot) throw new Error("This school is suspended. Contact the platform administrator.");
    return data;
  };
  const requirePermission = async (key: keyof typeof permissionDefaults, id = schoolId) => {
    if (isRoot) return;
    const school = await getSchool(id);
    const permissions = { ...permissionDefaults, ...(school.admin_permissions || {}) };
    if (!permissions[key]) throw new Error("The platform administrator has not granted this permission.");
  };
  const audit = async (targetSchool: string | null, actionName: string, targetId: string | null, details: Record<string, unknown> = {}) => {
    await adminClient.from("school_audit_logs").insert({
      school_id: targetSchool, actor_id: callerId, action: actionName, target_id: targetId, details,
    });
  };

  try {
    if (action === "create_school") {
      if (!isRoot) return json({ error: "Only the platform super administrator can create schools." }, 403);
      const name = String(body.name || "").trim();
      if (name.length < 2 || name.length > 140) return json({ error: "Enter a school name between 2 and 140 characters." }, 400);
      const slug = String(body.slug || name.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")).slice(0, 70);
      if (!slug) return json({ error: "A valid school URL key could not be generated." }, 400);
      const { data, error } = await adminClient.from("schools").insert({
        name, slug, contact_email: String(body.contact_email || "").trim() || null,
        contact_phone: String(body.contact_phone || "").trim() || null,
        address: String(body.address || "").trim() || null,
        admin_permissions: { ...permissionDefaults, ...((body.admin_permissions && typeof body.admin_permissions === "object") ? body.admin_permissions as Record<string, boolean> : {}) },
        created_by: callerId,
      }).select("*").single();
      if (error) return json({ error: error.message }, 400);
      await audit(data.id, "school.created", data.id, { name, slug });
      return json({ school: data });
    }

    if (action === "update_school" || action === "set_school_status" || action === "set_school_permissions") {
      if (!isRoot) return json({ error: "Only the platform super administrator can change school settings." }, 403);
      const school = await getSchool(schoolId);
      let update: Record<string, unknown> = {};
      if (action === "update_school") {
        const name = String(body.name || "").trim();
        if (name.length < 2) return json({ error: "School name is required." }, 400);
        update = { name, contact_email: String(body.contact_email || "").trim() || null, contact_phone: String(body.contact_phone || "").trim() || null, address: String(body.address || "").trim() || null, updated_at: new Date().toISOString() };
      } else if (action === "set_school_status") {
        const status = String(body.status || "").toUpperCase();
        if (!["ACTIVE", "SUSPENDED", "ARCHIVED"].includes(status)) return json({ error: "Invalid school status." }, 400);
        update = { status, updated_at: new Date().toISOString() };
      } else {
        const permissions = body.admin_permissions as Record<string, boolean>;
        if (!permissions || typeof permissions !== "object") return json({ error: "School permissions are required." }, 400);
        update = { admin_permissions: { ...permissionDefaults, ...permissions }, updated_at: new Date().toISOString() };
      }
      const { data, error } = await adminClient.from("schools").update(update).eq("id", school.id).select("*").single();
      if (error) return json({ error: error.message }, 400);
      await audit(school.id, action, school.id, update);
      return json({ school: data });
    }

    if (action === "invite_user") {
      const email = String(body.email || "").trim().toLowerCase();
      const name = String(body.name || "").trim();
      const role = String(body.role || "STUDENT").toUpperCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ error: "Enter a valid email address." }, 400);
      if (name.length < 2) return json({ error: "Enter the person's full name." }, 400);
      if (!["SCHOOL_ADMIN", "TUTOR", "STUDENT"].includes(role)) return json({ error: "Invalid account role." }, 400);
      if (role === "SCHOOL_ADMIN" && !isRoot) return json({ error: "Only the platform super administrator can appoint school administrators." }, 403);
      const school = await getSchool(schoolId);
      if (role === "STUDENT") await requirePermission("can_invite_learners", school.id);
      if (role === "TUTOR") await requirePermission("can_invite_teachers", school.id);
      const profileRole = role === "SCHOOL_ADMIN" ? "ADMIN" : role;
      const { data: inviteData, error: inviteError } = await adminClient.auth.admin.inviteUserByEmail(email, {
        data: { name, role: profileRole, school_id: school.id },
      });
      if (inviteError || !inviteData.user) return json({ error: inviteError?.message || "Invitation could not be created." }, 400);
      const { error: upsertError } = await adminClient.from("profiles").upsert({
        id: inviteData.user.id, email, name, role: profileRole, school_id: school.id,
        status: "ACTIVE", content_access_enabled: role !== "STUDENT",
      }, { onConflict: "id" });
      if (upsertError) return json({ error: "Invitation was created, but the LMS profile could not be completed: " + upsertError.message }, 500);
      await audit(school.id, "user.invited", inviteData.user.id, { email, role });
      return json({ user_id: inviteData.user.id, email, role: profileRole, message: "Invitation sent. The user must open the email and set a password." });
    }

    if (action === "set_admin_status") {
      if (!isRoot) return json({ error: "Only the platform super administrator can manage school administrator accounts." }, 403);
      const targetId = String(body.user_id || "");
      const status = String(body.status || "").toUpperCase();
      if (!targetId || !["ACTIVE", "DISABLED"].includes(status)) return json({ error: "A valid school administrator and status are required." }, 400);
      const { data: target, error: targetError } = await adminClient.from("profiles").select("id,role,school_id").eq("id", targetId).maybeSingle();
      if (targetError || !target || target.role !== "ADMIN" || !target.school_id) return json({ error: "The selected account is not a school administrator." }, 404);
      const { error } = await adminClient.from("profiles").update({ status }).eq("id", targetId);
      if (error) return json({ error: error.message }, 400);
      const { error: authStatusError } = await adminClient.auth.admin.updateUserById(targetId, {
        ban_duration: status === "DISABLED" ? "876000h" : "none",
      });
      if (authStatusError) return json({ error: "Profile status changed, but Supabase could not revoke or restore the sign-in session: " + authStatusError.message }, 500);
      await audit(target.school_id, "school_admin.status_changed", targetId, { status });
      return json({ user_id: targetId, status });
    }

    if (action === "set_user_status" || action === "set_content_access") {
      const targetId = String(body.user_id || "");
      if (!targetId) return json({ error: "User ID is required." }, 400);
      const { data: target, error: targetError } = await adminClient.from("profiles").select("id,role,school_id,email").eq("id", targetId).maybeSingle();
      if (targetError || !target) return json({ error: "User not found." }, 404);
      if (target.role === "ADMIN" || target.role === "SCHOOL_ADMIN") return json({ error: "School administrators and platform administrators cannot be changed through learner controls." }, 403);
      if (action === "set_content_access" && target.role !== "STUDENT") return json({ error: "Content access controls apply to learner accounts only." }, 403);
      if (!isRoot && target.school_id !== callerProfile.school_id) return json({ error: "You cannot manage a learner from another school." }, 403);
      const school = await getSchool(target.school_id || schoolId);
      if (action === "set_user_status") {
        await requirePermission("can_manage_learners", school.id);
        const status = String(body.status || "").toUpperCase();
        if (!["ACTIVE", "DISABLED"].includes(status)) return json({ error: "Invalid account status." }, 400);
        const { error } = await adminClient.from("profiles").update({ status }).eq("id", targetId);
        if (error) return json({ error: error.message }, 400);
        const { error: authStatusError } = await adminClient.auth.admin.updateUserById(targetId, {
          ban_duration: status === "DISABLED" ? "876000h" : "none",
        });
        if (authStatusError) return json({ error: "Profile status changed, but Supabase could not revoke or restore the sign-in session: " + authStatusError.message }, 500);
        await audit(school.id, "user.status_changed", targetId, { status });
        return json({ user_id: targetId, status });
      }
      await requirePermission("can_manage_content_access", school.id);
      const enabled = body.enabled === true;
      const { error } = await adminClient.from("profiles").update({ content_access_enabled: enabled }).eq("id", targetId);
      if (error) return json({ error: error.message }, 400);
      await audit(school.id, "learner.content_access_changed", targetId, { enabled });
      return json({ user_id: targetId, content_access_enabled: enabled });
    }
    return json({ error: "Unknown management action." }, 400);
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "Management action failed." }, 400);
  }
});
