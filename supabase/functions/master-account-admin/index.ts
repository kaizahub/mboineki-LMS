import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Max-Age": "86400",
  "Vary": "Origin"
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { ...corsHeaders, "Content-Type": "application/json" }
});

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !anonKey || !serviceRoleKey) return json({ error: "Server environment is incomplete." }, 500);

  const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "").trim();
  if (!token) return json({ error: "Sign in required." }, 401);

  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: "Bearer " + token } },
    auth: { persistSession: false, autoRefreshToken: false }
  });
  const admin = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } });

  const { data: authData, error: authError } = await userClient.auth.getUser(token);
  if (authError || !authData.user) return json({ error: "Session invalid or expired." }, 401);

  const actorId = authData.user.id;
  const { data: actor, error: actorError } = await admin.from("profiles")
    .select("id,platform_role,status").eq("id", actorId).maybeSingle();
  if (actorError || !actor || String(actor.status || "ACTIVE").toUpperCase() !== "ACTIVE") {
    return json({ error: "Active LMS administrator profile required." }, 403);
  }
  if (actor.platform_role !== "MASTER_SUPER_ADMIN") return json({ error: "Only the Master Super Admin may edit account contact details." }, 403);

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return json({ error: "Request body must be valid JSON." }, 400); }
  const action = String(body.action || "").trim();
  const targetId = String(body.user_id || "").trim();
  if (!targetId) return json({ error: "A target account ID is required." }, 400);

  const { data: targetBasics, error: basicsError } = await admin.from("profiles")
    .select("id,email,name,platform_role,status,role")
    .eq("id", targetId).maybeSingle();
  if (basicsError || !targetBasics) return json({ error: "The selected account was not found." }, 404);
  const targetIsMaster = targetBasics.platform_role === "MASTER_SUPER_ADMIN";
  if (targetIsMaster && targetId !== actorId) return json({ error: "Other Master Super Admin accounts are protected." }, 403);
  if (targetId === actorId && ["delete_account","set_status","set_role"].includes(action)) {
    return json({ error: "For safety, the Master Super Admin cannot delete, disable, or change their own role." }, 403);
  }

  if (action === "set_status") {
    const status = String(body.status || "").toUpperCase();
    if (!["ACTIVE","DISABLED"].includes(status)) return json({ error: "Choose ACTIVE or DISABLED." }, 400);
    const { error } = await admin.from("profiles").update({ status }).eq("id",targetId);
    if (error) return json({ error: "Account status update failed: " + error.message }, 400);
    return json({ success:true, status });
  }

  if (action === "set_role") {
    const role = String(body.role || "").toUpperCase();
    if (!["ADMIN","TUTOR","STUDENT","STUDENT_FREE"].includes(role)) return json({ error: "Invalid account role." }, 400);
    const { error } = await admin.from("profiles").update({ role }).eq("id",targetId);
    if (error) return json({ error: "Account role update failed: " + error.message }, 400);
    return json({ success:true, role });
  }

  if (action === "delete_account") {
    const { error } = await admin.auth.admin.deleteUser(targetId);
    if (error) return json({ error: "Auth account deletion failed: " + error.message }, 400);
    return json({ success:true, deleted:true });
  }

  if (action !== "update_account") return json({ error: "Unsupported action." }, 400);
  const name = String(body.name || "").trim().slice(0, 160);
  const email = String(body.email || "").trim().toLowerCase();
  const phone = String(body.phone || "").trim();
  const institutionName = String(body.institution_name || "").trim().slice(0, 180);
  const schoolId = body.school_id === null || body.school_id === "" ? null : String(body.school_id).trim();

  if (!targetId || name.length < 2) return json({ error: "Enter the account full name." }, 400);
  if (!/^\S+@\S+\.\S+$/.test(email)) return json({ error: "Enter a valid email address." }, 400);
  if (phone && (phone.length > 30 || !/^[+0-9() .-]+$/.test(phone) || phone.replace(/\D/g, "").length < 7)) {
    return json({ error: "Enter a valid phone number or leave it blank." }, 400);
  }

  const { data: target, error: targetError } = await admin.from("profiles")
    .select("id,email,name,platform_role,school_id,institution_name,phone")
    .eq("id", targetId).maybeSingle();
  if (targetError || !target) return json({ error: "The selected account was not found." }, 404);
  if (target.platform_role === "MASTER_SUPER_ADMIN" && targetId !== actorId) {
    return json({ error: "Another Master Super Admin account is protected from contact editing." }, 403);
  }

  let resolvedInstitution = institutionName;
  if (schoolId) {
    const { data: school, error: schoolError } = await admin.from("schools")
      .select("id,name,status").eq("id", schoolId).maybeSingle();
    if (schoolError || !school || (String(school.status || "").toUpperCase() !== "ACTIVE" && school.id !== target.school_id)) {
      return json({ error: "Select a valid active institution." }, 400);
    }
    resolvedInstitution = school.name;
  }

  const oldEmail = String(target.email || "").trim().toLowerCase();
  const emailChanged = email !== oldEmail;
  if (emailChanged) {
    const { error: authUpdateError } = await admin.auth.admin.updateUserById(targetId, { email, email_confirm: true });
    if (authUpdateError) return json({ error: "Authentication email update failed: " + authUpdateError.message }, 400);
  }

  const { data: updated, error: profileUpdateError } = await admin.from("profiles")
    .update({ name, email, phone: phone || null, institution_name: resolvedInstitution || null, school_id: schoolId })
    .eq("id", targetId)
    .select("id,name,email,phone,institution_name,school_id")
    .maybeSingle();

  if (profileUpdateError || !updated) {
    if (emailChanged && oldEmail) {
      const { error: rollbackError } = await admin.auth.admin.updateUserById(targetId, { email: oldEmail, email_confirm: true });
      if (rollbackError) console.error("Auth email rollback failed:", rollbackError.message);
    }
    return json({ error: "Account contact update failed: " + (profileUpdateError?.message || "No updated profile was returned.") }, 400);
  }

  try {
    const { error: auditError } = await admin.from("tenant_audit_logs").insert({
      school_id: schoolId, actor_id: actorId, action: "master.account.contact_updated",
      target_id: targetId,
      details: {
        previous_name: target.name || null, name, previous_email: oldEmail, email, previous_phone: target.phone || null, phone,
        previous_institution: target.institution_name || null, institution_name: resolvedInstitution,
        previous_school_id: target.school_id || null, school_id: schoolId
      }
    });
    if (auditError) console.warn("Account contact audit failed:", auditError.message);
  } catch (auditError) {
    console.warn("Account contact audit failed:", auditError);
  }

  return json({ success: true, account: updated, email_changed: emailChanged });
});
