import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { AccessToken } from "npm:livekit-server-sdk@2.19.3";
import { TrackSource } from "npm:@livekit/protocol@1.53.0";

const corsHeaders = {
  // This endpoint uses bearer-token authentication, not cookies, so wildcard origin is safe here.
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": [
    "authorization",
    "x-client-info",
    "apikey",
    "content-type",
    "x-supabase-api-version",
    "x-supabase-client-platform",
    "x-supabase-client-version",
    "x-supabase-client-runtime",
    "x-supabase-client-runtime-version"
  ].join(", "),
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Max-Age": "86400",
  "Vary": "Origin"
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { ...corsHeaders, "Content-Type": "application/json" }
});
const cleanRoomCode = (value: unknown) => {
  const room = String(value || "global-classroom").trim().toLowerCase();
  return /^[a-z0-9-]{3,48}$/.test(room) ? room : null;
};

// Supabase now provisions both legacy single-key variables and the newer
// named-key JSON variables. Prefer legacy values when present, then use the
// "default" key from the newer variables.
const readDefaultKey = (name: string): string => {
  const raw = Deno.env.get(name);
  if (!raw) return "";
  try {
    const parsed = JSON.parse(raw);
    return typeof parsed?.default === "string" ? parsed.default.trim() : "";
  } catch {
    return "";
  }
};
const readEnv = (name: string): string => (Deno.env.get(name) || "").trim();

