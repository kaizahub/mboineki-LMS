(() => {
"use strict";
const getApp=()=>window.MboinekiLMS, getProfile=()=>getApp()?.state?.profile, getClient=()=>getApp()?.sb;
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const money=(n,c)=>{try{return new Intl.NumberFormat(undefined,{style:"currency",currency:c}).format(Number(n))}catch{return c+" "+n}};
async function api(action,payload={}){
  const client=getClient();
  if(!client)throw Error("The Supabase client is not ready. Reload the LMS and try again.");

  let result;
  try{
    result=await client.functions.invoke("subscription-service",{body:{action,...payload}});
  }catch(error){
    console.error("Subscription service transport failure:",{action,message:error?.message||String(error)});
    throw Error("The subscription service could not be reached. Check your connection and retry.");
  }

  const {data,error}=result||{};
  if(error){
    let status=Number(error?.context?.status)||0;
    let details=null;
    const context=error?.context;
    if(context&&typeof context.clone==="function"){
      const response=context.clone();
      status=status||response.status||0;
      try{
        const raw=await response.text();
        if(raw){
          try{details=JSON.parse(raw);}
          catch{details=raw;}
        }
      }catch{details=null;}
    }
    const serverMessage=typeof details==="string"
      ? details
      : details?.error||details?.message||details?.details;
    const message=serverMessage||error.message||"Subscription request failed";
    console.error("Subscription service rejected the request:",{action,status,message,details});
    throw Error(message+(status?" (HTTP "+status+")":""));
  }
  if(data?.error){
    console.error("Subscription service application error:",{action,error:data.error,details:data.details});
    throw Error(data.error+(data.details?" — "+String(data.details):""));
  }
  return data||{};
}
function injectStyle(){if(document.getElementById("mblBillingStyle"))return;const s=document.createElement("style");s.id="mblBillingStyle";s.textContent="#mblBillingOverlay{position:fixed;z-index:10020;inset:0;background:#07101cdd;display:flex;align-items:center;justify-content:center;padding:12px}#mblBillingOverlay section{background:var(--surface,#fff);color:var(--text,#18283c);border-radius:16px;width:min(1100px,100%);max-height:95vh;overflow:auto;padding:18px}#mblBillingOverlay .bill-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:12px}#mblBillingOverlay .bill-card{border:1px solid var(--line,#d9e0e8);border-radius:12px;padding:14px}#mblBillingOverlay input,#mblBillingOverlay select,#mblBillingOverlay textarea{width:100%;padding:9px;border:1px solid #cbd5e1;border-radius:8px;margin:4px 0 10px;color:#18283c;background:white}#mblBillingOverlay label{display:block;font-size:13px}#mblBillingOverlay .bill-row{display:flex;gap:10px;flex-wrap:wrap}#mblBillingOverlay .bill-row label{flex:1;min-width:160px}#mblBillingOverlay .bill-price{font-size:23px;font-weight:800;margin:10px 0}#mblBillingOverlay .bill-muted{font-size:13px;opacity:.75}#mblBillingOverlay .bill-msg{padding:10px;background:#e6f7ee;border-radius:8px;margin:10px 0}#mblBillingOverlay .bill-error{padding:10px;background:#fff0ed;color:#8b2a1c;border-radius:8px;margin:10px 0}#mblBillingOverlay .bill-planrow{padding:10px;border-bottom:1px solid #ddd;display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap}#mblBillingOverlay .bill-feature-selector{display:grid;gap:12px;margin:8px 0 16px}#mblBillingOverlay .bill-feature-group{border:1px solid #d8dee8;border-radius:10px;padding:10px 12px;margin:0}#mblBillingOverlay .bill-feature-group legend{font-weight:700;padding:0 6px}#mblBillingOverlay .bill-feature-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:8px}#mblBillingOverlay .bill-feature-option{display:flex;align-items:flex-start;gap:9px;border:1px solid #e2e8f0;border-radius:8px;padding:9px;margin:0;cursor:pointer}#mblBillingOverlay .bill-feature-option input{width:auto;margin:3px 0 0;flex:0 0 auto}#mblBillingOverlay .bill-feature-option span{display:grid;gap:3px}#mblBillingOverlay .bill-feature-option small{font-size:12px;opacity:.72}#mblBillingOverlay .bill-feature-heading{display:flex;gap:8px;flex-direction:column;margin:12px 0 4px}#mblBillingOverlay .bill-feature-list{list-style:none;padding:0;margin:10px 0;display:grid;gap:6px}#mblBillingOverlay .bill-feature-list li{display:flex;gap:8px;align-items:flex-start;font-size:13px}#mblBillingOverlay .bill-feature-list li span{color:#059669;font-weight:900}#mblBillingOverlay .bill-planrow .bill-feature-list{grid-template-columns:repeat(auto-fit,minmax(180px,1fr));margin:8px 0}#mblBillingOverlay .bill-admin-actions{display:flex;gap:6px;flex-wrap:wrap;align-items:center}";document.head.appendChild(s)}
function modal(title){injectStyle();let ov=document.getElementById("mblBillingOverlay");if(ov)ov.remove();ov=document.createElement("div");ov.id="mblBillingOverlay";ov.innerHTML="<section><header style='display:flex;justify-content:space-between;gap:10px;align-items:center'><div><h2 style='margin:0'>"+esc(title)+"</h2><small>Powered by PesaJet Mobile Money</small></div><button class='btn' id='billClose'>Close</button></header><div id='billContent'></div></section>";document.body.appendChild(ov);ov.querySelector("#billClose").onclick=()=>ov.remove();ov.addEventListener("click",e=>{if(e.target===ov)ov.remove()});return ov.querySelector("#billContent")}
async function customerPortal(){if(!getClient()||!getProfile())return;const body=modal("Plans & Billing");body.innerHTML="Loading plans and subscription history…";try{const pair=await Promise.all([api("list_plans"),api("my_subscriptions")]);const result=pair[0],mine=pair[1],learners=result.plans.filter(p=>p.plan_type==="individual"&&p.plan_audience==="learner"),teachers=result.plans.filter(p=>p.plan_type==="individual"&&p.plan_audience==="teacher_tutor"),biz=result.plans.filter(p=>p.plan_type==="business"&&p.plan_audience==="institution_business");body.innerHTML="<div id='billMessage'></div><h2>Learner plans</h2><p class='bill-muted'>Personal plans for students and learners.</p><div class='bill-grid' id='billLearners'></div><h2>Teacher & tutor plans</h2><p class='bill-muted'>Professional plans for teachers, tutors and educators.</p><div class='bill-grid' id='billTeachers'></div><h2>Teams, institutions & businesses</h2><p class='bill-muted'>Multi-seat plans for schools, organisations and businesses.</p><div class='bill-grid' id='billBusiness'></div><h2>Your subscriptions</h2><div id='billSubs'></div><h2>Payment history</h2><div id='billPayments'></div>";function cards(items,selector,type){const host=body.querySelector(selector);host.innerHTML=items.map(p=>"<article class='bill-card'><h3>"+esc(p.plan_name)+"</h3><div class='bill-muted'>"+esc(p.billing_cycle)+" · "+esc(p.currency)+"</div><div class='bill-price'>"+money(p.price,p.currency)+"</div><p>"+esc(p.description||"")+"</p><div class='bill-muted'>"+(type==="business"?p.included_seats+" seats included · extra seat "+money(p.extra_seat_price,p.currency):"Single personal account")+"</div><div class='bill-plan-features'>"+renderCustomerPlanFeatures(p.feature_keys||[])+"</div><button class='btn primary' data-pid='"+esc(p.id)+"'>Select plan</button></article>").join("")||"<p>No published plans.</p>";host.querySelectorAll("[data-pid]").forEach(b=>b.onclick=()=>checkoutForm(body,items.find(p=>p.id===b.dataset.pid),type))}cards(learners,"#billLearners","individual");cards(teachers,"#billTeachers","individual");cards(biz,"#billBusiness","business");const subscriptions=[...(mine.individual||[]),...(mine.businessSubscriptions||[])];body.querySelector("#billSubs").innerHTML=subscriptions.length?subscriptions.map(s=>"<div class='bill-planrow'><div><strong>"+esc(s.subscription_plans?.plan_name||"Plan")+"</strong><div class='bill-muted'>"+esc(s.status)+" · "+esc(s.currency)+" · seats "+esc(s.seat_count)+" · "+(s.period_end?"ends "+new Date(s.period_end).toLocaleDateString():"awaiting activation")+"</div></div><strong>"+money(s.total_amount,s.currency)+"</strong></div>").join(""):"<p>No subscriptions yet.</p>";body.querySelector("#billPayments").innerHTML=(mine.payments||[]).length?mine.payments.map(p=>"<div class='bill-planrow'><div><strong>"+esc(p.reference)+"</strong><div class='bill-muted'>"+esc(p.status)+" · "+(p.created_at?new Date(p.created_at).toLocaleString():"")+"</div></div><strong>"+money(p.amount,p.currency)+"</strong></div>").join(""):"<p>No payments recorded.</p>"}catch(e){body.innerHTML="<div class='bill-error'>"+esc(e.message)+"</div>"}}function checkoutForm(body,plan,type){const old=body.querySelector("#billCheckout");if(old)old.remove();const f=document.createElement("form");f.id="billCheckout";f.className="bill-card";f.style.marginTop="16px";f.innerHTML="<h2>Checkout — "+esc(plan.plan_name)+"</h2><p>Price: <strong>"+money(plan.price,plan.currency)+"</strong> per "+esc(plan.billing_cycle)+"</p>"+(type==="business"?"<label>Business or team name<input name='org' required maxlength='120'></label><label>Seats (minimum "+plan.included_seats+")<input name='seats' type='number' min='"+plan.included_seats+"' max='10000' value='"+plan.included_seats+"' required></label>":"")+(plan.price>0?"<label>Mobile money phone<input name='phone' placeholder='0772123456 or +256772123456' required></label><label>Network<select name='provider'><option value='mtn'>MTN MoMo</option><option value='airtel'>Airtel Money</option></select></label>":"")+"<div id='billCheckoutNotice'></div><button class='btn primary' type='submit'>"+(plan.price>0?"Pay via PesaJet":"Activate plan")+"</button> <button class='btn' type='button' id='billCancel'>Cancel</button>";body.appendChild(f);if(type==="business"){const seatsField=f.querySelector("[name=seats]"),preview=document.createElement("div");preview.id="billSeatPreview";preview.className="bill-msg";f.querySelector("#billCheckoutNotice").before(preview);const refreshTotal=()=>{const count=Math.max(plan.included_seats,Number(seatsField.value||plan.included_seats)),extras=Math.max(0,count-plan.included_seats),total=Number(plan.price)+extras*Number(plan.extra_seat_price);preview.textContent="Total due: "+money(total,plan.currency)+" ("+extras+" additional seat"+(extras===1?"":"s")+")"};seatsField.addEventListener("input",refreshTotal);refreshTotal();}f.querySelector("#billCancel").onclick=()=>f.remove();f.onsubmit=async e=>{e.preventDefault();const b=f.querySelector("button[type=submit]"),notice=f.querySelector("#billCheckoutNotice");b.disabled=true;b.textContent="Sending payment request…";try{const data={plan_id:plan.id,subscriber_type:type};if(plan.price>0){data.phone_number=f.phone.value;data.mobile_provider=f.provider.value;}if(type==="business"){data.organization_name=f.org.value;data.seat_count=Number(f.seats.value)}const result=await api("checkout",data);notice.innerHTML="<div class='bill-msg'>"+esc(result.message||"Payment initiated.")+(result.payment?"<br>Payment reference: "+esc(result.payment.reference):"")+"</div>"+(result.payment?"<button type='button' class='btn' id='billStatusCheck'>Check status</button>":"");b.textContent="Request sent";if(result.payment){const check=notice.querySelector("#billStatusCheck");check.onclick=async()=>{check.disabled=true;check.textContent="Checking…";try{const status=await api("poll_payment",{payment_id:result.payment.id});check.textContent="Status: "+status.status;notice.insertAdjacentHTML("beforeend","<div class='bill-msg'>"+esc(status.status)+(status.settled?" — subscription activated":" — waiting for payment confirmation")+"</div>");if(!status.settled)check.disabled=false}catch(err){notice.insertAdjacentHTML("beforeend","<div class='bill-error'>"+esc(err.message)+"</div>");check.disabled=false;check.textContent="Check status"}}} }catch(err){notice.innerHTML="<div class='bill-error'>"+esc(err.message)+"</div>";b.disabled=false;b.textContent="Try again"}}}
const PLAN_FEATURE_GROUPS=[
 {name:'Core learning experience',items:[
  ['learner_dashboard','Learner dashboard','Personal learning workspace, progress overview and learning activity.'],
  ['institution_dashboard','Institution dashboard','School-level overview, performance indicators, activity and management shortcuts.'],
  ['curriculum_browser','Curriculum browser','Browse education levels, programmes, classes, subjects and curriculum structures.'],
  ['course_content_explorer','Course content explorer','Explore structured courses, programmes, departments, study levels and lesson content.'],
  ['lesson_library','Lesson library','Access published lessons and learning content.'],
  ['premium_lessons','Premium lessons','Access premium, restricted or paid lesson content when granted.'],
  ['lesson_creation','Lesson creation','Create and publish lessons with learning content and resources.'],
  ['lesson_management','Lesson management','Edit, organise, publish and manage existing lessons.'],
  ['curriculum_management','Curriculum management','Manage education levels, programmes, classes, subjects and curriculum structures.'],
  ['subject_hierarchy','Subject hierarchy','Organise subjects, topics, subtopics and linked curriculum content.'],
  ['learning_experience','Learning Experience workspace','Use the school-scoped learning activity, collaboration and academic events workspace.'],
  ['learner_progress_tracking','Learner progress tracking','Track activity completion, submissions, feedback and learner progress.']
 ]},
 {name:'Institution and school management',items:[
  ['learner_management','Learner management','Manage learner profiles, enrolment, learner records and school membership.'],
  ['staff_management','Staff management','Manage teachers, tutors and other staff accounts.'],
  ['class_management','Class management','Create and manage classes and class membership.'],
  ['subject_management','Subject management','Organise subjects, class allocations and academic assignments.'],
  ['school_account_management','School account administration','Create and manage school user accounts and account status within the institution.'],
  ['role_permissions','Roles and permissions','Configure authorised staff capabilities and role-based access within the school.'],
  ['attendance_management','Attendance management','Record and monitor learner attendance.'],
  ['institution_profile','Institution profile and branding','Manage school profile information, identity and uploaded school logo.'],
  ['institution_website_cms','Institution website and pages','Create, edit, publish and manage public institution website pages and page content.'],
  ['institution_public_pages','Public institution pages','Publish institution information pages for public visitors.'],
  ['school_dashboard_customisation','School dashboard customisation','Configure the school dashboard, welcome content and institutional shortcuts.'],
  ['institutional_audit_activity','Institution activity and audit history','Review available management activity and administrative audit records.']
 ]},
 {name:'Academic administration and curriculum delivery',items:[
  ['academic_centre','Academic Centre','Access academic records, academic programmes, resources and institutional workflows.'],
  ['academic_calendar','Academic calendar and terms','Create, publish, receive and manage academic terms and calendar information.'],
  ['academic_weeks','Academic weeks and weekly learning','Organise academic terms into weeks and manage weekly learning activities.'],
  ['weekly_learning_content','Weekly learning content','Create and manage structured weekly learning items and resources.'],
  ['academic_checklist_studio','Academic Checklist Studio','Create, edit and manage academic checklists, observation records and scoring documents.'],
  ['checklist_templates','Checklist and assessment templates','Create, save, load and reuse checklist and assessment templates.'],
  ['checklist_scoring','Checklist scoring and grade rules','Score indicators, apply grade rules and calculate learner results.'],
  ['checklist_class_analysis','Checklist class analysis','Analyse class performance, compare learner scores and identify areas for improvement.'],
  ['checklist_reports_printing','Checklist reports and printing','Generate, print and export learner reports and class summary documents.'],
  ['academic_subject_registration','Academic subject registration','Register subjects and maintain subject-related academic records.']
 ]},
 {name:'Assessment, grading and reporting',items:[
  ['assignment_management','Assignments','Create, distribute and manage assignments and learner submissions.'],
  ['assessment_management','Assessments and examinations','Create and manage assessments, examinations and assessment schedules.'],
  ['online_assessment_delivery','Online assessment delivery','Deliver online assessments and allow learners to submit attempts.'],
  ['question_authoring','Assessment question authoring','Create and manage assessment questions and answer options.'],
  ['marks_management','Marks and results','Record, calculate and manage learner marks and subject results.'],
  ['assessment_rubrics','Assessment rubrics','Create and use structured marking guides and criterion-based rubrics.'],
  ['assessment_grading','Assessment grading','Review learner attempts, award marks and provide assessment grades.'],
  ['grade_scales','Grade scales and grading rules','Configure grade scales, grading thresholds and result interpretation.'],
  ['academic_analytics','Academic analytics','Analyse learner, subject and class performance and identify trends.'],
  ['learner_reports','Learner reports','Generate individual learner reports and academic performance summaries.'],
  ['institutional_reports','Institutional reports','Generate institution-level academic and performance reports.'],
  ['results_export','Results export','Export available academic records, marks and class results.'],
  ['academic_documents','Academic documents and report generation','Generate and manage supported academic documents and result summaries.'],
  ['report_signatures','Report signatures and signatories','Configure signatories and apply supported signatures to academic documents.'],
  ['assessment_resource_uploads','Assessment resource uploads','Attach and manage learning and assessment resources.']
 ]},
 {name:'Virtual classroom and collaboration',items:[
  ['live_studio','Live Studio','Access the virtual classroom for live teaching and learning sessions.'],
  ['classroom_camera','Classroom camera','Enable camera participation in live sessions.'],
  ['classroom_microphone','Classroom microphone','Enable microphone participation and audio communication in live sessions.'],
  ['classroom_audio_controls','Classroom audio controls','Manage speaker output, participant audio and available volume controls.'],
  ['screen_sharing','Screen sharing','Share screens with participants during live sessions.'],
  ['classroom_chat','Classroom chat','Send and receive realtime classroom messages.'],
  ['interactive_whiteboard','Interactive whiteboard','Use the collaborative classroom whiteboard with drawing and annotation tools.'],
  ['whiteboard_graphing','Whiteboard graphing','Plot mathematical graphs and use graph-related whiteboard tools.'],
  ['whiteboard_document_editor','Collaborative document editor','Use the shared rich-text/document editing surface in supported classroom sessions.'],
  ['classroom_resource_sharing','Classroom resource sharing','Upload and present supported documents and media to classroom participants.'],
  ['classroom_map_sharing','Classroom map and location sharing','Search, display and synchronise map locations during supported classroom sessions.'],
  ['classroom_participant_management','Classroom participant management','View participants and use available room moderation and learner assignment controls.']
 ]},
 {name:'Learning resources, libraries and specialist spaces',items:[
  ['learning_resources','Learning resources','Upload, organise, review and share school learning materials.'],
  ['digital_library','Digital library','Access and manage digital library resources and collections.'],
  ['school_learning_hubs','School Learning Hubs','Access school learning hubs and shared institutional learning spaces.'],
  ['global_learning_spaces','Global learning spaces','Use centrally managed learning spaces made available to the institution.'],
  ['local_learning_spaces','Local learning spaces','Create and manage institution-specific learning spaces.'],
  ['digital_laboratories','Digital laboratories','Access authorised digital laboratories, including specialist subject laboratories.'],
  ['department_spaces','Departments and learning spaces','Access authorised departments, studios and other learning spaces.'],
  ['learning_resource_uploads','Learning resource uploads','Upload files and supporting resources to authorised school spaces.'],
  ['learning_resource_links','Learning resource links','Add and share external learning-resource links.'],
  ['resource_review_moderation','Resource review and moderation','Review, approve or manage submitted learning resources and links.'],
  ['media_uploads','Media uploads','Upload and use supported image, audio, video and document media.'],
  ['academic_studio','Academic Studio','Access the Academic Studio workspace and its available academic tools.'],
  ['graphing_tools','Graphing tools','Use graph plotting and related mathematical/scientific tools.'],
  ['geometry_tools','Geometry tools','Use geometry and construction tools.']
 ]},
 {name:'Learning activities and learner collaboration',items:[
  ['activity_pages','Learning activity pages','Create and publish structured learning pages and written content.'],
  ['activity_files_links','Learning files and links','Share downloadable files and external links as learning activities.'],
  ['activity_video_audio','Video and audio activities','Use video and audio as learning activity content.'],
  ['learning_assignments','Learning Experience assignments','Distribute activities, receive learner submissions and review work.'],
  ['learning_quizzes','Learning quizzes','Use supported objective-question and quiz activity workflows.'],
  ['learning_discussions','Discussion forums','Create discussion topics and allow learners to post replies.'],
  ['learning_peer_review','Peer review and feedback','Allow learners to provide structured peer feedback where enabled.'],
  ['learning_calendar_events','Academic events calendar','Create and view school academic calendar events.'],
  ['learning_completion_tracking','Activity completion tracking','Track learner activity completion and submission status.'],
  ['learning_rubrics_feedback','Activity rubrics and feedback','Use activity rubrics and provide educator feedback on submissions.'],
  ['learning_glossary_choices','Glossary and choice activities','Use glossary and choice activity types in the learning activity catalogue.'],
  ['learning_database_wiki_workshop','Database, wiki and workshop activity types','Create activities using the available database, wiki and workshop classifications; specialist engines may have separate rollout status.'],
  ['learning_scorm_external_tools','SCORM and external-tool activity types','Classify SCORM and external-tool activities; full specialist execution or LTI integration is not implied.']
 ]},
 {name:'Communication, notifications and platform tools',items:[
  ['in_app_notifications','In-app notifications','Receive persistent in-app notifications and updates.'],
  ['notification_composer','Notification management','Compose and send available platform or school notifications to permitted recipients.'],
  ['profile_settings','Personal profile','View and manage available account profile information.'],
  ['password_management','Password management','Use supported account password and recovery workflows.'],
  ['platform_sharing','Share platform link','Share the institution learning platform link with users.']
 ]}
];
function renderPlanFeatureSelector(selected=[]){
 const host=document.getElementById('billPlanFeatureSelector');if(!host)return;
 const chosen=new Set((Array.isArray(selected)?selected:[]).map(x=>String(x)));
 const known=new Set(PLAN_FEATURE_GROUPS.flatMap(g=>g.items.map(x=>x[0])));
 const groups=PLAN_FEATURE_GROUPS.slice();
 const legacy=[...chosen].filter(k=>!known.has(k)).map(k=>[k,k.replace(/[_-]+/g,' ').replace(/\b\w/g,x=>x.toUpperCase()),'Previously saved feature; retained for compatibility.']);
 if(legacy.length)groups.push({name:'Other saved features (legacy)',items:legacy});
 host.innerHTML=groups.map(g=>'<fieldset class="bill-feature-group"><legend>'+esc(g.name)+'</legend><div class="bill-feature-grid">'+g.items.map(([key,label,description])=>'<label class="bill-feature-option"><input type="checkbox" name="planFeature" value="'+esc(key)+'" '+(chosen.has(key)?'checked':'')+'><span><strong>'+esc(label)+'</strong><small>'+esc(description)+'</small></span></label>').join('')+'</div></fieldset>').join('');
}
function selectedPlanFeatures(){return [...document.querySelectorAll('#billPlanFeatureSelector input[name="planFeature"]:checked')].map(x=>x.value)}
function planFeatureMap(){const map=new Map();PLAN_FEATURE_GROUPS.forEach(g=>g.items.forEach(([key,label,description])=>map.set(key,{label,description,group:g.name})));return map}
function renderCustomerPlanFeatures(keys=[]){const map=planFeatureMap(),items=[...new Set((Array.isArray(keys)?keys:[]).map(String))];if(!items.length)return "<p class='bill-muted'>No additional features included.</p>";return "<ul class='bill-feature-list'>"+items.map(key=>{const item=map.get(key);const label=item?.label||key.replace(/[_-]+/g," ").replace(/\\b\\w/g,x=>x.toUpperCase());return "<li><span aria-hidden='true'>✓</span> "+esc(label)+"</li>"}).join("")+"</ul>"}
async function adminPanel(){if(String(getProfile()?.platform_role||"").toUpperCase()!=="MASTER_SUPER_ADMIN")return;const body=modal("Master Super Admin — Global Subscription Plans");body.innerHTML="<div id='billAdminMsg'></div><div class='notice'>Changes made here apply globally to the Mboineki LMS subscription catalogue. Only published plans are visible to customers. Unpublishing stops new purchases without deleting subscription history.</div><h3>Create or edit plan</h3><form id='billPlanForm'><input name='id' type='hidden'><div class='bill-row'><label>Plan name<input name='name' required maxlength='100'></label><label>Unique plan key<input name='key' required maxlength='80' placeholder='e.g. learner-monthly'></label></div><div class='bill-row'><label>Plan type<select name='type'><option value='individual'>Individual</option><option value='business'>Teams / Institution / Business</option></select></label><label>Plan audience<select name='audience'><option value='learner'>Learner</option><option value='teacher_tutor'>Teacher / Tutor</option><option value='institution_business'>Teams / Institution / Business</option></select></label><label>Billing cycle<select name='cycle'><option value='monthly'>Monthly</option><option value='annual'>Annual</option></select></label><label>Currency code<input name='currency' value='UGX' minlength='3' maxlength='3' required></label></div><div class='bill-row'><label>Price<input name='price' type='number' min='0' step='0.01' required></label><label>Included seats<input name='seats' type='number' min='1' value='1' required></label><label>Extra seat price<input name='extra' type='number' min='0' step='0.01' value='0'></label></div><div class='bill-row'><label>Learner limit (optional)<input name='learners' type='number' min='0'></label><label>Staff limit (optional)<input name='staff' type='number' min='0'></label></div><label>Description<textarea name='desc' maxlength='1000'></textarea></label><div class='bill-feature-heading'><strong>Plan features</strong><span class='bill-muted'>Tick every LMS feature included in this plan. Customers will see readable feature names.</span></div><div id='billPlanFeatureSelector' class='bill-feature-selector'></div><label><input name='published' type='checkbox'> Publish globally</label><div class='bill-row'><button class='btn primary' type='submit'>Save plan</button><button type='button' class='btn' id='billClear'>New plan</button></div></form><h3>Global plan catalogue</h3><div id='billPlanList'>Loading…</div>";
const form=body.querySelector("#billPlanForm"),msg=body.querySelector("#billAdminMsg"),field=n=>form.elements.namedItem(n);
const clear=()=>{form.reset();field("id").value="";field("currency").value="UGX";field("seats").value=1;field("extra").value=0;field("extra").disabled=true;field("audience").disabled=false;renderPlanFeatureSelector([]);form.scrollIntoView({behavior:"smooth",block:"start"})};
body.querySelector("#billClear").onclick=clear;
field("type").onchange=()=>{if(field("type").value==="individual"){field("audience").disabled=false;if(!["learner","teacher_tutor"].includes(field("audience").value))field("audience").value="learner";field("seats").value=1;field("extra").value=0;field("extra").disabled=true}else{field("audience").value="institution_business";field("audience").disabled=true;field("seats").value=5;field("extra").disabled=false}};
field("audience").onchange=()=>{if(field("type").value==="business")field("audience").value="institution_business"};
clear();
form.onsubmit=async e=>{e.preventDefault();const submit=form.querySelector("button[type=submit]");submit.disabled=true;const p={id:field("id").value||undefined,plan_name:field("name").value.trim(),plan_key:field("key").value.trim(),plan_type:field("type").value,plan_audience:field("type").value==="business"?"institution_business":field("audience").value,billing_cycle:field("cycle").value,currency:field("currency").value.toUpperCase(),price:Number(field("price").value),included_seats:Number(field("seats").value),extra_seat_price:Number(field("extra").value||0),learner_limit:field("learners").value||null,staff_limit:field("staff").value||null,description:field("desc").value,feature_keys:selectedPlanFeatures(),is_published:field("published").checked};try{await api("save_plan",{plan:p});msg.innerHTML="<div class='bill-msg'>Plan saved. Global catalogue updated.</div>";clear();await load()}catch(err){msg.innerHTML="<div class='bill-error'>"+esc(err.message)+"</div>"}finally{submit.disabled=false}};
function fill(p,{duplicate=false}={}){field("id").value=duplicate?"":p.id;field("name").value=duplicate?p.plan_name+" (Copy)":p.plan_name;field("key").value=duplicate?p.plan_key+"-copy":p.plan_key;field("type").value=p.plan_type;field("audience").value=p.plan_audience||(p.plan_type==="business"?"institution_business":"learner");field("cycle").value=p.billing_cycle;field("currency").value=p.currency;field("price").value=p.price;field("seats").value=p.included_seats;field("extra").value=p.extra_seat_price;field("learners").value=p.learner_limit??"";field("staff").value=p.staff_limit??"";field("desc").value=p.description||"";renderPlanFeatureSelector(p.feature_keys||[]);field("published").checked=duplicate?false:p.is_published;field("type").dispatchEvent(new Event("change"));field("audience").value=p.plan_audience||(p.plan_type==="business"?"institution_business":"learner");field("seats").value=p.included_seats;field("extra").value=p.extra_seat_price;field("extra").disabled=p.plan_type==="individual";form.scrollIntoView({behavior:"smooth",block:"start"});msg.innerHTML=duplicate?"<div class='bill-msg'>Copy prepared. Give it a unique plan key before saving.</div>":""}
async function load(){try{const data=await api("admin_list_plans"),host=body.querySelector("#billPlanList");const plans=Array.isArray(data.plans)?data.plans:[];host.innerHTML=plans.map(p=>"<div class='bill-planrow'><div style='min-width:260px;flex:1'><b>"+esc(p.plan_name)+" · "+esc(p.plan_type)+" · "+esc(p.plan_audience||"")+"</b><div class='bill-muted'>Key: "+esc(p.plan_key)+" · "+esc(p.billing_cycle)+" · "+money(p.price,p.currency)+" · seats "+p.included_seats+" · "+(p.is_published?"Published globally":"Unpublished")+"</div><div class='bill-feature-list'>"+renderCustomerPlanFeatures(p.feature_keys||[])+"</div></div><div class='bill-admin-actions'><button class='btn' data-edit='"+esc(p.id)+"'>Edit</button><button class='btn' data-duplicate='"+esc(p.id)+"'>Duplicate</button><button class='btn' data-pub='"+esc(p.id)+"'>"+(p.is_published?"Unpublish":"Publish globally")+"</button><button class='btn danger' data-delete='"+esc(p.id)+"'>Delete</button></div></div>").join("")||"<p>No plans yet. Create the first global subscription plan above.</p>";host.querySelectorAll("[data-edit]").forEach(b=>b.onclick=()=>fill(plans.find(x=>x.id===b.dataset.edit)));host.querySelectorAll("[data-duplicate]").forEach(b=>b.onclick=()=>fill(plans.find(x=>x.id===b.dataset.duplicate),{duplicate:true}));host.querySelectorAll("[data-pub]").forEach(b=>b.onclick=async()=>{const p=plans.find(x=>x.id===b.dataset.pub);b.disabled=true;try{await api("toggle_plan",{plan_id:p.id,is_published:!p.is_published});await load();msg.innerHTML="<div class='bill-msg'>Publication status updated globally.</div>"}catch(e){msg.innerHTML="<div class='bill-error'>"+esc(e.message)+"</div>";b.disabled=false}});host.querySelectorAll("[data-delete]").forEach(b=>b.onclick=async()=>{const p=plans.find(x=>x.id===b.dataset.delete);if(!confirm("Permanently delete '"+p.plan_name+"'? Plans with subscription/payment history cannot be deleted; unpublish them instead."))return;b.disabled=true;try{await api("delete_plan",{plan_id:p.id});msg.innerHTML="<div class='bill-msg'>Plan deleted.</div>";await load()}catch(e){msg.innerHTML="<div class='bill-error'>"+esc(e.message)+"</div>";b.disabled=false}})}catch(err){body.querySelector("#billPlanList").innerHTML="<div class='bill-error'>"+esc(err.message)+"</div>"}}load()}

function mount(){const p=getProfile(),client=getClient();if(!p||!client)return;const profileNode=document.querySelector(".sidebar .profile");if(!profileNode)return;if(!document.getElementById("mblBillingButton")){const b=document.createElement("button");b.id="mblBillingButton";b.className="btn";b.style.cssText="width:100%;margin:8px 0";b.textContent="💳 Plans & Billing";b.onclick=customerPortal;profileNode.appendChild(b)}if(p.platform_role==="MASTER_SUPER_ADMIN"&&!document.getElementById("mblBillingAdminButton")){const b=document.createElement("button");b.id="mblBillingAdminButton";b.className="btn primary";b.style.cssText="width:100%;margin:4px 0";b.textContent="⚙ Subscription Pricing";b.onclick=adminPanel;profileNode.appendChild(b)}}
const mo=new MutationObserver(()=>mount());mo.observe(document.body,{childList:true,subtree:true});mount();
})();