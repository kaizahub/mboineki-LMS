import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-api-version, x-supabase-client-platform, x-supabase-client-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Max-Age": "86400",
  "Vary": "Origin"
};

const TABLES: Record<string, { label: string; description: string }> = {
  education_levels: { label: "Education / programme levels", description: "Global education levels and programme levels." },
  classes: { label: "Classes / departments", description: "Classes, programme groups and departments." },
  subjects: { label: "Subjects / courses", description: "Subjects and course catalogue records." },
  subject_topics: { label: "Subject topics", description: "Topics nested under subjects." },
  subject_subtopics: { label: "Subject subtopics", description: "Subtopics nested under topics." },
  lessons: { label: "Lessons and learning content", description: "Lessons, lesson descriptions, media links and access settings." },
  content_resources: { label: "Learning resources", description: "Uploaded and linked school learning resources." },
  academic_terms: { label: "Global academic terms", description: "Platform-wide academic terms and calendars." },
  academic_term_weeks: { label: "Global academic weeks", description: "Weekly divisions belonging to global academic terms." },
  global_assessments: { label: "Global assessments", description: "Platform-wide assessment definitions." },
  global_assessment_targets: { label: "Assessment targets", description: "Schools and cohorts targeted by global assessments." },
  global_assessment_marking_guides: { label: "Global marking guides", description: "Marking guides and rubrics for global assessments." },
  assessment_questions: { label: "Assessment questions", description: "Question-bank items used by assessments." },
  academic_grade_scales: { label: "Grading scales", description: "Academic grading bands and scales." },
  academic_documents: { label: "Academic documents", description: "Academic document templates and records." },
  academic_signatories: { label: "Academic signatories", description: "Authorised academic document signatories." },
  academic_signatures: { label: "Academic signatures", description: "Stored signature records and settings." },
  academic_document_settings: { label: "Academic document settings", description: "Academic document configuration." },
  school_academic_terms: { label: "School academic terms", description: "School-specific adopted terms." },
  school_week_items: { label: "School weekly learning content", description: "Nested weekly learning content for schools." },
  school_week_overrides: { label: "School week overrides", description: "School-specific weekly calendar overrides." },
  school_assessments: { label: "School assessments", description: "School assessment definitions." },
  school_assessment_rubrics: { label: "School assessment rubrics", description: "School-specific assessment rubrics." },
  academic_learner_subjects: { label: "Learner subject registrations", description: "Learner subject/course registrations." },
  global_learning_spaces: { label: "Global learning spaces", description: "Global laboratories, digital libraries and platform departments." },
  learning_space_links: { label: "Learning space links", description: "Links attached to global learning spaces and courses." },
  learning_space_links: { label: "Learning space links", description: "Links and navigation attached to global learning spaces." },
  school_learning_spaces: { label: "School learning spaces", description: "School-specific access to global laboratories, libraries and departments." },
  learning_activities: { label: "Learning activities", description: "Learning Experience activities and tasks." },
  learning_activity_assessment_keys: { label: "Activity assessment keys", description: "Answer keys and assessment configuration for learning activities." },
  learning_activity_completions: { label: "Activity completion records", description: "Learner activity completion records." },
  learning_activity_files: { label: "Activity attachments", description: "Files and attachments attached to learning activities." },
  learning_activity_submissions: { label: "Activity submissions", description: "Learner submissions for learning activities." },
  learning_calendar_events: { label: "Learning calendar events", description: "Calendar events and scheduled learning activities." },
  learning_discussion_posts: { label: "Learning discussion posts", description: "Learning Experience discussion forum posts." },
  learning_peer_feedback: { label: "Peer feedback", description: "Learner peer feedback and tutor feedback records." },
  academic_week_items: { label: "Global weekly learning content", description: "Nested learning items attached to global academic weeks." },
  academic_activity_submissions: { label: "Academic activity submissions", description: "Learner submissions for academic weekly activities." },
  academic_submissions: { label: "Academic submissions", description: "Academic work and supporting submission records." },
  academic_subject_results: { label: "Academic subject results", description: "Recorded subject-level learner results." },
  assessment_attempts: { label: "Assessment attempts", description: "Learner assessment attempts and submitted answers." },
  learner_lesson_access: { label: "Learner lesson access grants", description: "Platform access grants for paid or restricted lessons." }
};

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { ...corsHeaders, "Content-Type": "application/json" }
});

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);

  const url = Deno.env.get("SUPABASE_URL");
  const anon = Deno.env.get("SUPABASE_ANON_KEY");
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !anon || !service) return json({ error: "Supabase function environment is incomplete." }, 500);

  const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "").trim();
  if (!token) return json({ error: "Sign in before using global data control." }, 401);

  const userClient = createClient(url, anon, { global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false, autoRefreshToken: false } });
  const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: auth, error: authError } = await userClient.auth.getUser(token);
  if (authError || !auth.user) return json({ error: "Your session is invalid or has expired." }, 401);

  const { data: actor, error: actorError } = await admin.from("profiles")
    .select("id,platform_role,status").eq("id", auth.user.id).maybeSingle();
  if (actorError || !actor || String(actor.status || "ACTIVE").toUpperCase() !== "ACTIVE") {
    return json({ error: "Your LMS profile is missing or disabled." }, 403);
  }
  if (actor.platform_role !== "MASTER_SUPER_ADMIN") {
    return json({ error: "Only the Master Super Admin may use global data control." }, 403);
  }

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return json({ error: "Request body must be valid JSON." }, 400); }
  const action = String(body.action || "");
  const table = String(body.table || "");
  if (action === "catalog") {
    return json({ tables: Object.entries(TABLES).map(([key, value]) => ({ key, ...value })) });
  }
  if (!Object.prototype.hasOwnProperty.call(TABLES, table)) return json({ error: "This data area is not available for global editing." }, 400);

  const audit = async (event: string, recordId: string, details: Record<string, unknown> = {}) => {
    try {
      await admin.from("tenant_audit_logs").insert({
        school_id: null, actor_id: actor.id, action: event, target_id: recordId, details: { table, ...details }
      });
    } catch (error) { console.warn("Global data audit write failed:", error); }
  };

  if (action === "list") {
    const { data, error } = await admin.from(table).select("*").limit(200);
    if (error) return json({ error: error.message, code: error.code || null }, 400);
    return json({ rows: data || [], limit: 200 });
  }

  if (action === "get") {
    const recordId = String(body.id || "").trim();
    if (!recordId) return json({ error: "A record identifier is required." }, 400);
    const { data, error } = await admin.from(table).select("*").eq("id", recordId).maybeSingle();
    if (error) return json({ error: error.message, code: error.code || null }, 400);
    if (!data) return json({ error: "The selected record no longer exists." }, 404);
    return json({ row: data });
  }

  const id = String(body.id || "").trim();
  if (!id) return json({ error: "A record identifier is required." }, 400);

  if (action === "update") {
    const patch = body.patch;
    if (!patch || typeof patch !== "object" || Array.isArray(patch)) return json({ error: "Provide a valid JSON object of fields to update." }, 400);
    const clean = { ...(patch as Record<string, unknown>) };
    delete clean.id;
    delete clean.created_at;
    delete clean.created_by;
    delete clean.actor_id;
    delete clean.updated_by;
    if (!Object.keys(clean).length) return json({ error: "No editable fields were supplied." }, 400);

    const { data: before, error: lookupError } = await admin.from(table).select("*").eq("id", id).maybeSingle();
    if (lookupError) return json({ error: lookupError.message }, 400);
    if (!before) return json({ error: "The selected record no longer exists." }, 404);
    const unknown = Object.keys(clean).filter(key => !Object.prototype.hasOwnProperty.call(before, key));
    if (unknown.length) return json({ error: "Unknown field(s): " + unknown.join(", ") }, 400);

    const updatePayload = { ...clean };
    if (Object.prototype.hasOwnProperty.call(before, "updated_at")) updatePayload.updated_at = new Date().toISOString();
    const { data, error } = await admin.from(table).update(updatePayload)
      .eq("id", id).select("*").maybeSingle();
    if (error) return json({ error: error.message, code: error.code || null, details: error.details || null }, 400);
    if (!data) return json({ error: "No record was updated." }, 404);
    await audit("master.global_data.updated", id, { changed_fields: Object.keys(clean) });
    return json({ success: true, row: data });
  }

  if (action === "delete") {
    const { data: before, error: lookupError } = await admin.from(table).select("*").eq("id", id).maybeSingle();
    if (lookupError) return json({ error: lookupError.message }, 400);
    if (!before) return json({ error: "The selected record no longer exists." }, 404);
    const { data, error } = await admin.from(table).delete().eq("id", id).select("id").maybeSingle();
    if (error) return json({
      error: error.message,
      code: error.code || null,
      details: error.details || null,
      hint: error.hint || null,
      message: "Deletion was blocked. Related records may need to be moved or deleted first; no successful deletion is reported."
    }, 400);
    if (!data) return json({ error: "The database did not confirm deletion." }, 404);
    await audit("master.global_data.permanently_deleted", id, { record_label: String(before.title || before.name || before.label || before.code || id) });
    return json({ success: true, deleted_id: id, permanently_deleted: true });
  }

  return json({ error: "Unsupported global data action." }, 400);
});
