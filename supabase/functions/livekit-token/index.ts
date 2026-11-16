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

Deno.serve(async (req: Request) => {
  // Supabase's gateway must allow verify_jwt=false for this function so OPTIONS
  // reaches this handler without requiring an Authorization token.
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const livekitUrl = Deno.env.get("LIVEKIT_URL");
  const livekitApiKey = Deno.env.get("LIVEKIT_API_KEY");
  const livekitApiSecret = Deno.env.get("LIVEKIT_API_SECRET");
  if (!supabaseUrl || !anonKey || !serviceRoleKey) return json({ error: "Supabase server configuration is incomplete." }, 500);
  if (!livekitUrl || !livekitApiKey || !livekitApiSecret) {
    return json({ error: "LiveKit is not configured. The platform administrator must add LIVEKIT_URL, LIVEKIT_API_KEY and LIVEKIT_API_SECRET as Supabase Edge Function secrets." }, 503);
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
