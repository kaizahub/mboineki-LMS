import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { RoomServiceClient } from "npm:livekit-server-sdk@2.19.3";
import { TrackSource } from "npm:@livekit/protocol@1.53.0";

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
const cleanRoomCode = (value: unknown) => {
  const room = String(value || "global-classroom").trim().toLowerCase();
  return /^[a-z0-9-]{3,48}$/.test(room) ? room : null;
};
const getRole = (participant: { metadata?: string }) => {
  try { return String(JSON.parse(participant.metadata || "{}").role || "PARTICIPANT").toUpperCase(); }
  catch { return "PARTICIPANT"; }
};

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const livekitUrl = Deno.env.get("LIVEKIT_URL");
  const livekitApiKey = Deno.env.get("LIVEKIT_API_KEY");
  const livekitApiSecret = Deno.env.get("LIVEKIT_API_SECRET");
  if (!supabaseUrl || !anonKey || !serviceRoleKey) return json({ error: "Supabase server configuration is incomplete." }, 500);
  if (!livekitUrl || !livekitApiKey || !livekitApiSecret) return json({ error: "LiveKit server credentials are not configured." }, 503);

  const authorization = req.headers.get("Authorization") || "";
  const bearer = authorization.replace(/^Bearer\s+/i, "").trim();
  if (!bearer) return json({ error: "Sign in before managing classroom microphones." }, 401);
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
    .select("id,name,role,status,platform_role,school_id").eq("id", authData.user.id).maybeSingle();
  if (actorError || !actor || String(actor.status || "ACTIVE").toUpperCase() !== "ACTIVE") {
    return json({ error: "Your LMS profile is missing, pending or disabled." }, 403);
  }
  const isMaster = actor.platform_role === "MASTER_SUPER_ADMIN";
  const isSchoolAdmin = actor.platform_role === "SCHOOL_ADMIN" && actor.role === "ADMIN";
  const canModerate = isMaster || isSchoolAdmin || actor.role === "TUTOR";
  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return json({ error: "Request body must be valid JSON." }, 400); }
  const action = String(body.action || "");
  if (!["mute", "unmute", "mute_all", "unmute_all"].includes(action)) return json({ error: "Unsupported microphone action." }, 400);
  if (!canModerate) return json({ error: "Only tutors, authorised school administrators and the Master Super Admin can moderate learner microphones." }, 403);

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

  const roomName = "mboineki-" + schoolId + "-" + roomCode;
  const host = livekitUrl.replace(/^wss:/i, "https:").replace(/^ws:/i, "http:");
  const roomService = new RoomServiceClient(host, livekitApiKey, livekitApiSecret);
  try {
    const participants = await roomService.listParticipants(roomName);
    const actorIdentityPrefix = "u-" + actor.id.replace(/-/g, "").slice(0, 12) + "-";
    if (!participants.some(participant => participant.identity.startsWith(actorIdentityPrefix))) {
      return json({ error: "Join this classroom as a tutor or administrator before moderating its learners." }, 403);
    }
    const targets = action.endsWith("_all")
      ? participants.filter(participant => getRole(participant) === "STUDENT")
      : participants.filter(participant => participant.identity === String(body.identity || ""));
    if (!targets.length) return json({ error: action.endsWith("_all") ? "No learners are currently connected." : "The selected learner is no longer in this classroom." }, 404);
    if (targets.some(participant => getRole(participant) !== "STUDENT")) {
      return json({ error: "Tutors and administrators cannot be moderated through learner controls." }, 403);
    }
    const muted = action === "mute" || action === "mute_all";
    let changed = 0;
    let skipped = 0;
    const failures: string[] = [];
    for (const participant of targets) {
      const microphone = (participant.tracks || []).find(track => track.source === TrackSource.MICROPHONE);
      if (!microphone?.sid) { skipped++; continue; }
      try {
        await roomService.mutePublishedTrack(roomName, participant.identity, microphone.sid, muted);
        changed++;
      } catch (error) {
        failures.push(String((error as Error)?.message || error));
      }
    }
    if (failures.length) {
      const remoteUnmuteHint = !muted
        ? " If unmuting is blocked, enable 'Admins can remotely unmute tracks' in your LiveKit Cloud project settings."
        : "";
      return json({ error: failures[0] + remoteUnmuteHint, changed, skipped }, 409);
    }
    return json({
      ok: true, changed, skipped,
      message: (muted ? "Muted " : "Enabled microphone for ") + changed + (changed === 1 ? " learner." : " learners.") +
        (skipped ? " " + skipped + " learner(s) had no published microphone." : "")
    });
  } catch (error) {
    console.error("LiveKit moderation failed:", error);
    return json({ error: "The classroom microphone control could not be completed. Check LiveKit credentials and room status." }, 502);
  }
});
