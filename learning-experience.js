/* Mboineki LMS — unified learning activities, collaboration and calendar.
   Additive module: uses existing Supabase session/profile and school context. */
(() => {
  "use strict";
  const app=()=>window.MboinekiLMS;
  const state=()=>app()?.state||{};
  const sb=()=>app()?.sb;
  const $=id=>document.getElementById(id);
  const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const profile=()=>state().profile||{};
  const master=()=>profile().platform_role==="MASTER_SUPER_ADMIN";
  const schoolId=()=>master()?(state().activeSchoolId||""):(profile().school_id||"");
  const role=()=>String(profile().role||"").toUpperCase();
  const learner=()=>["STUDENT","STUDENT_FREE"].includes(role())&&!master();
  const staff=()=>master()||profile().platform_role==="SCHOOL_ADMIN"||role()==="TUTOR";
  const canUse=()=>!!(sb()&&profile().id&&schoolId());
  const toast=(m,t)=>window.toast?window.toast(m,t||"success"):window.alert(m);
  const TYPES=[["PAGE","Learning page"],["FILE","File/resource"],["URL","External link"],["VIDEO","Video"],["AUDIO","Audio/podcast"],["ASSIGNMENT","Assignment"],["QUIZ","Quiz"],["FORUM","Discussion forum"],["CHOICE","Choice/poll"],["GLOSSARY","Glossary"],["DATABASE","Database activity"],["WIKI","Collaborative wiki"],["WORKSHOP","Peer assessment"],["SCORM","SCORM package"],["EXTERNAL_TOOL","External learning tool"]];
  let activeTab="activities",activities=[],events=[],posts=[],learnerSubmissions=[],learnerCompletions=[],learningFiles=[],peerTargets=[],peerFeedback=[];
  function styles(){
    if($("learningExperienceStyles"))return;
    const s=document.createElement("style");s.id="learningExperienceStyles";
    s.textContent=".lx-wrap{display:grid;gap:14px}.lx-hero{padding:20px;border-radius:15px;background:linear-gradient(125deg,#172d4c,#164b57);border:1px solid #37617f}.lx-hero h2{margin:0 0 6px}.lx-hero p{margin:0;color:#d0dfef}.lx-tabs{display:flex;gap:7px;flex-wrap:wrap}.lx-tabs button{border:1px solid var(--line);border-radius:8px;padding:8px 12px;background:var(--surface2);color:var(--text)}.lx-tabs button.active{background:var(--primary)}.lx-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(250px,1fr));gap:12px}.lx-card{padding:15px;border:1px solid var(--line);border-radius:12px;background:var(--surface);min-width:0}.lx-card h3{margin:0 0 7px;font-size:16px}.lx-meta{display:flex;gap:7px;flex-wrap:wrap;color:var(--muted);font-size:11px;margin:8px 0}.lx-pill{padding:3px 7px;border-radius:20px;background:#3b82f622;color:#a8cbff}.lx-form{display:grid;gap:8px}.lx-form label{display:block;margin:4px 0;color:var(--muted);font-size:12px}.lx-form input,.lx-form select,.lx-form textarea{width:100%}.lx-form textarea{min-height:100px}.lx-post{padding:12px;border:1px solid var(--line);border-radius:10px;background:var(--surface3);margin:8px 0}.lx-post small{color:var(--muted)}.lx-row{display:flex;gap:8px;flex-wrap:wrap;align-items:center}.lx-row>*{max-width:100%}.lx-empty{padding:20px;text-align:center;color:var(--muted);border:1px dashed var(--line);border-radius:10px}.lx-muted{color:var(--muted);font-size:12px;line-height:1.5}@media(max-width:600px){.lx-tabs{overflow:auto;flex-wrap:nowrap}.lx-tabs button{white-space:nowrap}}";
    document.head.appendChild(s);
  }
  async function query(table,select,configure){
    let q=sb().from(table).select(select);
    if(configure)q=configure(q);
    const {data,error}=await q;if(error)throw error;return data||[];
  }
  async function load(){
    const sid=schoolId();if(!sid)throw new Error("Select an active school workspace first.");
    const learnerQueries=learner()?[
      query("learning_activity_submissions","id,activity_id,school_id,learner_id,response_text,response_data,status,grade,feedback,submitted_at,auto_graded,rubric_scores",q=>q.eq("school_id",sid).eq("learner_id",profile().id).order("submitted_at",{ascending:false}).limit(300)),
      query("learning_activity_completions","activity_id,school_id,learner_id,completed_at",q=>q.eq("school_id",sid).eq("learner_id",profile().id).limit(300))
    ]:[Promise.resolve([]),Promise.resolve([])];
    [activities,events,posts,learnerSubmissions,learnerCompletions,learningFiles]=await Promise.all([
      query("learning_activities","*",q=>q.eq("school_id",sid).order("created_at",{ascending:false}).limit(200)),
      query("learning_calendar_events","*",q=>q.eq("school_id",sid).gte("starts_at",new Date(Date.now()-30*86400000).toISOString()).order("starts_at").limit(100)),
      query("learning_discussion_posts","id,school_id,activity_id,parent_id,author_id,body,created_at",q=>q.eq("school_id",sid).order("created_at",{ascending:false}).limit(100)),
      ...learnerQueries,
      query("learning_activity_files","id,activity_id,submission_id,school_id,uploader_id,object_path,file_name,mime_type,size_bytes,created_at",q=>q.eq("school_id",sid).order("created_at",{ascending:false}).limit(500))
    ]);
    peerFeedback=learner()?await query("learning_peer_feedback","id,activity_id,submission_id,assignment_id,reviewer_id,feedback_type,body,created_at",q=>q.eq("school_id",sid).order("created_at")):[];
    peerTargets=[];
    if(learner()){for(const a of activities.filter(x=>x.status==="PUBLISHED"&&x.settings?.peer_review_enabled===true&&learnerSubmissions.some(s=>s.activity_id===x.id))){const result=await sb().rpc("get_learning_peer_review_targets",{p_activity_id:a.id});if(result.error)throw result.error;peerTargets.push(...(result.data||[]));}}
  }
  function tabs(){const choices=[["activities","📚 Activities"],["discussions","💬 Forums"],...(learner()?[["peer-review","🤝 Peer feedback"]]:[]),["calendar","📅 Calendar"]];return '<nav class="lx-tabs" aria-label="Learning workspace tabs">'+choices.map(([id,label])=>'<button type="button" class="'+(activeTab===id?"active":"")+'" onclick="window.learningExperienceTab(\''+id+'\')">'+label+'</button>').join("")+'</nav>';}
  function activityForm(){
    if(!staff())return "";
    return `<section class="lx-card"><h3>Create a learning activity</h3><p class="lx-muted">Write or paste content, attach resources, optionally add objective questions for automatic marking and a scoring rubric for educator assessment.</p><form class="lx-form" id="lxActivityForm"><label>Activity title<input name="title" maxlength="240" required placeholder="e.g. Introduction to waves"></label><label>Activity type<select name="activity_type">${TYPES.map(([v,l])=>'<option value="'+v+'">'+l+'</option>').join("")}</select></label><label>Instructions / learning content<textarea name="description" maxlength="100000" rows="8" placeholder="Write or paste lesson notes, instructions, questions or other learning content here"></textarea></label><label>Attach learning files (optional)<input name="activity_files" type="file" multiple></label><p class="lx-muted">You may attach documents, presentations, spreadsheets, PDFs, images, audio, video, archives and other file formats. File size limits depend on the school's storage configuration.</p><label>Objective questions for automatic marking (optional)<textarea name="questions_json" rows="8" spellcheck="false" placeholder='[{"id":"q1","type":"MULTIPLE_CHOICE","prompt":"Which is the SI unit of force?","options":["Joule","Newton","Watt"],"correct_answer":"Newton","points":2},{"id":"q2","type":"TRUE_FALSE","prompt":"Mass is measured in kilograms.","correct_answer":"true","points":1},{"id":"q3","type":"SHORT_ANSWER","prompt":"Write the chemical symbol for water.","correct_answer":"H2O","points":1}]'></textarea></label><p class="lx-muted">Supported automatic marking: multiple choice, true/false and exact-match short answers. Keep answer keys private; learners only receive question text and options.</p><label>Scoring rubric (optional; one criterion per line: criterion | maximum points | guidance)<textarea name="rubric_text" rows="5" placeholder="Scientific accuracy | 5 | Correct facts and principles&#10;Explanation | 3 | Clear reasoning&#10;Presentation | 2 | Logical organisation"></textarea></label><section class="lx-post"><strong>Optional Google Forms integration</strong><p class="lx-muted">Paste a Google Forms responder link. Learners can complete the form inside this activity where embedding is supported, or open it in a new tab. Responses remain in Google Forms and are not automatically imported or graded by the LMS.</p><label>Google Form URL (optional)<input name="google_form_url" type="url" placeholder="https://docs.google.com/forms/d/e/.../viewform or https://forms.gle/..."></label></section><label>Resource URL (optional)<input name="resource_url" type="url" placeholder="https://..."></label><div class="lx-row"><label style="flex:1">Due date (optional)<input name="due_at" type="datetime-local"></label><label style="flex:1">Maximum grade<input name="max_grade" type="number" min="0" max="100000" step="0.01" value="0"></label></div>${(master()||profile().platform_role==="SCHOOL_ADMIN")?'<label><input type="checkbox" name="peer_review_enabled" style="width:auto"> Enable open peer feedback (learners submit first, then freely choose classmates)</label><section class="lx-post"><strong>Peer feedback controls</strong><label>Academic term<input name="peer_review_term" maxlength="120" placeholder="e.g. Term 1, 2027"></label><div class="lx-row"><label style="flex:1">Feedback opens<input name="peer_review_opens_at" type="datetime-local"></label><label style="flex:1">Feedback closes<input name="peer_review_closes_at" type="datetime-local"></label></div><div class="lx-row"><label style="flex:1">Grace period (minutes)<input name="peer_review_grace_minutes" type="number" min="0" max="10080" value="0"></label><label style="flex:1">Minimum peer reviewers per submission<input name="peer_review_min_reviews" type="number" min="0" max="100" value="2"></label><label style="flex:1">Minimum tutor comments<input name="peer_review_min_tutor_comments" type="number" min="0" max="100" value="2"></label></div><p class="lx-muted">School administrators configure their school&#39;s activities. The Master Super Admin controls platform-wide defaults and school-level overrides.</p></section>':''}<label><input type="checkbox" name="publish" style="width:auto"> Publish immediately</label><button class="btn primary" type="submit">Save learning activity</button></form></section>`;
  }
  function renderActivities(){
    const rows=activities.filter(a=>staff()||a.status==="PUBLISHED");
    return activityForm()+'<section><div class="lx-row" style="justify-content:space-between"><h3>Learning activities</h3><span class="lx-muted">'+rows.length+' item(s)</span></div><div class="lx-grid">'+(rows.map(a=>{
      const type=TYPES.find(t=>t[0]===a.activity_type)?.[1]||a.activity_type;
      const due=a.due_at?new Date(a.due_at).toLocaleString():"No deadline";
      const submission=learnerSubmissions.find(x=>x.activity_id===a.id);
      const completed=learnerCompletions.some(x=>x.activity_id===a.id);
      const questions=Array.isArray(a.settings?.questions)?a.settings.questions:[];
      const googleFormUrl=validGoogleFormUrl(a.settings?.google_form_url||"");
      const googleFormEmbedUrl=googleFormUrl?googleFormEmbed(googleFormUrl):"";
      const attachments=learningFiles.filter(f=>f.activity_id===a.id&&!f.submission_id);
      const questionForm=questions.length?'<div class="lx-post"><strong>Assessment questions</strong>'+questions.map((q,i)=>{
        const id=esc(q.id||("q"+i));const prompt=esc(q.prompt||"");const points=esc(q.points||0);
        if(q.type==="MULTIPLE_CHOICE")return '<label>'+prompt+' ('+points+' points)'+(q.options||[]).map((o,j)=>'<span style="display:block"><input style="width:auto" type="radio" name="answer_'+id+'" value="'+esc(o)+'" '+(j===0?'':'')+' required> '+esc(o)+'</span>').join("")+'</label>';
        if(q.type==="TRUE_FALSE")return '<label>'+prompt+' ('+points+' points)<select name="answer_'+id+'" required><option value="">Choose…</option><option value="true">True</option><option value="false">False</option></select></label>';
        if(q.type==="SHORT_ANSWER")return '<label>'+prompt+' ('+points+' points)<input name="answer_'+id+'" required></label>';
        return "";
      }).join("")+'</div>':'';
      const editable=submission&&["DRAFT","RETURNED"].includes(submission.status);
      const canWithdraw=submission&&submission.status==="SUBMITTED"&&(!a.due_at||Date.now()<new Date(a.due_at).getTime());
      const learnerPanel=learner()?(submission&&!editable
        ?'<section class="lx-post"><strong>'+esc(submission.status==="GRADED"?"Graded":submission.status==="RETURNED"?"Returned for revision":"Submission recorded")+'</strong><p class="lx-muted">'+esc(new Date(submission.submitted_at).toLocaleString())+' · '+esc(submission.status)+'</p>'+(submission.grade!==null?'<p><strong>Grade: '+esc(submission.grade)+' / '+esc(a.max_grade)+'</strong></p>':'<p class="lx-muted">Your work is awaiting teacher review.</p>')+(submission.auto_graded?'<p class="lx-muted">Objective questions were automatically marked. Written or rubric-based work may still require educator review.</p>':'')+(submission.feedback?'<p>'+esc(submission.feedback)+'</p>':'')+(canWithdraw?'<button class="btn" type="button" onclick="window.learningExperienceWithdraw(\''+submission.id+'\')">Withdraw to edit</button>':'')+'</section>'
        :'<form class="lx-form lx-post" id="lxSubmissionForm"><input type="hidden" name="activity_id" value="'+esc(a.id)+'"><input type="hidden" name="submission_id" value="'+esc(submission?.id||"")+'">'+(editable?'<p class="lx-pill">Draft saved · Edit and submit when ready</p>':'')+(googleFormUrl?'<section class="lx-post"><strong>Google Forms assessment</strong>'+(googleFormEmbedUrl?'<iframe title="Google Forms assessment" src="'+esc(googleFormEmbedUrl)+'" width="100%" height="650" frameborder="0" marginheight="0" marginwidth="0" loading="lazy" referrerpolicy="strict-origin-when-cross-origin">Loading…</iframe>':'<p class="lx-muted">This Google Forms link may not support embedding.</p>')+'<p><a href="'+esc(googleFormUrl)+'" target="_blank" rel="noopener noreferrer">Open Google Form ↗</a></p><label><input type="checkbox" name="google_form_completed" value="yes" style="width:auto" '+(submission?.response_data?._google_form_completed?"checked":"")+'> I have completed the Google Form</label><p class="lx-muted">The LMS records your confirmation only. Google Forms stores the actual responses.</p></section>':'')+questionForm+'<label>Your written response<textarea name="response_text" maxlength="100000" rows="7" placeholder="Write or paste your work here…">'+esc(submission?.response_text||"")+'</textarea></label><label>Attach work (optional)<input name="submission_files" type="file" multiple></label>'+(editable&&learningFiles.some(f=>f.submission_id===submission.id)?'<section class="lx-post"><strong>Attached draft files</strong>'+learningFiles.filter(f=>f.submission_id===submission.id).map(file=>'<p>'+esc(file.file_name)+' <button class="btn" type="button" onclick="window.learningExperienceRemoveFile(\''+file.id+'\')">Remove</button></p>').join("")+'</section>':'')+'<div class="lx-row"><button class="btn" type="submit" name="submission_action" value="draft">Save draft</button><button class="btn primary" type="submit" name="submission_action" value="submit">Submit assignment</button>'+(editable?'<button class="btn" type="button" onclick="window.learningExperienceDiscard(\''+submission.id+'\')">Discard draft</button>':'')+'</div><p class="lx-muted">Drafts can be edited or discarded. Submitted work may be withdrawn for editing before the deadline.</p></form>')
        :'';

      const learnerCompleteButton=learner()?'<button class="btn" type="button" '+(completed?'disabled':'')+' onclick="window.learningExperienceComplete(\''+a.id+'\')">'+(completed?'✓ Completed':'Mark complete')+'</button>':'';
      return '<article class="lx-card"><div class="lx-row" style="justify-content:space-between"><span class="lx-pill">'+esc(type)+'</span><span class="lx-pill">'+esc(a.status)+'</span></div><h3>'+esc(a.title)+'</h3><p class="lx-muted">'+esc(a.description||"No additional instructions.")+'</p><div class="lx-meta"><span>Due: '+esc(due)+'</span><span>Maximum grade: '+esc(a.max_grade)+'</span><span>'+questions.length+' auto-mark question(s)</span><span>'+(Array.isArray(a.settings?.rubric)?a.settings.rubric.length:0)+' rubric criterion/criteria</span></div>'+(googleFormUrl?'<section class="lx-post"><strong>Google Form attached</strong><p><a href="'+esc(googleFormUrl)+'" target="_blank" rel="noopener noreferrer">Open Google Form ↗</a></p>'+(staff()?'<p class="lx-muted">Responses are managed in Google Forms and are not automatically synced into LMS grades.</p>':'')+'</section>':'')+(a.resource_url && /^https?:\/\//i.test(a.resource_url)?'<p><a href="'+esc(a.resource_url)+'" target="_blank" rel="noopener noreferrer">Open learning resource ↗</a></p>':'')+(attachments.length?'<section class="lx-post"><strong>Attached learning resources</strong>'+attachments.map(f=>'<p><button class="btn" type="button" onclick="window.learningExperienceDownload(\''+f.id+'\')">📎 '+esc(f.file_name)+' ('+Math.ceil(Number(f.size_bytes||0)/1024)+' KB) · Open/download</button></p>').join("")+'</section>':'')+(learner()?learnerPanel+learnerCompleteButton:staff()?'<div class="lx-row"><button class="btn" type="button" onclick="window.learningExperienceSubmissions(\''+a.id+'\')">View submissions</button><button class="btn" type="button" onclick="window.learningExperiencePublish(\''+a.id+'\',\''+(a.status==="PUBLISHED"?"DRAFT":"PUBLISHED")+'\')">'+(a.status==="PUBLISHED"?"Unpublish":"Publish")+'</button></div>':'')+'</article>';
    }).join("")||'<div class="lx-empty">No learning activities are available yet.</div>')+'</div></section>';
  }
  function renderDiscussions(){
    const roots=posts.filter(p=>!p.parent_id);
    return '<section class="lx-card"><h3>School learning discussions</h3><p class="lx-muted">Ask questions, share ideas and collaborate with members of your school.</p><form id="lxPostForm" class="lx-form"><label>Start a discussion<textarea name="body" required maxlength="12000" placeholder="Write a question or contribution..."></textarea></label><button class="btn primary" type="submit">Post discussion</button></form></section><section><h3>Recent discussions</h3>'+(roots.map(p=>'<article class="lx-post"><small>'+esc(p.author_id===profile().id?"You":"School member")+' · '+esc(new Date(p.created_at).toLocaleString())+'</small><p>'+esc(p.body)+'</p><button class="btn" type="button" onclick="window.learningExperienceReply(\''+p.id+'\')">Reply</button>'+posts.filter(x=>x.parent_id===p.id).map(reply=>'<div class="lx-post" style="margin-left:18px"><small>Reply · '+esc(new Date(reply.created_at).toLocaleString())+'</small><p>'+esc(reply.body)+'</p></div>').join("")+'</article>').join("")||'<div class="lx-empty">No discussions yet. Start the first conversation.</div>')+'</section>';
  }
  function renderPeerReviews(){
    const enabled=activities.filter(a=>a.settings?.peer_review_enabled===true&&a.status==="PUBLISHED");
    if(!enabled.length)return '<section class="lx-card"><h3>Peer feedback</h3><p class="lx-muted">No published activities currently require structured peer review.</p></section>';
    const notSubmitted=enabled.filter(a=>!learnerSubmissions.some(s=>s.activity_id===a.id));
    const cards=peerTargets.map(t=>{
      const activity=activities.find(a=>a.id===t.activity_id);
      const comments=peerFeedback.filter(f=>f.submission_id===t.submission_id);
      const attached=learningFiles.filter(file=>file.submission_id===t.submission_id);
      const existing=comments.find(f=>f.reviewer_id===profile().id&&f.feedback_type==="PEER");
      const commentList=comments.map(f=>'<article class="lx-post"><small>'+esc(f.feedback_type==="TUTOR"?"Tutor":"Classmate")+' · '+esc(new Date(f.created_at).toLocaleString())+'</small><p>'+esc(f.body)+'</p></article>').join("");
      return '<article class="lx-card"><span class="lx-pill">'+esc(activity?.title||"Learning activity")+'</span><h3>Classmate submission</h3><p>'+esc(t.response_text||"This submission contains an attachment or structured answers. Review the available work and discuss any access issue with your tutor.")+'</p><p class="lx-muted">Submitted '+esc(new Date(t.submitted_at).toLocaleString())+'</p>'+(attached.length?'<section class="lx-post"><strong>Attached work</strong>'+attached.map(file=>'<p><button class="btn" type="button" onclick="window.learningExperienceDownload(\''+file.id+'\')">📎 '+esc(file.file_name)+' · Open/download</button></p>').join("")+'</section>':'')+'<div class="lx-row"><strong>'+comments.filter(f=>f.feedback_type==="PEER").length+' peer comments</strong><strong>'+comments.filter(f=>f.feedback_type==="TUTOR").length+' tutor comments</strong></div>'+(commentList||'<p class="lx-muted">No comments yet.</p>')+(existing?'<section class="lx-post"><strong>Your feedback has been submitted</strong><p>'+esc(existing.body)+'</p></section>':'<form class="lx-form lx-post" data-peer-feedback="true"><input type="hidden" name="submission_id" value="'+esc(t.submission_id)+'"><input type="hidden" name="activity_id" value="'+esc(t.activity_id)+'"><label>Constructive feedback (20–5,000 characters)<textarea name="body" required minlength="20" maxlength="5000" placeholder="Identify a strength, explain why it works, and suggest a specific improvement..."></textarea></label><button class="btn primary" type="submit">Comment on this submission</button></form>')+'</article>';
    }).join("");
    const completed=new Set(peerFeedback.filter(f=>f.reviewer_id===profile().id&&f.feedback_type==="PEER").map(f=>f.submission_id));
    const received=learnerSubmissions.flatMap(s=>peerFeedback.filter(f=>f.submission_id===s.id).map(f=>({submission:s,feedback:f})));
    return '<section class="lx-card"><h3>Open peer feedback centre</h3><p class="lx-muted">Submit your own work first. Then choose any two or more classmates’ submissions. No reviewers are assigned to you. You may freely choose which classmates to review, but cannot review your own work or comment twice on the same submission.</p><p><strong>'+completed.size+' classmate submission(s) reviewed · minimum '+Math.max(0,...enabled.map(a=>Number(a.settings?.peer_review_min_reviews??2)))+'</strong></p>'+(notSubmitted.length?'<p class="lx-muted">Submit your work in each activity before its classmates’ submissions become available: '+notSubmitted.map(a=>esc(a.title)).join(", ")+'.</p>':'')+'</section><div class="lx-grid">'+(cards||'<div class="lx-empty">No eligible classmates’ submissions are available yet, or the peer-review period has not opened. Please check again later.</div>')+'</div>'+(received.length?'<section class="lx-card"><h3>Feedback on your submission</h3>'+received.map(x=>'<article class="lx-post"><small>'+esc(x.feedback.feedback_type==="TUTOR"?"Tutor feedback":"Peer feedback")+' · '+esc(new Date(x.feedback.created_at).toLocaleString())+'</small><p>'+esc(x.feedback.body)+'</p></article>').join("")+'</section>':'');
  }
  async function submitPeerFeedback(form){
    const d=new FormData(form),body=String(d.get("body")||"").trim();
    if(body.length<20)throw new Error("Please provide constructive feedback of at least 20 characters.");
    const {error}=await sb().from("learning_peer_feedback").insert({activity_id:d.get("activity_id"),school_id:schoolId(),submission_id:d.get("submission_id"),reviewer_id:profile().id,feedback_type:"PEER",body});
    if(error)throw error;toast("Constructive feedback submitted.");await refresh();
  }
  function renderCalendar(){
    return (staff()?'<section class="lx-card"><h3>Add a school learning event</h3><form id="lxEventForm" class="lx-form"><label>Event title<input name="title" required maxlength="240"></label><label>Event type<select name="event_type"><option value="GENERAL">General</option><option value="LESSON">Lesson</option><option value="ASSESSMENT">Assessment</option><option value="DEADLINE">Deadline</option><option value="MEETING">Meeting</option><option value="LIVE_CLASS">Live class</option></select></label><div class="lx-row"><label style="flex:1">Starts<input name="starts_at" type="datetime-local" required></label><label style="flex:1">Ends<input name="ends_at" type="datetime-local"></label></div><label>Description<textarea name="description"></textarea></label><label>Location / meeting room<input name="location" maxlength="300"></label><button class="btn primary" type="submit">Save event</button></form></section>':'')+'<section><h3>Upcoming school calendar</h3>'+(events.map(e=>'<article class="lx-post"><div class="lx-row" style="justify-content:space-between"><strong>'+esc(e.title)+'</strong><span class="lx-pill">'+esc(e.event_type)+'</span></div><p>'+esc(e.description||"")+'</p><small>'+esc(new Date(e.starts_at).toLocaleString())+(e.location?" · "+esc(e.location):"")+'</small></article>').join("")||'<div class="lx-empty">No upcoming events have been scheduled.</div>')+'</section>';
  }
  function render(){
    styles();const area=$("lessonArea");if(!area)return;
    const heading=$("heading"),sub=$("subheading");if(heading)heading.textContent="Learning Experience";if(sub)sub.textContent="Activities, collaboration and academic events";
    const body=activeTab==="activities"?renderActivities():activeTab==="discussions"?renderDiscussions():activeTab==="peer-review"?renderPeerReviews():renderCalendar();
    area.innerHTML='<div class="lx-wrap"><header class="lx-hero"><h2>Learning Experience</h2><p>A connected workspace for course activities, learner participation, discussions and school events.</p></header>'+tabs()+body+'</div>';
    $("tree")?.querySelectorAll(".tree-item.active").forEach(n=>n.classList.remove("active"));
  }
  async function refresh(){
    const area=$("lessonArea");
    if(!area){toast("The Learning Experience area is not available on this page.","err");return;}
    // Render the workspace shell first so a data/API error never leaves the dashboard
    // visible and makes the shortcut appear not to work.
    render();
    try{
      await load();
      render();
    }catch(e){
      render();
      const message=esc(e?.message||"An unexpected error occurred.");
      area.insertAdjacentHTML("afterbegin",'<section class="lx-card" role="alert"><h3>Learning Experience could not load its data</h3><p class="lx-muted">'+message+'</p><button class="btn primary" type="button" onclick="window.openLearningExperienceWorkspace()">Retry</button></section>');
      toast("Learning Experience opened, but its data could not be loaded: "+(e.message||"Unknown error"),"err");
    }
  }
  function parseQuestions(raw){
    if(!String(raw||"").trim())return [];
    let list;try{list=JSON.parse(raw);}catch{throw new Error("Objective questions must be valid JSON.");}
    if(!Array.isArray(list))throw new Error("Objective questions must be a JSON array.");
    return list.map((q,i)=>{
      const type=String(q.type||"").toUpperCase(),id=String(q.id||("q"+(i+1))).trim(),prompt=String(q.prompt||"").trim(),points=Number(q.points??1);
      if(!id||!prompt||!Number.isFinite(points)||points<0)throw new Error("Each question needs an id, prompt and non-negative points.");
      if(!["MULTIPLE_CHOICE","TRUE_FALSE","SHORT_ANSWER"].includes(type))throw new Error("Unsupported auto-mark question type: "+type);
      if(type==="MULTIPLE_CHOICE"&&(!Array.isArray(q.options)||q.options.length<2))throw new Error("Multiple-choice questions need at least two options.");
      if(q.correct_answer===undefined||q.correct_answer===null||String(q.correct_answer)==="")throw new Error("Every auto-mark question needs a correct_answer.");
      return {id,type,prompt,points,options:type==="MULTIPLE_CHOICE"?q.options.map(String):[],correct_answer:String(q.correct_answer)};
    });
  }
  function validGoogleFormUrl(raw){
    const value=String(raw||"").trim();if(!value)return "";
    let url;try{url=new URL(value);}catch{throw new Error("Enter a valid Google Forms responder URL.");}
    if(url.protocol!=="https:"||!["docs.google.com","forms.gle"].includes(url.hostname)||url.hostname==="docs.google.com"&&!/^\/forms\/(?:d\/e\/|d\/)[^/]+\/viewform\/?$/.test(url.pathname)||url.hostname==="forms.gle"&&!/^\/[A-Za-z0-9]+\/?$/.test(url.pathname))throw new Error("Use a Google Forms responder link from docs.google.com/forms or forms.gle, not an editing link.");
    return url.href;
  }
  function googleFormEmbed(raw){
    try{const url=new URL(raw);if(url.hostname!=="docs.google.com"||!url.pathname.includes("/viewform"))return "";url.searchParams.set("embedded","true");return url.href;}catch{return "";}
  }
  function parseRubric(raw){
    return String(raw||"").split(/\r?\n/).map(line=>line.trim()).filter(Boolean).map((line,i)=>{
      const parts=line.split("|").map(x=>x.trim());const max=Number(parts[1]);
      if(parts.length<2||!parts[0]||!Number.isFinite(max)||max<0)throw new Error("Rubric line "+(i+1)+" must be: criterion | maximum points | guidance.");
      return {id:"r"+(i+1),criterion:parts[0],max_points:max,guidance:parts.slice(2).join(" | ")};
    });
  }
  async function uploadActivityFiles(activityId,files,submissionId=null){
    const selected=[...(files||[])];if(!selected.length)return;
    const bucket="learning-experience-files",sid=schoolId(),uploader=profile().id;
    for(const file of selected){
      if(file.size>100*1024*1024)throw new Error(file.name+" exceeds the 100 MB per-file application limit.");
      const safeName=String(file.name||"file").replace(/[^a-zA-Z0-9._-]/g,"_").slice(-120);
      const path=sid+"/"+activityId+"/"+uploader+"/"+crypto.randomUUID()+"_"+safeName;
      const {error:uploadError}=await sb().storage.from(bucket).upload(path,file,{contentType:file.type||"application/octet-stream",upsert:false});
      if(uploadError)throw uploadError;
      const {error:metaError}=await sb().from("learning_activity_files").insert({activity_id:activityId,submission_id:submissionId,school_id:sid,uploader_id:uploader,object_path:path,file_name:file.name,mime_type:file.type||"application/octet-stream",size_bytes:file.size});
      if(metaError){await sb().storage.from(bucket).remove([path]);throw metaError;}
    }
  }
  async function saveActivity(form){
    const d=new FormData(form),sid=schoolId(),resourceUrl=String(d.get("resource_url")||"").trim();
    if(resourceUrl&&!/^https?:\/\//i.test(resourceUrl))throw new Error("Resource links must use HTTPS or HTTP.");
    const questions=parseQuestions(d.get("questions_json")),rubric=parseRubric(d.get("rubric_text")),googleFormUrl=validGoogleFormUrl(d.get("google_form_url")),maxGrade=Number(d.get("max_grade")||0);
    if((questions.length||rubric.length)&&maxGrade<=0)throw new Error("Set a positive maximum grade when adding questions or a scoring rubric.");
    if(questions.reduce((sum,q)=>sum+q.points,0)+rubric.reduce((sum,r)=>sum+r.max_points,0)>maxGrade)throw new Error("The combined objective-question and rubric points exceed the activity maximum grade.");
    const publicQuestions=questions.map(({correct_answer,...q})=>q);
    const canConfigurePeerReview=master()||profile().platform_role==="SCHOOL_ADMIN";
    const peerSettings=canConfigurePeerReview?{peer_review_enabled:d.get("peer_review_enabled")==="on",peer_review_term:String(d.get("peer_review_term")||"").trim()||null,peer_review_opens_at:d.get("peer_review_opens_at")?new Date(d.get("peer_review_opens_at")).toISOString():null,peer_review_closes_at:d.get("peer_review_closes_at")?new Date(d.get("peer_review_closes_at")).toISOString():null,peer_review_grace_minutes:Math.max(0,Number(d.get("peer_review_grace_minutes")||0)),peer_review_min_reviews:Math.max(0,Number(d.get("peer_review_min_reviews")||2)),peer_review_min_tutor_comments:Math.max(0,Number(d.get("peer_review_min_tutor_comments")||2))}:{};
    const payload={school_id:sid,title:String(d.get("title")||"").trim(),activity_type:d.get("activity_type"),description:String(d.get("description")||""),resource_url:resourceUrl||null,due_at:d.get("due_at")?new Date(d.get("due_at")).toISOString():null,max_grade:Number(d.get("max_grade")||0),settings:{questions:publicQuestions,rubric,google_form_url:googleFormUrl||null,...peerSettings},status:d.get("publish")==="on"?"PUBLISHED":"DRAFT",created_by:profile().id};
    const {data:activity,error}=await sb().from("learning_activities").insert(payload).select("id").single();if(error)throw error;
    if(questions.length){const {error:keyError}=await sb().from("learning_activity_assessment_keys").insert({activity_id:activity.id,school_id:sid,questions,created_by:profile().id});if(keyError)throw keyError;}
    await uploadActivityFiles(activity.id,d.getAll("activity_files"));
    toast("Learning activity saved with "+questions.length+" auto-mark question(s), "+rubric.length+" rubric criterion/criteria and attached resources.");
    await refresh();
  }
  async function submit(form,action="submit"){
    const d=new FormData(form),activityId=String(d.get("activity_id")||""),submissionId=String(d.get("submission_id")||""),responseText=String(d.get("response_text")||"").trim(),activity=activities.find(a=>a.id===activityId),existing=submissionId?learnerSubmissions.find(s=>s.id===submissionId):null;
    if(!activity||activity.status!=="PUBLISHED")throw new Error("This activity is no longer accepting submissions.");
    if(activity.due_at&&Date.now()>new Date(activity.due_at).getTime())throw new Error("The deadline has passed. Contact your teacher if you need an extension.");
    if(existing&&!["DRAFT","RETURNED"].includes(existing.status))throw new Error("This submission is locked. Withdraw it before editing if permitted.");
    const answers={};(activity.settings?.questions||[]).forEach(q=>{const value=d.get("answer_"+q.id);if(value!==null&&String(value).trim())answers[q.id]=String(value).trim();});
    if(activity.settings?.peer_review_enabled&&action!=="draft"&&responseText.length<20)throw new Error("This activity requires written work of at least 20 characters so classmates can review your submission.");
    if(action!=="draft"&&!responseText&&!Object.keys(answers).length&&!(d.getAll("submission_files")||[]).some(f=>f.size)&&d.get("google_form_completed")!=="yes")throw new Error("Write your response, answer the questions, complete the Google Form or attach work before submitting.");
    if(d.get("google_form_completed")==="yes")answers._google_form_completed=true;
    const status=action==="draft"?"DRAFT":"SUBMITTED";
    let rowId=submissionId;
    if(existing){const {error}=await sb().from("learning_activity_submissions").update({response_text:responseText,response_data:answers,status,submitted_at:new Date().toISOString()}).eq("id",submissionId).eq("learner_id",profile().id);if(error)throw error;}
    else{const {data:row,error}=await sb().from("learning_activity_submissions").insert({activity_id:activityId,school_id:schoolId(),learner_id:profile().id,response_text:responseText,response_data:answers,status,submitted_at:new Date().toISOString()}).select("id").single();if(error)throw error;rowId=row.id;}
    await uploadActivityFiles(activityId,d.getAll("submission_files"),rowId);
    toast(action==="draft"?"Draft saved. Return to continue editing.":"Assignment submitted successfully.");await refresh();
  }
  async function withdrawSubmission(id){
    const row=learnerSubmissions.find(s=>s.id===id),activity=activities.find(a=>a.id===row?.activity_id);
    if(!row||row.status!=="SUBMITTED")throw new Error("Only submitted work can be withdrawn.");
    if(activity?.due_at&&Date.now()>=new Date(activity.due_at).getTime())throw new Error("The deadline has passed.");
    if(!window.confirm("Withdraw this assignment to edit it? It will become a draft and will no longer be marked submitted."))return;
    const {error}=await sb().from("learning_activity_submissions").update({status:"DRAFT"}).eq("id",id).eq("learner_id",profile().id);if(error)throw error;toast("Withdrawn. You can now edit and resubmit.");await refresh();
  }
  async function discardDraft(id){
    const row=learnerSubmissions.find(s=>s.id===id);if(!row||!["DRAFT","RETURNED"].includes(row.status))throw new Error("Only drafts can be discarded.");
    if(!window.confirm("Discard this draft and remove its attachments?"))return;
    const files=learningFiles.filter(f=>f.submission_id===id);
    if(files.length){const {error:storageError}=await sb().storage.from("learning-experience-files").remove(files.map(f=>f.object_path));if(storageError)throw storageError;const {error:metaError}=await sb().from("learning_activity_files").delete().in("id",files.map(f=>f.id)).eq("uploader_id",profile().id);if(metaError)throw metaError;}
    const {error}=await sb().from("learning_activity_submissions").delete().eq("id",id).eq("learner_id",profile().id);if(error)throw error;toast("Draft discarded.");await refresh();
  }
  async function removeSubmissionFile(id){
    const file=learningFiles.find(f=>f.id===id),submission=file&&learnerSubmissions.find(s=>s.id===file.submission_id);
    if(!file||!submission||!["DRAFT","RETURNED"].includes(submission.status)||file.uploader_id!==profile().id)throw new Error("This file cannot be removed.");
    if(!window.confirm("Remove this file from the draft?"))return;
    const {error:storageError}=await sb().storage.from("learning-experience-files").remove([file.object_path]);if(storageError)throw storageError;
    const {error}=await sb().from("learning_activity_files").delete().eq("id",id).eq("uploader_id",profile().id);if(error)throw error;toast("Attachment removed.");await refresh();
  }
  async function complete(activityId){
    const {error}=await sb().from("learning_activity_completions").insert({activity_id:activityId,school_id:schoolId(),learner_id:profile().id});
    if(error&&error.code!=="23505")throw error;toast(error?"This activity is already marked complete.":"Activity marked as complete.");await refresh();
  }
  async function submissions(activityId){
    const rows=await query("learning_activity_submissions","id,learner_id,response_text,response_data,status,grade,feedback,submitted_at,auto_graded,rubric_scores",q=>q.eq("activity_id",activityId).order("submitted_at",{ascending:false}).limit(300));
    const activity=activities.find(a=>a.id===activityId),rubric=Array.isArray(activity?.settings?.rubric)?activity.settings.rubric:[];
    const feedbackRows=activity?.settings?.peer_review_enabled?await query("learning_peer_feedback","submission_id,reviewer_id,feedback_type,body,created_at",q=>q.eq("activity_id",activityId).order("created_at")):[];
    const lines=rows.map(r=>{const comments=feedbackRows.filter(f=>f.submission_id===r.id);return r.learner_id+"\n"+r.response_text+"\nAnswers: "+JSON.stringify(r.response_data||{})+"\nPeer comments: "+comments.filter(f=>f.feedback_type==="PEER").length+"\nTutor comments: "+comments.filter(f=>f.feedback_type==="TUTOR").length+"\n"+comments.map(f=>(f.feedback_type==="TUTOR"?"Tutor":"Peer")+": "+f.body).join("\n")+"\nGrade: "+(r.grade??"Not graded")+(r.auto_graded?" (automatic objective score)":"")+"\nRubric: "+JSON.stringify(r.rubric_scores||{})+"\nFeedback: "+(r.feedback||"");});
    const selected=window.prompt("Submissions (learner IDs shown). Enter a learner ID to grade:\n\n"+lines.join("\n\n---\n\n"));if(!selected)return;
    const row=rows.find(r=>r.learner_id===selected.trim());if(!row){toast("That learner ID was not found in this activity.","err");return;}
    if(master()||profile().platform_role==="SCHOOL_ADMIN"){
      const action=window.prompt("For this learner, enter G to grade or A to grant a peer-review allowance:","G");
      if(action===null)return;
      if(action.trim().toUpperCase()==="A"){
        const until=window.prompt("Allowance expiry (ISO date/time, e.g. 2026-11-20T17:00:00+03:00):");if(!until)return;
        const reason=window.prompt("Reason for this allowance (at least 5 characters):");if(!reason)return;
        const {data,error}=await sb().rpc("grant_learning_peer_review_allowance",{p_activity_id:activityId,p_learner_id:row.learner_id,p_allowed_until:new Date(until).toISOString(),p_reason:reason.trim()});
        if(error)throw error;toast("Peer-review allowance granted and recorded.");return;
      }
      if(action.trim().toUpperCase()!=="G")return;
    }
    const attached=learningFiles.filter(file=>file.submission_id===row.id);
    if(attached.length){const fileChoice=window.prompt("Files attached to this submission:\
"+attached.map(file=>file.file_name+" [file ID: "+file.id+"]").join("\
")+"\
\
Enter a file ID to open/download it, or leave blank to continue grading.");if(fileChoice){await downloadFile(fileChoice.trim());}}
    if(activity?.settings?.peer_review_enabled){
      const {data:reviewRows,error:reviewError}=await sb().from("learning_peer_feedback").select("id,reviewer_id,feedback_type,body").eq("submission_id",row.id);
      if(reviewError)throw reviewError;
      const peerComments=(reviewRows||[]).filter(x=>x.feedback_type==="PEER");
      const peerRequired=Math.max(0,Number(activity.settings?.peer_review_min_reviews??2));
      const peerCount=new Set(peerComments.map(x=>x.reviewer_id)).size;
      if(peerCount<peerRequired)throw new Error("This activity requires feedback from "+peerRequired+" different classmates before grading. Current peer feedback: "+peerCount+"/"+peerRequired+".");
      let tutorCount=(reviewRows||[]).filter(x=>x.feedback_type==="TUTOR").length;
      const tutorRequired=Math.max(0,Number(activity.settings?.peer_review_min_tutor_comments??2));
      while(tutorCount<tutorRequired){
        const peerSummary=peerComments.map((x,i)=>"Peer comment "+(i+1)+": "+x.body).join("\n\n");
        const comment=window.prompt("Review the peer feedback below, then add tutor feedback comment "+(tutorCount+1)+" of "+tutorRequired+" (minimum 20 characters):\n\n"+peerSummary);
        if(comment===null)return;
        if(comment.trim().length<20)throw new Error("Each tutor comment must contain at least 20 characters.");
        const {error}=await sb().from("learning_peer_feedback").insert({activity_id:activityId,school_id:schoolId(),submission_id:row.id,reviewer_id:profile().id,feedback_type:"TUTOR",body:comment.trim()});
        if(error)throw error;tutorCount++;await refresh();
      }
    }
    const maxGrade=Number(activity?.max_grade||0);if(maxGrade<=0)throw new Error("Set a maximum grade on this activity before grading.");
    let gradeValue=Number(row.auto_graded?row.grade||0:0),rubricScores={};
    if(rubric.length){
      for(const criterion of rubric){const score=window.prompt(criterion.criterion+" (0 to "+criterion.max_points+")\n"+(criterion.guidance||""),row.rubric_scores?.[criterion.id]??"0");if(score===null)return;const value=Number(score);if(!Number.isFinite(value)||value<0||value>criterion.max_points)throw new Error("Invalid score for rubric criterion: "+criterion.criterion);rubricScores[criterion.id]=value;gradeValue+=value;}
      if(gradeValue>maxGrade)throw new Error("The rubric total exceeds the activity maximum grade.");
    }else{
      const grade=window.prompt("Enter grade (0 to "+maxGrade+"):",row.grade??"");if(grade===null)return;gradeValue=Number(grade);if(!Number.isFinite(gradeValue)||gradeValue<0||gradeValue>maxGrade)throw new Error("Enter a valid grade between zero and "+maxGrade+".");
    }
    const feedback=window.prompt("Feedback for learner:",row.feedback||"")??(row.feedback||"");
    const {error}=await sb().from("learning_activity_submissions").update({grade:gradeValue,rubric_scores:rubricScores,feedback,status:"GRADED",graded_by:profile().id,graded_at:new Date().toISOString()}).eq("id",row.id);
    if(error)throw error;toast("Submission graded"+(rubric.length?" using the scoring rubric.":".")+"; automatic objective score was retained for review.");await refresh();
  }
  async function downloadFile(fileId){
    const file=learningFiles.find(x=>x.id===fileId);if(!file)throw new Error("File record not found.");
    const popup=window.open("about:blank","_blank");
    try{const {data,error}=await sb().storage.from("learning-experience-files").createSignedUrl(file.object_path,3600);if(error)throw error;if(popup)popup.location=data.signedUrl;else window.location.assign(data.signedUrl);}
    catch(error){if(popup)popup.close();throw error;}
  }
  async function publish(id,status){const {error}=await sb().from("learning_activities").update({status,updated_at:new Date().toISOString()}).eq("id",id);if(error)throw error;await refresh();}
  async function post(form,parentId=null){
    const body=String(new FormData(form).get("body")||"").trim();if(!body)return;
    const {error}=await sb().from("learning_discussion_posts").insert({school_id:schoolId(),author_id:profile().id,parent_id:parentId,body});
    if(error)throw error;toast("Discussion posted.");activeTab="discussions";await refresh();
  }
  async function reply(parentId){const body=window.prompt("Write your reply:");if(body===null||!body.trim())return;const {error}=await sb().from("learning_discussion_posts").insert({school_id:schoolId(),author_id:profile().id,parent_id:parentId,body:body.trim()});if(error)throw error;await refresh();}
  async function saveEvent(form){
    const d=new FormData(form);const {error}=await sb().from("learning_calendar_events").insert({school_id:schoolId(),title:String(d.get("title")||"").trim(),event_type:d.get("event_type"),starts_at:new Date(d.get("starts_at")).toISOString(),ends_at:d.get("ends_at")?new Date(d.get("ends_at")).toISOString():null,description:String(d.get("description")||""),location:String(d.get("location")||""),created_by:profile().id});
    if(error)throw error;toast("Calendar event saved.");await refresh();
  }
  function bind(){
    document.addEventListener("submit",e=>{
      if(e.target.id==="lxActivityForm"){e.preventDefault();saveActivity(e.target).catch(x=>toast(x.message,"err"));}
      if(e.target.id==="lxSubmissionForm"){e.preventDefault();submit(e.target,e.submitter?.value||"submit").catch(x=>toast(x.message,"err"));}
      if(e.target.id==="lxPostForm"){e.preventDefault();post(e.target).catch(x=>toast(x.message,"err"));}
      if(e.target.matches("[data-peer-feedback]")){e.preventDefault();submitPeerFeedback(e.target).catch(x=>toast(x.message,"err"));}
      if(e.target.id==="lxEventForm"){e.preventDefault();saveEvent(e.target).catch(x=>toast(x.message,"err"));}
    });
    const originalBoot=window.bootUI;
    if(typeof originalBoot==="function")window.bootUI=function(...args){const result=originalBoot.apply(this,args);installButton();return result;};
    document.addEventListener("DOMContentLoaded",installButton,{once:true});
  }
  function installButton(){
    const anchor=$("roleBadge");
    const row=(anchor&&anchor.parentElement)||$("liveStudioButton")?.parentElement||document.querySelector(".banner .row");
    if(!row)return false;
    let button=$("learningExperienceButton");
    if(!button){
      button=document.createElement("button");
      button.id="learningExperienceButton";
      button.type="button";
      button.className="btn primary";
      button.textContent="📚 Learning Experience";
      button.addEventListener("click",()=>{
        window.openLearningExperienceWorkspace();
      });
      if(anchor&&anchor.parentElement===row)row.insertBefore(button,anchor);
      else row.appendChild(button);
    }
    button.hidden=false;
    button.classList.remove("hidden");
    button.style.removeProperty("display");
    return true;
  }
  window.openLearningExperienceWorkspace=()=>{
    const area=$("lessonArea");
    if(!area){toast("The Learning Experience area is not available on this page.","err");return;}
    const button=$("learningExperienceButton");if(button)button.classList.add("active");
    const dashboard=$("schoolDashboardButton");if(dashboard)dashboard.classList.remove("active");
    const heading=$("heading"),subheading=$("subheading");
    if(heading)heading.textContent="Learning Experience";
    if(subheading)subheading.textContent="Activities, assignments, peer feedback, forums and academic events";
    if(!sb()||!profile().id){
      area.innerHTML='<section class="lx-card"><h2>Learning Experience</h2><p class="lx-muted">Your account session is still loading. Please refresh the page and try again.</p></section>';
      return;
    }
    if(!schoolId()){
      area.innerHTML='<section class="lx-card"><h2>Learning Experience</h2><p class="lx-muted">Select an active school workspace from the Master Management Portal before opening school learning activities.</p></section>';
      return;
    }
    refresh();
  };
  window.learningExperienceTab=tab=>{if(!["activities","discussions","peer-review","calendar"].includes(tab))return;activeTab=tab;render();};
  window.learningExperienceComplete=id=>complete(id).catch(e=>toast(e.message,"err"));
  window.learningExperienceSubmissions=id=>submissions(id).catch(e=>toast(e.message,"err"));
  window.learningExperiencePublish=(id,status)=>publish(id,status).catch(e=>toast(e.message,"err"));
  window.learningExperienceReply=id=>reply(id).catch(e=>toast(e.message,"err"));
  window.learningExperienceDownload=id=>downloadFile(id).catch(e=>toast(e.message,"err"));
  window.learningExperienceWithdraw=id=>withdrawSubmission(id).catch(e=>toast(e.message,"err"));
  window.learningExperienceDiscard=id=>discardDraft(id).catch(e=>toast(e.message,"err"));
  window.learningExperienceRemoveFile=id=>removeSubmissionFile(id).catch(e=>toast(e.message,"err"));
  bind();
})();