Deno.serve(async (req: Request) => {
  // Supabase's gateway must allow verify_jwt=false for this function so OPTIONS
  // reaches this handler without requiring an Authorization token.
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);

  const supabaseUrl = readEnv("SUPABASE_URL");
  const anonKey = readEnv("SUPABASE_ANON_KEY") || readDefaultKey("SUPABASE_PUBLISHABLE_KEYS");
  const serviceRoleKey = readEnv("SUPABASE_SERVICE_ROLE_KEY") || readDefaultKey("SUPABASE_SECRET_KEYS");
  const livekitUrl = readEnv("LIVEKIT_URL");
  const livekitApiKey = readEnv("LIVEKIT_API_KEY");
  const livekitApiSecret = readEnv("LIVEKIT_API_SECRET");

  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    const missing = [
      !supabaseUrl && "SUPABASE_URL",
      !anonKey && "SUPABASE_ANON_KEY or SUPABASE_PUBLISHABLE_KEYS.default",
      !serviceRoleKey && "SUPABASE_SERVICE_ROLE_KEY or SUPABASE_SECRET_KEYS.default"
    ].filter(Boolean);
    console.error("LiveKit token function Supabase configuration incomplete", {
      missing,
      deploymentId: Deno.env.get("DENO_DEPLOYMENT_ID") || "unknown"
    });
    return json({ error: "Supabase server configuration is incomplete.", code: "SUPABASE_CONFIGURATION_MISSING", missing }, 500);
  }

  const missingLiveKit = [
    !livekitUrl && "LIVEKIT_URL",
    !livekitApiKey && "LIVEKIT_API_KEY",
    !livekitApiSecret && "LIVEKIT_API_SECRET"
  ].filter(Boolean);
  if (missingLiveKit.length) {
    console.error("LiveKit token function cannot read required LiveKit secrets", {
      missing: missingLiveKit,
      deploymentId: Deno.env.get("DENO_DEPLOYMENT_ID") || "unknown"
    });
    return json({
      error: "The deployed LiveKit function cannot read all required LiveKit secrets.",
      code: "LIVEKIT_CONFIGURATION_MISSING",
      missing: missingLiveKit
    }, 503);
  }
  if (!/^wss:\/\//i.test(livekitUrl)) {
    console.error("LiveKit URL must use the secure WebSocket scheme (wss://).", {
      deploymentId: Deno.env.get("DENO_DEPLOYMENT_ID") || "unknown"
    });
    return json({
      error: "LIVEKIT_URL must be the secure WebSocket URL beginning with wss://.",
      code: "LIVEKIT_CONFIGURATION_INVALID",
      invalid: ["LIVEKIT_URL"]
    }, 500);
  }

  const authorization = req.headers.get("Authorization") || "";
  const bearer = authorization.replace(/^Bearer\s+/i, "").trim();
  if (!bearer) return json({ error: "Sign in before joining a live classroom." }, 401);

  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: "Bearer " + bearer } },
    auth: { persistSession: false, autoRefreshToken: false }
  });
  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
  const { data: authData, error: authError } = await userClient.auth.getUser(bearer);
  if (authError || !authData.user) return json({ error: "Your sign-in session is invalid or expired. Please sign in again." }, 401);

  const { data: actor, error: actorError } = await admin.from("profiles")
    .select("id,name,role,status,platform_role,school_id,permissions")
    .eq("id", authData.user.id).maybeSingle();
  if (actorError || !actor || String(actor.status || "ACTIVE").toUpperCase() !== "ACTIVE") {
    return json({ error: "Your LMS profile is missing, pending or disabled." }, 403);
  }

  const isMaster = actor.platform_role === "MASTER_SUPER_ADMIN";
  const isSchoolAdmin = actor.platform_role === "SCHOOL_ADMIN" && actor.role === "ADMIN";
  const isAdmin = isMaster || isSchoolAdmin;
  const permissions = actor.permissions && typeof actor.permissions === "object"
    ? actor.permissions as Record<string, unknown> : {};

  let body: Record<string, unknown>;
  try { body = await req.json(); }
  catch { return json({ error: "Request body must be valid JSON." }, 400); }
  const roomCode = cleanRoomCode(body.room_id);
  if (!roomCode) return json({ error: "The classroom room code is invalid." }, 400);

  const requestedSchoolId = String(body.school_id || "").trim();
  const schoolId = isMaster ? (requestedSchoolId || String(actor.school_id || "platform")) : String(actor.school_id || "");
  if (!schoolId) return json({ error: "Your account is not assigned to an active school." }, 403);
  if (schoolId !== "platform") {
    const { data: school, error: schoolError } = await admin.from("schools")
      .select("id,status").eq("id", schoolId).maybeSingle();
    if (schoolError || !school || school.status !== "ACTIVE") return json({ error: "This school is unavailable or inactive." }, 403);
  }

  // A room without an explicit roster remains open, preserving existing room links.
  // Once a teacher assigns learners, enforce that roster before issuing a token.
  const isLearner = ["STUDENT", "STUDENT_FREE"].includes(String(actor.role || "").toUpperCase());
  if (isLearner) {
    const { count: assignedCount, error: rosterCountError } = await admin
      .from("classroom_room_assignments").select("id", { count: "exact", head: true })
      .eq("school_id", schoolId).eq("room_code", roomCode);
    if (rosterCountError && ["42P01", "PGRST205"].includes(String(rosterCountError.code || ""))) {
      // Keep pre-migration rooms working during rollout. The room assignment
      // Edge Function will clearly report that the migration is still required.
      console.warn("Classroom room roster table is not installed yet; preserving open-room access.", {
        code: rosterCountError.code
      });
    } else if (rosterCountError) {
      console.error("Classroom room roster verification failed:", rosterCountError);
      return json({ error: "Could not verify this classroom's learner access. Contact your teacher or school administrator." }, 500);
    }
    if (!rosterCountError && (assignedCount || 0) > 0) {
      const { data: assignment, error: assignmentError } = await admin
        .from("classroom_room_assignments").select("id")
        .eq("school_id", schoolId).eq("room_code", roomCode).eq("member_id", actor.id).maybeSingle();
      if (assignmentError) {
        console.error("Classroom learner assignment lookup failed:", assignmentError);
        return json({ error: "Could not verify your assignment to this classroom." }, 500);
      }
      if (!assignment) return json({
        error: "You have not been assigned to this classroom. Ask your teacher to add you to the room roster.",
        code: "CLASSROOM_ASSIGNMENT_REQUIRED"
      }, 403);
    }
  }

  const sessionId = String(body.session_id || crypto.randomUUID());
  if (!/^[a-zA-Z0-9-]{8,64}$/.test(sessionId)) return json({ error: "Invalid classroom session identifier." }, 400);
  // Opaque identifiers only: never put names or email addresses in room or participant IDs.
  const roomName = "mboineki-" + schoolId + "-" + roomCode;
  const identity = "u-" + actor.id.replace(/-/g, "").slice(0, 12) + "-" + sessionId.replace(/-/g, "").slice(0, 12);
  // Match the LMS defaults when a profile has no explicit override: learners and tutors may use a microphone; tutors may share screens.
  const canUseMicrophone = isAdmin || permissions.microphone === true || (permissions.microphone === undefined && (actor.role === "STUDENT" || actor.role === "TUTOR"));
  const canShareScreen = isAdmin || permissions.screen === true || (permissions.screen === undefined && actor.role === "TUTOR");
  const sources: TrackSource[] = [];
  if (canUseMicrophone) sources.push(TrackSource.MICROPHONE);
  if (canShareScreen) sources.push(TrackSource.SCREEN_SHARE);

  try {
    const accessToken = new AccessToken(livekitApiKey, livekitApiSecret, {
      identity,
      name: String(actor.name || "LMS participant").slice(0, 80),
      ttl: "10m"
    });
    accessToken.metadata = JSON.stringify({ role: String(actor.role || "STUDENT"), platformRole: String(actor.platform_role || "MEMBER") });
    accessToken.addGrant({
      roomJoin: true,
      room: roomName,
      canSubscribe: true,
      canPublish: sources.length > 0,
      canPublishSources: sources,
      canPublishData: false,
      roomAdmin: isAdmin
    });
    return json({
      token: await accessToken.toJwt(),
      url: livekitUrl,
      room: roomName,
      permissions: {
        microphone: canUseMicrophone,
        screen: canShareScreen
      }
    });
  } catch (error) {
    console.error("LiveKit token generation failed:", error);
    return json({ error: "Could not create a secure classroom access token." }, 500);
  }
});
