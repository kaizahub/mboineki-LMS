import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": [
    "authorization", "x-client-info", "apikey", "content-type",
    "x-supabase-api-version", "x-supabase-client-platform",
    "x-supabase-client-version", "x-supabase-client-runtime",
    "x-supabase-client-runtime-version"
  ].join(", "),
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Max-Age": "86400",
  "Vary": "Origin"
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { ...corsHeaders, "Content-Type": "application/json" }
});
const readEnv = (name: string) => (Deno.env.get(name) || "").trim();
const readDefaultKey = (name: string) => {
  try {
    const parsed = JSON.parse(Deno.env.get(name) || "{}");
    return typeof parsed?.default === "string" ? parsed.default.trim() : "";
  } catch { return ""; }
};
const cleanRoomCode = (value: unknown) => {
  const room = String(value || "").trim().toLowerCase();
  return /^[a-z0-9-]{3,48}$/.test(room) ? room : null;
};
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);

  const supabaseUrl = readEnv("SUPABASE_URL");
  const anonKey = readEnv("SUPABASE_ANON_KEY") || readDefaultKey("SUPABASE_PUBLISHABLE_KEYS");
  const serviceRoleKey = readEnv("SUPABASE_SERVICE_ROLE_KEY") || readDefaultKey("SUPABASE_SECRET_KEYS");
  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    return json({ error: "Classroom roster service configuration is incomplete." }, 500);
  }

  const bearer = (req.headers.get("Authorization") || "").replace(/^Bearer\\s+/i, "").trim();
  if (!bearer) return json({ error: "Sign in before managing classroom members." }, 401);
  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: "Bearer " + bearer } },
    auth: { persistSession: false, autoRefreshToken: false }
  });
  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
  const { data: authData, error: authError } = await userClient.auth.getUser(bearer);
  if (authError || !authData.user) return json({ error: "Your sign-in session is invalid or expired." }, 401);

  const { data: actor, error: actorError } = await admin.from("profiles")
    .select("id,name,role,status,platform_role,school_id")
    .eq("id", authData.user.id).maybeSingle();
  if (actorError || !actor || String(actor.status || "ACTIVE").toUpperCase() !== "ACTIVE") {
    return json({ error: "Your LMS profile is missing, pending or disabled." }, 403);
  }

  const isMaster = actor.platform_role === "MASTER_SUPER_ADMIN";
  const isSchoolAdmin = actor.platform_role === "SCHOOL_ADMIN" && actor.role === "ADMIN";
  const isTutor = actor.role === "TUTOR";
  if (!isMaster && !isSchoolAdmin && !isTutor) {
    return json({ error: "Only teachers, authorised school administrators and the Master Super Admin can manage classroom rosters." }, 403);
  }

  let body: Record<string, unknown>;
  try { body = await req.json(); }
  catch { return json({ error: "Request body must be valid JSON." }, 400); }
  const roomCode = cleanRoomCode(body.room_id);
  if (!roomCode) return json({ error: "Enter a valid classroom room code (3–48 letters, numbers or hyphens)." }, 400);

  const requestedSchoolId = String(body.school_id || "").trim();
  const schoolId = isMaster ? requestedSchoolId : String(actor.school_id || "");
  if (!schoolId || !UUID.test(schoolId)) return json({ error: "Select an active school for this classroom." }, 400);
  if (!isMaster && schoolId !== actor.school_id) return json({ error: "You can manage rooms in your own school only." }, 403);

  const { data: school, error: schoolError } = await admin.from("schools")
    .select("id,status").eq("id", schoolId).maybeSingle();
  if (schoolError || !school || String(school.status).toUpperCase() !== "ACTIVE") {
    return json({ error: "The selected school does not exist or is inactive." }, 403);
  }

  const action = String(body.action || "list");
  if (action === "list") {
    const [{ data: members, error: membersError }, { data: assignments, error: assignmentError }] = await Promise.all([
      admin.from("profiles").select("id,name,status").eq("school_id", schoolId)
        .in("role", ["STUDENT", "STUDENT_FREE"]).eq("status", "ACTIVE")
        .order("name", { ascending: true }).limit(1000),
      admin.from("classroom_room_assignments").select("member_id,created_at")
        .eq("school_id", schoolId).eq("room_code", roomCode).order("created_at", { ascending: true })
    ]);
    if (membersError) return json({ error: "Could not load learners for this school." }, 500);
    if (assignmentError) {
      console.error("Classroom roster lookup failed:", assignmentError);
      return json({ error: "Could not load this room's roster. Apply the classroom room assignments database migration first." }, 500);
    }
    return json({
      school_id: schoolId,
      room_id: roomCode,
      members: members || [],
      assigned_member_ids: (assignments || []).map(row => row.member_id)
    });
  }

  if (action === "assign") {
    const ids = Array.isArray(body.member_ids)
      ? [...new Set(body.member_ids.map(value => String(value).trim()))] : [];
    if (!ids.length || ids.length > 100 || ids.some(id => !UUID.test(id))) {
      return json({ error: "Select between 1 and 100 valid learner accounts." }, 400);
    }
    const { data: learners, error: learnerError } = await admin.from("profiles")
      .select("id").eq("school_id", schoolId).in("role", ["STUDENT", "STUDENT_FREE"])
      .eq("status", "ACTIVE").in("id", ids);
    if (learnerError) return json({ error: "Could not verify the selected learner accounts." }, 500);
    if ((learners || []).length !== ids.length) {
      return json({ error: "One or more selected accounts are inactive, are not learners, or belong to another school." }, 403);
    }
    const rows = ids.map(member_id => ({
      school_id: schoolId, room_code: roomCode, member_id, assigned_by: actor.id
    }));
    const { error } = await admin.from("classroom_room_assignments")
      .upsert(rows, { onConflict: "school_id,room_code,member_id" });
    if (error) {
      console.error("Classroom learner assignment failed:", error);
      return json({ error: "Could not assign the selected learners. Check that the classroom room assignments migration has been applied." }, 500);
    }
    return json({ success: true, assigned_count: ids.length, message: ids.length + " learner(s) assigned to room " + roomCode + "." });
  }

  if (action === "remove") {
    const memberId = String(body.member_id || "").trim();
    if (!UUID.test(memberId)) return json({ error: "Select a valid learner to remove." }, 400);
    const { error } = await admin.from("classroom_room_assignments").delete()
      .eq("school_id", schoolId).eq("room_code", roomCode).eq("member_id", memberId);
    if (error) {
      console.error("Classroom learner removal failed:", error);
      return json({ error: "Could not remove this learner from the room." }, 500);
    }
    return json({ success: true, message: "Learner removed from this room." });
  }

  return json({ error: "Unsupported classroom roster action." }, 400);
});
