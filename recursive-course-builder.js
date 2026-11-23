/* Recursive Course Builder — tenant-aware unlimited nesting. */
(() => {
 "use strict";
 const app=()=>window.MboinekiLMS, sb=()=>app()?.sb, state=()=>app()?.state||{}, $=id=>document.getElementById(id);
 const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
 const master=()=>state().profile?.platform_role==="MASTER_SUPER_ADMIN";
 const staff=()=>master()||state().profile?.platform_role==="SCHOOL_ADMIN"||["ADMIN","TUTOR"].includes(String(state().profile?.role||"").toUpperCase());
 const school=()=>master()?(state().activeSchoolId||""):(state().profile?.school_id||"");
 const TYPES=["SESSION","MODULE","TOPIC","SUBTOPIC","LESSON","NOTES","VIDEO","FILE","LINK","ASSIGNMENT","QUIZ","ASSESSMENT"];
 const label=t=>({SESSION:"Session",MODULE:"Module",TOPIC:"Topic",SUBTOPIC:"Subtopic",LESSON:"Lesson",NOTES:"Notes",VIDEO:"Video",FILE:"File / PDF",LINK:"External link",ASSIGNMENT:"Assignment",QUIZ:"Quiz",ASSESSMENT:"Assessment"}[t]||t);
 const safeUrl=u=>{try{const x=new URL(String(u||""));return ["https:","http:"].includes(x.protocol)?x.href:"";}catch{return "";}};
 function style(){if($("rcbStyles"))return;const s=document.createElement("style");s.id="rcbStyles";s.textContent=`
  /* Keep every course card, nested branch and editor control inside its parent width. */
  .rcb,.rcb *{box-sizing:border-box;min-width:0}
  .rcb{display:grid;grid-template-columns:minmax(0,1fr);width:100%;max-width:100%;gap:12px;border:1px solid var(--line);border-radius:14px;padding:14px;background:var(--surface);overflow:hidden}
  .rcb-head{display:flex;min-width:0;max-width:100%;justify-content:space-between;gap:10px;align-items:center;flex-wrap:wrap}
  .rcb-head>div:first-child{flex:1 1 260px;min-width:0;max-width:100%}
  .rcb-head .rcb-actions{flex:0 1 auto;min-width:0;max-width:100%;align-items:center}
  .rcb-actions .btn{flex:0 1 auto;min-width:0;max-width:100%;white-space:normal;overflow-wrap:anywhere}
  .rcb-report-toolbar{display:flex;min-width:0;max-width:100%;align-items:center;gap:8px;flex-wrap:wrap}
  .rcb-report-toolbar>*{min-width:0;max-width:100%}
  .rcb-report-toolbar input{flex:1 1 220px;width:100%}
  .rcb-meta{display:inline-flex;align-items:center;gap:5px;flex-wrap:wrap;min-width:0;max-width:100%;overflow-wrap:anywhere}
  .rcb-modal{position:fixed;inset:0;z-index:10050;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(0,0,0,.62);overflow-y:auto}
  .rcb-box{width:min(680px,100%);max-width:100%;max-height:calc(100vh - 32px);min-width:0;overflow-y:auto;overscroll-behavior:contain;padding:20px;border:1px solid var(--line);border-radius:14px;background:var(--surface);color:var(--text)}
  .rcb-box h3{margin:0 0 14px}
  .rcb-form{display:grid;grid-template-columns:minmax(0,1fr);gap:12px;width:100%;min-width:0}
  .rcb-form>label{display:block;width:100%;min-width:0;max-width:100%;line-height:1.45}
  .rcb-form input,.rcb-form select,.rcb-form textarea{width:100%;min-width:0;max-width:100%;margin-top:6px;padding:10px;border:1px solid var(--line);border-radius:8px;background:var(--surface2);color:var(--text);font:inherit}
  .rcb-form textarea{min-height:150px;resize:vertical}
  .rcb-form .rcb-row>label{display:block;min-width:0;max-width:100%}
  .rcb-form .rcb-actions{display:flex;gap:8px;flex-wrap:wrap}
  .rcb-form .rcb-actions .btn{min-width:100px}

  .rcb-tree{display:grid;grid-template-columns:minmax(0,1fr);width:100%;max-width:100%;min-width:0;gap:8px}
  .rcb-tree-root{grid-template-columns:repeat(auto-fit,minmax(min(100%,250px),1fr));align-items:start}
  .rcb-node{width:100%;max-width:100%;min-width:0;border:1px solid var(--line);border-radius:10px;background:var(--surface3);overflow:hidden}
  .rcb-node-root{height:fit-content}
  .rcb-node-root>summary{min-height:64px;background:var(--surface);font-size:15px}
  .rcb-node-root[open]>summary{border-bottom:1px solid var(--line)}
  .rcb-node summary{display:flex;min-width:0;max-width:100%;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;padding:10px;cursor:pointer}
  .rcb-node summary strong{min-width:0;max-width:100%;overflow-wrap:anywhere}
  .rcb-children{display:grid;grid-template-columns:minmax(0,1fr);gap:8px;width:100%;max-width:100%;min-width:0;margin:0;padding:8px 8px 8px 12px;border-left:2px solid var(--primary)}
  .rcb-body{width:100%;max-width:100%;min-width:0;padding:0 12px 12px;line-height:1.65;white-space:pre-wrap;overflow-wrap:anywhere}
  .rcb-actions{display:flex;max-width:100%;min-width:0;gap:6px;flex-wrap:wrap}
  .rcb-form,.rcb-form *{min-width:0;max-width:100%;box-sizing:border-box}
  .rcb-form input,.rcb-form select,.rcb-form textarea{display:block;width:100%;min-width:0;max-width:100%;margin-top:5px}
  .rcb-row{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px;min-width:0;max-width:100%}
  .rcb-progress{display:grid;gap:7px;padding:12px;border:1px solid var(--line);border-radius:10px;background:var(--surface3)}.rcb-progress-head{display:flex;justify-content:space-between;gap:10px;align-items:center}.rcb-progress-track{height:9px;background:var(--line);border-radius:99px;overflow:hidden}.rcb-progress-fill{height:100%;background:var(--primary);border-radius:99px;transition:width .25s ease}.rcb-analytics-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,150px),1fr));gap:10px}.rcb-analytics-card{min-width:0;max-width:100%;border:1px solid var(--line);border-radius:10px;background:var(--surface3);padding:12px;display:grid;gap:5px}.rcb-analytics-card small{color:var(--muted)}.rcb-analytics-card strong{font-size:24px}.rcb-analytics-card p{font-size:11px;color:var(--muted);margin:0}.rcb-analytics-section{min-width:0;max-width:100%;border:1px solid var(--line);border-radius:10px;padding:12px;background:var(--surface3);display:grid;gap:8px}.rcb-analytics-section h4{margin:0}.rcb-trend-chart{display:flex;align-items:stretch;gap:3px;height:145px;border-bottom:1px solid var(--line);overflow-x:auto;padding:6px 0}.rcb-trend-day{min-width:15px;flex:1;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;gap:4px;height:100%}.rcb-trend-bar{width:100%;max-width:18px;background:var(--primary);border-radius:4px 4px 0 0;min-height:3px}.rcb-trend-day small{font-size:8px;color:var(--muted);writing-mode:vertical-rl;transform:rotate(180deg)}.rcb-risk-tag{font-size:10px;font-weight:700;padding:3px 7px;border-radius:20px;display:inline-block}.rcb-risk-high{background:#ef444422;color:#ff9696}.rcb-risk-mid{background:#f59e0b22;color:#ffd166}.rcb-risk-low{background:#10b98122;color:#6ee7b7}.rcb-report-meter{height:6px;background:var(--line);border-radius:9px;overflow:hidden;margin-top:4px}.rcb-report-meter span{display:block;height:100%;background:var(--primary);border-radius:9px}.rcb-report-table{width:100%;border-collapse:collapse;font-size:12px}.rcb-report-table th,.rcb-report-table td{padding:9px;text-align:left;border-bottom:1px solid var(--line);vertical-align:top}.rcb-report-table th{color:var(--muted);font-weight:650}.rcb-report-table tr[hidden]{display:none!important}
  @media(max-width:600px){.rcb-row{grid-template-columns:minmax(0,1fr)}.rcb-tree-root{grid-template-columns:minmax(0,1fr)}}
`;document.head.appendChild(s);}
 function nodeBody(n){const c=n.content||{};let out=esc(c.body||"");const u=safeUrl(c.url);if(u)out+='<p><a href="'+esc(u)+'" target="_blank" rel="noopener noreferrer">Open linked material ↗</a></p>';return out;}
 function tree(nodes,progressIds=new Set(),leafIds=new Set(),depth=0){
  const visible=nodes.filter(n=>staff()||n.is_published).sort((a,b)=>Number(a.sort_order||0)-Number(b.sort_order||0)||String(a.title).localeCompare(String(b.title)));
  if(!visible.length)return '<div class="rcb-muted">No course structure has been added yet.</div>';
  return '<div class="rcb-tree '+(depth===0?"rcb-tree-root":"rcb-tree-nested")+'">'+visible.map(n=>{
   const children=nodes.filter(x=>x.parent_id===n.id&&(staff()||x.is_published));
   const learnerCompletion=!staff()&&leafIds.has(n.id);
   const completionButton=learnerCompletion?'<div class="rcb-body rcb-actions"><button class="btn '+(progressIds.has(n.id)?'success':'primary')+'" data-rcb-progress="'+esc(n.id)+'">'+(progressIds.has(n.id)?'✓ Completed · Mark incomplete':'Mark as completed')+'</button></div>':'';
   return '<details class="rcb-node '+(depth===0?"rcb-node-root":"rcb-node-nested")+'" '+(n.parent_id===null?'open':'')+'><summary><strong>'+esc(n.title)+'</strong><span class="rcb-meta">'+esc(label(n.node_type))+(staff()&&!n.is_published?' · Draft':'')+'</span></summary>'+
    (n.description?'<div class="rcb-body rcb-muted">'+esc(n.description)+'</div>':'')+
    (nodeBody(n)?'<div class="rcb-body">'+nodeBody(n)+'</div>':'')+
    (staff()?'<div class="rcb-body rcb-actions"><button class="btn" data-rcb-edit="'+esc(n.id)+'">Edit</button><button class="btn" data-rcb-add="'+esc(n.id)+'">Add child</button><button class="btn warn" data-rcb-publish="'+esc(n.id)+'">'+(n.is_published?'Unpublish':'Publish')+'</button><button class="btn danger" data-rcb-delete="'+esc(n.id)+'">Delete</button></div>':'')+
    completionButton+(children.length?'<div class="rcb-children">'+tree(children,progressIds,leafIds,depth+1)+'</div>':'')+'</details>';
  }).join("")+'</div>';
 }
 async function load(panel,schoolId,subjectId,level,cls,subject){
  const client=sb();panel.innerHTML='<div class="rcb-muted">Loading course structure…</div>';
  if(!client||!schoolId||!subjectId){panel.innerHTML='<div class="rcb-muted">Select an active institution and course to load its structure.</div>';return;}
  const {data,error}=await client.from("course_content_nodes").select("*").eq("school_id",schoolId).eq("subject_id",subjectId).order("sort_order").limit(1000);
  if(error){panel.innerHTML='<div class="rcb-muted">Recursive Course Builder needs its database migration applied. Details: '+esc(error.message)+'</div>';return;}
  const nodes=data||[];let progressIds=new Set(),leafIds=new Set(),progressHTML="";
  if(!staff()){
   const published=nodes.filter(n=>n.is_published),parentIds=new Set(published.map(n=>n.parent_id).filter(Boolean));
   leafIds=new Set(published.filter(n=>!parentIds.has(n.id)).map(n=>n.id));
   const learnerId=state().profile?.id;
   if(!learnerId){panel.innerHTML='<div class="rcb-muted">Learner account could not be identified. Sign in again to track progress.</div>';return;}
   const {data:progress,error:progressError}=await client.from("course_content_progress").select("node_id").eq("school_id",schoolId).eq("subject_id",subjectId).eq("learner_id",learnerId);
   if(progressError){panel.innerHTML='<div class="rcb-muted">Course progress could not load. Apply migration 202611220004_course_content_progress.sql first. Details: '+esc(progressError.message)+'</div>';return;}
   progressIds=new Set((progress||[]).map(row=>row.node_id));
   const total=leafIds.size,completed=[...leafIds].filter(id=>progressIds.has(id)).length,percent=total?Math.round(completed/total*100):0;
   progressHTML='<section class="rcb-progress"><div class="rcb-progress-head"><strong>My course progress</strong><span>'+percent+'% complete</span></div><div class="rcb-progress-track"><div class="rcb-progress-fill" style="width:'+percent+'%"></div></div><div class="rcb-muted">'+completed+' of '+total+' learning item(s) completed · '+Math.max(0,total-completed)+' remaining</div></section>';
  }
  panel.innerHTML='<div class="rcb">'+progressHTML+'<div class="rcb-head"><div><strong>Course Structure Studio</strong><div class="rcb-muted">Create modules, topics, lessons, notes, links and assessments at any depth.</div></div>'+(staff()?'<div class="rcb-actions"><button class="btn primary" data-rcb-add="">+ Add first item</button><button class="btn" data-rcb-report>Course progress report</button><button class="btn" data-rcb-analytics>Performance analytics</button></div>':'')+'</div>'+tree(nodes.filter(n=>!n.parent_id),progressIds,leafIds)+'<div id="rcb-staff-report" class="rcb-report" hidden></div><div class="rcb-muted">Published items are visible to enrolled learners. Draft items remain staff-only. All changes are saved in the database.</div></div>';
  panel.dataset.rschool=schoolId;panel.dataset.rsubject=subjectId;panel.dataset.rlevel=level;panel.dataset.rclass=cls;panel.dataset.rname=subject;
 }
 async function renderStaffProgressReport(panel){
  if(!staff())return;
  const report=$("rcb-staff-report");
  if(!report)return;
  report.hidden=false;
  report.innerHTML='<div class="rcb-muted">Loading course progress report…</div>';
  const schoolId=panel.dataset.rschool,subjectId=panel.dataset.rsubject,client=sb();
  if(!schoolId||!subjectId||!client){report.innerHTML='<p class="rcb-muted">Select a valid institution and course to view this report.</p>';return;}
  try{
   const [registrationResult,nodeResult]=await Promise.all([
    client.from("academic_learner_subjects").select("learner_id,school_id,subject_id").eq("school_id",schoolId).eq("subject_id",subjectId).limit(3000),
    client.from("course_content_nodes").select("id,parent_id,title,node_type,is_published").eq("school_id",schoolId).eq("subject_id",subjectId).eq("is_published",true).limit(1000)
   ]);
   if(registrationResult.error)throw registrationResult.error;
   if(nodeResult.error)throw nodeResult.error;
   const registrationRows=registrationResult.data||[],nodes=nodeResult.data||[];
   const enrolledIds=[...new Set(registrationRows.map(row=>row.learner_id).filter(Boolean))];
   if(!nodes.length){
    report.innerHTML='<strong>Course progress report</strong><p class="rcb-muted">No published course learning items are available yet. Publish learning content before tracking completion.</p>';return;
   }
   const parentIds=new Set(nodes.map(n=>n.parent_id).filter(Boolean)),leafNodes=nodes.filter(n=>!parentIds.has(n.id));
   const profilesResult=enrolledIds.length?await client.from("profiles").select("id,name,email,role,status").eq("school_id",schoolId).in("role",["STUDENT","STUDENT_FREE"]).in("id",enrolledIds).limit(3000):{data:[],error:null};
   if(profilesResult.error)throw profilesResult.error;
   const activeProfiles=(profilesResult.data||[]).filter(p=>!["INACTIVE","SUSPENDED","DISABLED"].includes(String(p.status||"").toUpperCase()));
   const progressResult=await client.from("course_content_progress").select("learner_id,node_id,completed_at").eq("school_id",schoolId).eq("subject_id",subjectId).limit(10000);
   if(progressResult.error)throw progressResult.error;
   const enrolled=new Set(enrolledIds),validLearners=activeProfiles.filter(p=>enrolled.has(p.id));
   const progressMap=new Map();
   (progressResult.data||[]).forEach(row=>{if(!enrolled.has(row.learner_id)||!leafNodes.some(n=>n.id===row.node_id))return;if(!progressMap.has(row.learner_id))progressMap.set(row.learner_id,new Set());progressMap.get(row.learner_id).add(row.node_id);});
   const rows=validLearners.map(p=>{
    const completed=progressMap.get(p.id)||new Set(),count=[...completed].filter(id=>leafNodes.some(n=>n.id===id)).length,total=leafNodes.length,percent=total?Math.round(count/total*100):0;
    const name=p.name||p.email||"Learner";
    const completedNodes=leafNodes.filter(n=>completed.has(n.id)),remainingNodes=leafNodes.filter(n=>!completed.has(n.id));
    return {id:p.id,name,email:p.email||"",percent,count,total,completedNodes,remainingNodes};
   }).sort((a,b)=>a.percent-b.percent||a.name.localeCompare(b.name));
   const overallCount=rows.reduce((sum,row)=>sum+row.count,0),overallTotal=rows.length*leafNodes.length,overallPercent=overallTotal?Math.round(overallCount/overallTotal*100):0;
   const escList=arr=>arr.length?'<ul>'+arr.map(n=>'<li>'+esc(label(n.node_type))+': '+esc(n.title)+'</li>').join("")+'</ul>':'<p class="rcb-muted">None</p>';
   report.innerHTML='<div class="rcb-report-toolbar"><strong>Course progress report</strong><span class="rcb-meta">'+rows.length+' enrolled learner(s)</span><button class="btn" data-rcb-report-refresh>Refresh</button><button class="btn" data-rcb-report-close>Hide report</button></div>'+
    '<div class="rcb-progress"><div class="rcb-progress-head"><strong>Overall completion</strong><strong>'+overallPercent+'%</strong></div><div class="rcb-progress-track"><div class="rcb-progress-fill" style="width:'+overallPercent+'%"></div></div><div class="rcb-muted">'+overallCount+' completion(s) recorded across '+rows.length+' learner(s) and '+leafNodes.length+' item(s) each</div></div>'+
    '<div class="rcb-report-toolbar"><input type="search" id="rcb-report-search" placeholder="Search learner name or email…" aria-label="Search learners in report"><span class="rcb-muted">Sorted by lowest progress first</span></div>'+
    (rows.length?'<div style="overflow-x:auto"><table class="rcb-report-table"><thead><tr><th>Learner</th><th>Progress</th><th>Completed</th><th>Remaining</th><th>Details</th></tr></thead><tbody>'+rows.map(row=>'<tr class="rcb-report-row" data-report-search="'+esc((row.name+" "+row.email).toLowerCase())+'"><td><strong>'+esc(row.name)+'</strong><div class="rcb-muted">'+esc(row.email)+'</div></td><td><strong>'+row.percent+'%</strong><div class="rcb-report-meter"><span style="width:'+row.percent+'%"></span></div></td><td>'+row.count+' / '+row.total+'</td><td>'+Math.max(0,row.total-row.count)+'</td><td><details><summary>View</summary><div class="rcb-report-detail"><strong>Completed learning items</strong>'+escList(row.completedNodes)+'<strong>Remaining learning items</strong>'+escList(row.remainingNodes)+'</div></details></td></tr>').join("")+'</tbody></table></div>':'<p class="rcb-muted">No active learners enrolled in this course were found.</p>');
   const search=$("rcb-report-search");
   if(search)search.addEventListener("input",()=>{const q=search.value.trim().toLowerCase();report.querySelectorAll(".rcb-report-row").forEach(row=>{row.hidden=!!q&&!row.dataset.reportSearch.includes(q);});});
  }catch(error){
   report.innerHTML='<strong>Course progress report</strong><p class="rcb-muted">Unable to load report: '+esc(error.message||error)+' — verify this staff account has course-report access and the learner progress migration has been applied.</p><button class="btn" data-rcb-report-refresh>Try again</button>';
  }
 }
 async function renderPerformanceAnalytics(panel){
  if(!staff())return;
  const report=$("rcb-staff-report");if(!report)return;
  report.hidden=false;report.innerHTML='<div class="rcb-muted">Loading learner performance analytics…</div>';
  const schoolId=panel.dataset.rschool,subjectId=panel.dataset.rsubject,client=sb();
  if(!schoolId||!subjectId||!client){report.innerHTML='<p class="rcb-muted">Choose a valid institution and course first.</p>';return;}
  try{
   const [enrolResult,nodeResult]=await Promise.all([
    client.from("academic_learner_subjects").select("learner_id,school_id,subject_id").eq("school_id",schoolId).eq("subject_id",subjectId).limit(3000),
    client.from("course_content_nodes").select("id,parent_id,title,node_type,is_published").eq("school_id",schoolId).eq("subject_id",subjectId).eq("is_published",true).limit(1000)
   ]);
   if(enrolResult.error)throw enrolResult.error;if(nodeResult.error)throw nodeResult.error;
   const enrolments=enrolResult.data||[],nodes=nodeResult.data||[],learnerIds=[...new Set(enrolments.map(x=>x.learner_id).filter(Boolean))];
   const parentIds=new Set(nodes.map(n=>n.parent_id).filter(Boolean)),leaf=nodes.filter(n=>!parentIds.has(n.id));
   if(!leaf.length){report.innerHTML='<strong>Performance analytics</strong><p class="rcb-muted">Publish course learning items before performance tracking can be calculated.</p>';return;}
   const profilesResult=learnerIds.length?await client.from("profiles").select("id,name,email,role,status").eq("school_id",schoolId).in("role",["STUDENT","STUDENT_FREE"]).in("id",learnerIds).limit(3000):{data:[],error:null};
   if(profilesResult.error)throw profilesResult.error;
   const progressResult=await client.from("course_content_progress").select("learner_id,node_id,completed_at").eq("school_id",schoolId).eq("subject_id",subjectId).limit(10000);
   if(progressResult.error)throw progressResult.error;
   const valid=(profilesResult.data||[]).filter(p=>learnerIds.includes(p.id)&&!["INACTIVE","SUSPENDED","DISABLED"].includes(String(p.status||"").toUpperCase()));
   const leafIds=new Set(leaf.map(n=>n.id)),progressByLearner=new Map(),events=[];
   (progressResult.data||[]).forEach(p=>{
    if(!learnerIds.includes(p.learner_id)||!leafIds.has(p.node_id))return;
    if(!progressByLearner.has(p.learner_id))progressByLearner.set(p.learner_id,new Map());
    progressByLearner.get(p.learner_id).set(p.node_id,p.completed_at);
    if(p.completed_at)events.push(p.completed_at);
   });
   const learnerRows=valid.map(p=>{
    const map=progressByLearner.get(p.id)||new Map(),completed=leaf.filter(n=>map.has(n.id)).length,percent=Math.round(completed/leaf.length*100);
    const timestamps=[...map.values()].filter(Boolean).map(t=>new Date(t)).filter(d=>!Number.isNaN(d.getTime())).sort((a,b)=>b-a);
    const latest=timestamps[0]||null,days=latest?Math.floor((Date.now()-latest.getTime())/86400000):null;
    let risk="On track",reason="Progress is above the low-completion threshold";
    if(percent<=20){risk="At risk";reason=completed===0?"No completion records yet":"Very low course completion";}
    else if(percent<50){risk="Needs attention";reason="Course completion is below 50%";}
    let recency="No completion recorded";
    if(latest){recency=days<=14?"Recent completion":days<=30?"No completion in 15–30 days":"No completion in over 30 days";}
    return {id:p.id,name:p.name||p.email||"Learner",email:p.email||"",percent,completed,remaining:leaf.length-completed,latest,days,risk,reason,recency};
   }).sort((a,b)=>a.percent-b.percent||a.name.localeCompare(b.name));
   const totalCompleted=learnerRows.reduce((sum,r)=>sum+r.completed,0),overall=learnerRows.length&&leaf.length?Math.round(totalCompleted/(learnerRows.length*leaf.length)*100):0;
   const atRisk=learnerRows.filter(r=>r.risk==="At risk"),attention=learnerRows.filter(r=>r.risk==="Needs attention");
   const now=new Date(),cutoff=new Date(now);cutoff.setDate(cutoff.getDate()-29);
   const daily=new Map();for(let i=0;i<30;i++){const d=new Date(cutoff);d.setDate(d.getDate()+i);daily.set(d.toISOString().slice(0,10),0);}
   events.forEach(t=>{const d=new Date(t);if(!Number.isNaN(d.getTime())){const key=d.toISOString().slice(0,10);if(daily.has(key))daily.set(key,daily.get(key)+1);}});
   const maxDay=Math.max(1,...daily.values()),bars=[...daily.entries()].map(([date,count])=>{const pct=Math.round(count/maxDay*100),label=new Date(date+"T00:00:00Z").toLocaleDateString(undefined,{month:"short",day:"numeric"});return '<div class="rcb-trend-day" title="'+esc(label)+': '+count+' completion(s)"><span class="rcb-trend-bar" style="height:'+Math.max(3,pct)+'%"></span><small>'+esc(label)+'</small></div>';}).join("");
   const fmtDate=d=>d?d.toLocaleDateString(undefined,{year:"numeric",month:"short",day:"numeric"}):"—";
   const table=learnerRows.map(r=>'<tr><td><strong>'+esc(r.name)+'</strong><div class="rcb-muted">'+esc(r.email)+'</div></td><td>'+r.percent+'% <div class="rcb-report-meter"><span style="width:'+r.percent+'%"></span></div></td><td>'+r.completed+' / '+leaf.length+'</td><td>'+r.remaining+'</td><td><span class="rcb-risk-tag '+(r.risk==="At risk"?"rcb-risk-high":r.risk==="Needs attention"?"rcb-risk-mid":"rcb-risk-low")+'">'+esc(r.risk)+'</span><div class="rcb-muted">'+esc(r.reason)+'</div></td><td>'+esc(fmtDate(r.latest))+'<div class="rcb-muted">'+esc(r.recency)+'</div></td></tr>').join("");
   report.innerHTML='<div class="rcb-report-toolbar"><strong>Performance analytics</strong><span class="rcb-meta">'+learnerRows.length+' learner(s) · '+leaf.length+' learning item(s)</span><button class="btn" data-rcb-analytics-refresh>Refresh</button><button class="btn" data-rcb-report-close>Hide</button></div>'+
    '<div class="rcb-analytics-grid"><div class="rcb-analytics-card"><small>Overall completion</small><strong>'+overall+'%</strong><div class="rcb-report-meter"><span style="width:'+overall+'%"></span></div><p>'+totalCompleted+' completion(s) recorded of '+(learnerRows.length*leaf.length)+' possible</p></div><div class="rcb-analytics-card"><small>At risk · ≤20%</small><strong>'+atRisk.length+'</strong><p>Learners with no or very low completion</p></div><div class="rcb-analytics-card"><small>Needs attention · 21–49%</small><strong>'+attention.length+'</strong><p>Learners below half course completion</p></div><div class="rcb-analytics-card"><small>On track · ≥50%</small><strong>'+learnerRows.filter(r=>r.percent>=50).length+'</strong><p>Learners at or above half completion</p></div></div>'+
    '<section class="rcb-analytics-section"><h4>Course completion trend · last 30 days</h4><div class="rcb-trend-chart">'+bars+'</div><p class="rcb-muted">Daily count of completion events from available completed_at records. Days with no recorded completions show zero.</p></section>'+
    '<section class="rcb-analytics-section"><h4>Learner risk and completion details</h4><div class="rcb-report-toolbar"><input type="search" id="rcb-analytics-search" placeholder="Filter by learner or risk status" aria-label="Search learner analytics"></div><div style="overflow-x:auto"><table class="rcb-report-table"><thead><tr><th>Learner</th><th>Progress</th><th>Completed</th><th>Remaining</th><th>Risk indicator</th><th>Latest completion</th></tr></thead><tbody>'+table+'</tbody></table></div></section>'+
    '<p class="rcb-muted">Risk labels are rule-based course-progress indicators, not diagnoses. “Inactivity” is only a proxy based on the latest recorded completion; the LMS does not currently record all logins or learning activity, so absence of completion data does not prove inactivity. Reports include enrolled, active learner accounts only and are scoped to this institution/course.</p>';
   const search=$("rcb-analytics-search");if(search)search.addEventListener("input",()=>{const q=search.value.trim().toLowerCase();report.querySelectorAll("tbody tr").forEach(row=>row.hidden=!!q&&!row.textContent.toLowerCase().includes(q));});
  }catch(error){report.innerHTML='<strong>Performance analytics</strong><p class="rcb-muted">Unable to load analytics: '+esc(error.message||error)+' — check staff access and whether the course progress migration is applied.</p><button class="btn" data-rcb-analytics-refresh>Try again</button>';}
 }
 function openEditor(panel,nodes,node=null,parentId=""){
  if(!staff())return;
  const modal=document.createElement("div");modal.className="rcb-modal";modal.id="rcbEditorModal";
  const exclude=new Set();if(node){exclude.add(node.id);let frontier=[node.id];while(frontier.length){const next=nodes.filter(x=>frontier.includes(x.parent_id)).map(x=>x.id);next.forEach(id=>exclude.add(id));frontier=next;}}const parentChoices=nodes.filter(x=>!exclude.has(x.id));
  const opts='<option value="">— Top-level item —</option>'+parentChoices.map(x=>'<option value="'+esc(x.id)+'">'+esc(label(x.node_type)+": "+x.title)+'</option>').join("");
  const c=node?.content||{};
  modal.innerHTML='<div class="rcb-box"><h3>'+(node?"Edit course item":"Add course item")+'</h3><form class="rcb-form" id="rcbEditorForm">'+
   '<label>Item type<select name="node_type">'+TYPES.map(t=>'<option value="'+t+'" '+((node?.node_type||"MODULE")===t?"selected":"")+'>'+label(t)+'</option>').join("")+'</select></label>'+
   '<label>Title<input name="title" maxlength="240" required value="'+esc(node?.title||"")+'" placeholder="e.g. Module 1 — Foundations"></label>'+
   '<label>Parent item<select name="parent_id">'+opts+'</select></label>'+
   '<div class="rcb-row"><label>Display order<input name="sort_order" type="number" value="'+esc(node?.sort_order??0)+'"></label><label>Publish status<select name="is_published"><option value="false" '+(!node?.is_published?'selected':'')+'>Draft — staff only</option><option value="true" '+(node?.is_published?'selected':'')+'>Published — enrolled learners</option></select></label></div>'+
   '<label>Short description<input name="description" maxlength="2000" value="'+esc(node?.description||"")+'"></label>'+
   '<label>Notes / learning content<textarea name="body" maxlength="100000" placeholder="Paste or type the notes, instructions or text for this item">'+esc(c.body||"")+'</textarea></label>'+
   '<label>Resource URL (optional)<input name="url" type="url" value="'+esc(c.url||"")+'" placeholder="https://…"></label>'+
   '<div class="rcb-muted">Use the resource URL for videos, PDFs, files, external materials or learning tools. Upload integration is handled through the LMS resource library.</div>'+
   '<div class="rcb-actions"><button class="btn primary" type="submit">Save</button><button class="btn" type="button" data-rcb-close>Cancel</button></div></form></div>';
  modal.dataset.editId=node?.id||"";const select=modal.querySelector('[name="parent_id"]');if(parentId)select.value=parentId;else if(node?.parent_id)select.value=node.parent_id;
  document.body.appendChild(modal);
 }
 function closeEditor(){document.getElementById("rcbEditorModal")?.remove();}
 async function refresh(panel){await load(panel,panel.dataset.rschool,panel.dataset.rsubject,panel.dataset.rlevel,panel.dataset.rclass,panel.dataset.rname);}
 function showError(err){window.toast?.(err?.message||"Course structure update failed.","err");}
 document.addEventListener("click",async e=>{
  if(e.target.closest?.("[data-rcb-close]")){closeEditor();return;}
  const panel=e.target.closest?.("#rcb-course-panel");if(!panel)return;
  try{
   const reportButton=e.target.closest("[data-rcb-report]");if(reportButton){await renderStaffProgressReport(panel);return;}
   const analyticsButton=e.target.closest("[data-rcb-analytics]");if(analyticsButton){await renderPerformanceAnalytics(panel);return;}
   const analyticsRefresh=e.target.closest("[data-rcb-analytics-refresh]");if(analyticsRefresh){await renderPerformanceAnalytics(panel);return;}
   const reportRefresh=e.target.closest("[data-rcb-report-refresh]");if(reportRefresh){await renderStaffProgressReport(panel);return;}
   const reportClose=e.target.closest("[data-rcb-report-close]");if(reportClose){const report=$("rcb-staff-report");if(report)report.hidden=true;return;}
   const add=e.target.closest("[data-rcb-add]");if(add){const nodes=(await sb().from("course_content_nodes").select("*").eq("school_id",panel.dataset.rschool).eq("subject_id",panel.dataset.rsubject)).data||[];openEditor(panel,nodes,null,add.dataset.rcbAdd);return;}
   if(e.target.closest("[data-rcb-close]")){closeEditor();return;}
   const edit=e.target.closest("[data-rcb-edit]");if(edit){const {data,error}=await sb().from("course_content_nodes").select("*").eq("id",edit.dataset.rcbEdit).single();if(error)throw error;const nodes=(await sb().from("course_content_nodes").select("*").eq("school_id",panel.dataset.rschool).eq("subject_id",panel.dataset.rsubject)).data||[];openEditor(panel,nodes,data);return;}
   const progressButton=e.target.closest("[data-rcb-progress]");if(progressButton){
    progressButton.disabled=true;
    try{
     const nodeId=progressButton.dataset.rcbProgress,learnerId=state().profile?.id;
     if(!learnerId)throw new Error("Learner account is not available.");
     const isCompleted=progressButton.textContent.includes("Completed");
     if(isCompleted){const {error}=await sb().from("course_content_progress").delete().eq("node_id",nodeId).eq("learner_id",learnerId).eq("school_id",panel.dataset.rschool).eq("subject_id",panel.dataset.rsubject);if(error)throw error;}
     else {const {error}=await sb().from("course_content_progress").insert({school_id:panel.dataset.rschool,subject_id:panel.dataset.rsubject,node_id:nodeId,learner_id:learnerId});if(error)throw error;}
     await refresh(panel);
    }catch(error){progressButton.disabled=false;throw error;}
    return;
   }
   const del=e.target.closest("[data-rcb-delete]");if(del){if(!confirm("Delete this item and all nested children? This cannot be undone."))return;const {error}=await sb().from("course_content_nodes").delete().eq("id",del.dataset.rcbDelete);if(error)throw error;await refresh(panel);return;}
   const pub=e.target.closest("[data-rcb-publish]");if(pub){const {data,error}=await sb().from("course_content_nodes").select("is_published").eq("id",pub.dataset.rcbPublish).single();if(error)throw error;const {error:updateError}=await sb().from("course_content_nodes").update({is_published:!data.is_published,updated_by:state().profile.id}).eq("id",pub.dataset.rcbPublish);if(updateError)throw updateError;await refresh(panel);}
  }catch(err){showError(err);}
 });
 document.addEventListener("submit",async e=>{
  if(e.target?.id!=="rcbEditorForm")return;e.preventDefault();const form=e.target,panel=$("rcb-course-panel");if(!panel)return;
  const modal=$("#rcbEditorModal");const editingId=modal?.dataset.editId||"";const f=new FormData(form);
  const node={school_id:panel.dataset.rschool,subject_id:panel.dataset.rsubject,parent_id:f.get("parent_id")||null,node_type:f.get("node_type"),title:String(f.get("title")||"").trim(),description:String(f.get("description")||""),content:{body:String(f.get("body")||""),url:String(f.get("url")||"").trim()},sort_order:Number(f.get("sort_order")||0),is_published:f.get("is_published")==="true",updated_by:state().profile.id};
  if(!node.title)return;
  try{
   if(editingId){const {error}=await sb().from("course_content_nodes").update(node).eq("id",editingId);if(error)throw error;}
   else {node.created_by=state().profile.id;const {error}=await sb().from("course_content_nodes").insert(node);if(error)throw error;}
   closeEditor();await refresh(panel);window.toast?.("Course content saved.","success");
  }catch(err){showError(err);}
 });
 window.renderRecursiveCourseBuilder=async(panel,schoolId,subjectId,level,cls,subject)=>{style();panel.id="rcb-course-panel";await load(panel,schoolId,subjectId,level,cls,subject);};
})();
