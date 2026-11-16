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
  let activeTab="activities",activities=[],events=[],posts=[],learnerSubmissions=[],learnerCompletions=[];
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
      query("learning_activity_submissions","id,activity_id,school_id,learner_id,response_text,status,grade,feedback,submitted_at",q=>q.eq("school_id",sid).eq("learner_id",profile().id).order("submitted_at",{ascending:false}).limit(300)),
      query("learning_activity_completions","activity_id,school_id,learner_id,completed_at",q=>q.eq("school_id",sid).eq("learner_id",profile().id).limit(300))
    ]:[Promise.resolve([]),Promise.resolve([])];
    [activities,events,posts,learnerSubmissions,learnerCompletions]=await Promise.all([
      query("learning_activities","*",q=>q.eq("school_id",sid).order("created_at",{ascending:false}).limit(200)),
      query("learning_calendar_events","*",q=>q.eq("school_id",sid).gte("starts_at",new Date(Date.now()-30*86400000).toISOString()).order("starts_at").limit(100)),
      query("learning_discussion_posts","id,school_id,activity_id,parent_id,author_id,body,created_at",q=>q.eq("school_id",sid).order("created_at",{ascending:false}).limit(100)),
      ...learnerQueries
    ]);
  }
  function tabs(){return '<nav class="lx-tabs" aria-label="Learning workspace tabs">'+[["activities","📚 Activities"],["discussions","💬 Discussions"],["calendar","📅 Calendar"]].map(([id,label])=>'<button type="button" class="'+(activeTab===id?"active":"")+'" onclick="window.learningExperienceTab(\''+id+'\')">'+label+'</button>').join("")+'</nav>';}
  function activityForm(){
    if(!staff())return "";
    return '<section class="lx-card"><h3>Create a learning activity</h3><p class="lx-muted">Create structured resources, assignments, collaborative tasks and learning activities within this school.</p><form class="lx-form" id="lxActivityForm"><label>Activity title<input name="title" maxlength="240" required placeholder="e.g. Introduction to waves"></label><label>Activity type<select name="activity_type">'+TYPES.map(([v,l])=>'<option value="'+v+'">'+l+'</option>').join("")+'</select></label><label>Instructions / learning content<textarea name="description" maxlength="20000" placeholder="Explain the learning task, instructions and expected outcomes"></textarea></label><label>Resource URL (optional)<input name="resource_url" type="url" placeholder="https://..."></label><div class="lx-row"><label style="flex:1">Due date (optional)<input name="due_at" type="datetime-local"></label><label style="flex:1">Maximum grade<input name="max_grade" type="number" min="0" max="100000" step="0.01" value="0"></label></div><label><input type="checkbox" name="publish" style="width:auto"> Publish immediately</label><button class="btn primary" type="submit">Save learning activity</button></form></section>';
  }
  function renderActivities(){
    const rows=activities.filter(a=>staff()||a.status==="PUBLISHED");
    return activityForm()+'<section><div class="lx-row" style="justify-content:space-between"><h3>Learning activities</h3><span class="lx-muted">'+rows.length+' item(s)</span></div><div class="lx-grid">'+(rows.map(a=>{
      const type=TYPES.find(t=>t[0]===a.activity_type)?.[1]||a.activity_type;
      const due=a.due_at?new Date(a.due_at).toLocaleString():"No deadline";
      const submission=learnerSubmissions.find(x=>x.activity_id===a.id);
      const completed=learnerCompletions.some(x=>x.activity_id===a.id);
      const learnerPanel=learner()?(submission
        ?'<section class="lx-post"><strong>Submission recorded</strong><p class="lx-muted">'+esc(new Date(submission.submitted_at).toLocaleString())+' · '+esc(submission.status)+'</p>'+(submission.grade!==null?'<p><strong>Grade: '+esc(submission.grade)+' / '+esc(a.max_grade)+'</strong></p>':'<p class="lx-muted">Your work is awaiting teacher review.</p>')+(submission.feedback?'<p>'+esc(submission.feedback)+'</p>':'')+'</section>'
        :'<form class="lx-form lx-post" id="lxSubmissionForm"><input type="hidden" name="activity_id" value="'+esc(a.id)+'"><label>Your response<textarea name="response_text" required maxlength="20000" placeholder="Enter your answer or work here..."></textarea></label><button class="btn primary" type="submit">Submit activity</button></form>')
        +'<button class="btn" type="button" '+(completed?'disabled':'')+' onclick="window.learningExperienceComplete(\''+a.id+'\')">'+(completed?'✓ Completed':'Mark complete')+'</button>':'';
      return '<article class="lx-card"><div class="lx-row" style="justify-content:space-between"><span class="lx-pill">'+esc(type)+'</span><span class="lx-pill">'+esc(a.status)+'</span></div><h3>'+esc(a.title)+'</h3><p class="lx-muted">'+esc(a.description||"No additional instructions.")+'</p><div class="lx-meta"><span>Due: '+esc(due)+'</span><span>Maximum grade: '+esc(a.max_grade)+'</span></div>'+(a.resource_url && /^https?:\/\//i.test(a.resource_url)?'<p><a href="'+esc(a.resource_url)+'" target="_blank" rel="noopener noreferrer">Open learning resource ↗</a></p>':'')+(learner()?learnerPanel:staff()?'<div class="lx-row"><button class="btn" type="button" onclick="window.learningExperienceSubmissions(\''+a.id+'\')">View submissions</button><button class="btn" type="button" onclick="window.learningExperiencePublish(\''+a.id+'\',\''+(a.status==="PUBLISHED"?"DRAFT":"PUBLISHED")+'\')">'+(a.status==="PUBLISHED"?"Unpublish":"Publish")+'</button></div>':'')+'</article>';
    }).join("")||'<div class="lx-empty">No learning activities are available yet.</div>')+'</div></section>';
  }
  function renderDiscussions(){
    const roots=posts.filter(p=>!p.parent_id);
    return '<section class="lx-card"><h3>School learning discussions</h3><p class="lx-muted">Ask questions, share ideas and collaborate with members of your school.</p><form id="lxPostForm" class="lx-form"><label>Start a discussion<textarea name="body" required maxlength="12000" placeholder="Write a question or contribution..."></textarea></label><button class="btn primary" type="submit">Post discussion</button></form></section><section><h3>Recent discussions</h3>'+(roots.map(p=>'<article class="lx-post"><small>'+esc(p.author_id===profile().id?"You":"School member")+' · '+esc(new Date(p.created_at).toLocaleString())+'</small><p>'+esc(p.body)+'</p><button class="btn" type="button" onclick="window.learningExperienceReply(\''+p.id+'\')">Reply</button>'+posts.filter(x=>x.parent_id===p.id).map(reply=>'<div class="lx-post" style="margin-left:18px"><small>Reply · '+esc(new Date(reply.created_at).toLocaleString())+'</small><p>'+esc(reply.body)+'</p></div>').join("")+'</article>').join("")||'<div class="lx-empty">No discussions yet. Start the first conversation.</div>')+'</section>';
  }
  function renderCalendar(){
    return (staff()?'<section class="lx-card"><h3>Add a school learning event</h3><form id="lxEventForm" class="lx-form"><label>Event title<input name="title" required maxlength="240"></label><label>Event type<select name="event_type"><option value="GENERAL">General</option><option value="LESSON">Lesson</option><option value="ASSESSMENT">Assessment</option><option value="DEADLINE">Deadline</option><option value="MEETING">Meeting</option><option value="LIVE_CLASS">Live class</option></select></label><div class="lx-row"><label style="flex:1">Starts<input name="starts_at" type="datetime-local" required></label><label style="flex:1">Ends<input name="ends_at" type="datetime-local"></label></div><label>Description<textarea name="description"></textarea></label><label>Location / meeting room<input name="location" maxlength="300"></label><button class="btn primary" type="submit">Save event</button></form></section>':'')+'<section><h3>Upcoming school calendar</h3>'+(events.map(e=>'<article class="lx-post"><div class="lx-row" style="justify-content:space-between"><strong>'+esc(e.title)+'</strong><span class="lx-pill">'+esc(e.event_type)+'</span></div><p>'+esc(e.description||"")+'</p><small>'+esc(new Date(e.starts_at).toLocaleString())+(e.location?" · "+esc(e.location):"")+'</small></article>').join("")||'<div class="lx-empty">No upcoming events have been scheduled.</div>')+'</section>';
  }
  function render(){
    styles();const area=$("lessonArea");if(!area)return;
    const heading=$("heading"),sub=$("subheading");if(heading)heading.textContent="Learning Experience";if(sub)sub.textContent="Activities, collaboration and academic events";
    const body=activeTab==="activities"?renderActivities():activeTab==="discussions"?renderDiscussions():renderCalendar();
    area.innerHTML='<div class="lx-wrap"><header class="lx-hero"><h2>Learning Experience</h2><p>A connected workspace for course activities, learner participation, discussions and school events.</p></header>'+tabs()+body+'</div>';
    $("tree")?.querySelectorAll(".tree-item.active").forEach(n=>n.classList.remove("active"));
  }
  async function refresh(){try{await load();render();}catch(e){toast("Learning workspace could not load: "+e.message,"err");}}
  async function saveActivity(form){
    const d=new FormData(form),sid=schoolId();const resourceUrl=String(d.get("resource_url")||"").trim();if(resourceUrl&&!/^https?:\/\//i.test(resourceUrl))throw new Error("Resource links must use HTTPS or HTTP.");const payload={school_id:sid,title:String(d.get("title")||"").trim(),activity_type:d.get("activity_type"),description:String(d.get("description")||""),resource_url:resourceUrl||null,due_at:d.get("due_at")?new Date(d.get("due_at")).toISOString():null,max_grade:Number(d.get("max_grade")||0),status:d.get("publish")==="on"?"PUBLISHED":"DRAFT",created_by:profile().id};
    const {error}=await sb().from("learning_activities").insert(payload);if(error)throw error;toast("Learning activity saved.");await refresh();
  }
  async function submit(form){
    const d=new FormData(form),activityId=String(d.get("activity_id")||""),responseText=String(d.get("response_text")||"").trim();
    const activity=activities.find(a=>a.id===activityId);
    if(!activity||activity.status!=="PUBLISHED")throw new Error("This activity is no longer accepting submissions.");
    if(!responseText)throw new Error("Enter your response before submitting.");
    if(learnerSubmissions.some(x=>x.activity_id===activityId))throw new Error("You have already submitted this activity.");
    const {error}=await sb().from("learning_activity_submissions").insert({activity_id:activityId,school_id:schoolId(),learner_id:profile().id,response_text:responseText,status:"SUBMITTED",submitted_at:new Date().toISOString()});
    if(error)throw error;toast("Your submission has been recorded.");await refresh();
  }
  async function complete(activityId){
    const {error}=await sb().from("learning_activity_completions").insert({activity_id:activityId,school_id:schoolId(),learner_id:profile().id});
    if(error&&error.code!=="23505")throw error;toast(error?"This activity is already marked complete.":"Activity marked as complete.");await refresh();
  }
  async function submissions(activityId){
    const rows=await query("learning_activity_submissions","id,learner_id,response_text,status,grade,feedback,submitted_at",q=>q.eq("activity_id",activityId).order("submitted_at",{ascending:false}).limit(300));
    const lines=rows.map(r=>r.learner_id+"\n"+r.response_text+"\nCurrent grade: "+(r.grade??"Not graded")+"\nFeedback: "+(r.feedback||""));
    const selected=window.prompt("Submissions (learner IDs shown). Enter a learner ID to grade:\n\n"+lines.join("\n\n---\n\n"));
    if(!selected)return;
    const row=rows.find(r=>r.learner_id===selected.trim());if(!row){toast("That learner ID was not found in this activity.","err");return;}
    const maxGrade=Number(activities.find(a=>a.id===activityId)?.max_grade||0);if(maxGrade<=0)throw new Error("Set a maximum grade on this activity before grading.");const grade=window.prompt("Enter grade (0 to "+maxGrade+"):",row.grade??"");if(grade===null)return;const gradeValue=Number(grade);if(!Number.isFinite(gradeValue)||gradeValue<0||gradeValue>maxGrade)throw new Error("Enter a valid grade between zero and "+maxGrade+".");
    const feedback=window.prompt("Feedback for learner:",row.feedback||"")??(row.feedback||"");
    const {error}=await sb().from("learning_activity_submissions").update({grade:gradeValue,feedback,status:"GRADED",graded_by:profile().id,graded_at:new Date().toISOString()}).eq("id",row.id);
    if(error)throw error;toast("Submission graded.");await refresh();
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
      if(e.target.id==="lxSubmissionForm"){e.preventDefault();submit(e.target).catch(x=>toast(x.message,"err"));}
      if(e.target.id==="lxPostForm"){e.preventDefault();post(e.target).catch(x=>toast(x.message,"err"));}
      if(e.target.id==="lxEventForm"){e.preventDefault();saveEvent(e.target).catch(x=>toast(x.message,"err"));}
    });
    const originalBoot=window.bootUI;
    if(typeof originalBoot==="function")window.bootUI=function(...args){const result=originalBoot.apply(this,args);installButton();return result;};
    document.addEventListener("DOMContentLoaded",installButton,{once:true});
  }
  function installButton(){
    const row=$("liveStudioButton")?.parentElement;if(!row||$("learningExperienceButton"))return;
    const button=document.createElement("button");button.id="learningExperienceButton";button.type="button";button.className="btn primary";button.textContent="📚 Learning Experience";button.addEventListener("click",()=>{if(!canUse())return toast("Your account must be active and assigned to a school workspace.","err");refresh();});row.insertBefore(button,$("roleBadge")||null);
  }
  window.learningExperienceTab=tab=>{if(!["activities","discussions","calendar"].includes(tab))return;activeTab=tab;render();};
  window.learningExperienceComplete=id=>complete(id).catch(e=>toast(e.message,"err"));
  window.learningExperienceSubmissions=id=>submissions(id).catch(e=>toast(e.message,"err"));
  window.learningExperiencePublish=(id,status)=>publish(id,status).catch(e=>toast(e.message,"err"));
  window.learningExperienceReply=id=>reply(id).catch(e=>toast(e.message,"err"));
  bind();
})();
