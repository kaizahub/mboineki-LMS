/* Mboineki LMS — Academic Centre.
   Build validation refresh.
   Global terms, nested weekly learning, online assessments, automatic grading,
   school grading scales, digital signatures and printable academic records. */
(() => {
  "use strict";
  const api=()=>window.MboinekiLMS;
  const sb=()=>api()?.sb;
  const state=()=>api()?.state||{};
  const profile=()=>state().profile||{};
  const master=()=>profile().platform_role==="MASTER_SUPER_ADMIN";
  const schoolId=()=>master()?(state().activeSchoolId||""):String(profile().school_id||"");
  const role=()=>String(profile().role||"").toUpperCase();
  const learner=()=>!master()&&["STUDENT","STUDENT_FREE"].includes(role());
  const teacher=()=>!master()&&role()==="TUTOR";
  const has=p=>master()||(typeof window.hasPermission==="function"&&window.hasPermission(p));
  const manageTerms=()=>has("manage_academic_terms");
  const manageWeeks=()=>has("manage_weekly_content");
  const manageAssessments=()=>has("manage_assessments");
  const manageResults=()=>has("manage_results")||has("view_academic_results");
  const canManageResults=()=>has("manage_results");
  const manageSignatures=()=>has("manage_signatures");
  const $=id=>document.getElementById(id);
  const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const toast=(m,t)=>window.toast?window.toast(m,t||"success"):window.alert(m);
  const fmt=d=>d?new Date(d+"T00:00:00").toLocaleDateString():"";
  const call=async(table,query)=>{const r=await query;if(r.error)throw r.error;return r.data;};
  let questionDrafts=[];
  let academicCentreModalMode=false;
  const textToHtml=value=>String(value||"").split(/\r?\n/).map(line=>"<p>"+esc(line)+"</p>").join("");
  const validGoogleFormUrl=value=>{
    const url=String(value||"").trim();
    return /^https:\/\/(docs\.google\.com\/forms\/|forms\.gle\/)[^\s<>"']+$/i.test(url)?url:"";
  };
  async function uploadAssessmentResource(file,scope,assessmentId,kind){
    if(!file)return null;
    if(file.size>100*1024*1024)throw new Error("Assessment documents must not exceed 100 MB each.");
    const clean=file.name.replace(/[^a-zA-Z0-9._-]+/g,"_").slice(-120)||"document";
    const folder=scope==="global"?"global":schoolId();
    if(!folder)throw new Error("Select a school before uploading the rubric.");
    const path=folder+"/"+assessmentId+"/"+kind+"/"+crypto.randomUUID()+"-"+clean;
    const {error}=await sb().storage.from("academic-assessment-resources").upload(path,file,{contentType:file.type||"application/octet-stream",upsert:false});
    if(error)throw error;
    return {path,name:file.name,mime:file.type||"application/octet-stream",size:file.size};
  }
  async function signedAssessmentDocument(doc){
    if(!doc?.path)return "";
    const {data,error}=await sb().storage.from("academic-assessment-resources").createSignedUrl(doc.path,1800);
    if(error)throw error;
    return data?.signedUrl||"";
  }
  const styles=()=>{
    if($("academicCentreStyles"))return;
    const st=document.createElement("style");st.id="academicCentreStyles";
    st.textContent=`
      #modalBox #academicCentreModalArea{max-height:80vh;overflow:auto;padding:8px;background:#fff;color:#222}
      #modalBox #academicCentreModalArea .ac-wrap,#modalBox #academicCentreModalArea .ac-panel,#modalBox #academicCentreModalArea .ac-item{background:#f5f5f5!important;color:#222!important;border-color:#d8d8d8!important}
      #modalBox #academicCentreModalArea .ac-muted,#modalBox #academicCentreModalArea label{color:#444!important}
      #modalBox #academicCentreModalArea button{background:#eee!important;color:#222!important;border:1px solid #ccc!important}
      #modalBox #academicCentreModalArea button:hover{background:#e5e5e5!important}
      .ac-wrap,.ac-wrap *{box-sizing:border-box;min-width:0}\n      .ac-wrap{display:grid;grid-template-columns:minmax(0,1fr);width:100%;max-width:100%;gap:14px;color:var(--text,#202020)}
      .ac-hero{padding:20px;border-radius:15px;background:var(--surface2,#f1f1f1);border:1px solid var(--line,#dddddd);color:var(--text,#202020)}
      .ac-hero h2{margin:0 0 6px;color:var(--text,#202020)}.ac-hero p{margin:0;color:var(--text,#404040);line-height:1.5}
      .ac-tabs{display:flex;gap:7px;flex-wrap:wrap}.ac-tabs button{border:1px solid var(--line,#263750);border-radius:8px;padding:8px 11px;background:var(--surface2,#17243a);color:var(--text,#fff)}
      .ac-tabs button.active{background:var(--primary,#444444);color:var(--text,#202020)}
      .ac-panel{width:100%;max-width:100%;padding:15px;border:1px solid var(--line,#263750);border-radius:12px;background:var(--surface,#111c2e);min-width:0;overflow:hidden}
      .ac-panel h3{margin:0 0 10px;font-size:16px}.ac-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,190px),1fr));width:100%;max-width:100%;min-width:0;gap:10px}
      .ac-field{min-width:0;max-width:100%}.ac-field label{display:block;margin:9px 0 5px;color:var(--muted,#9aa9bd);font-size:12px}
      .ac-field input,.ac-field select,.ac-field textarea{display:block;width:100%;max-width:100%;min-width:0}
      .ac-field textarea{min-height:90px}.ac-muted{color:var(--muted,#9aa9bd);font-size:12px;line-height:1.5}
      .ac-row{display:flex;min-width:0;max-width:100%;align-items:center;gap:8px;flex-wrap:wrap}.ac-row>*{min-width:0;max-width:100%}
      .ac-list{display:grid;gap:8px}.ac-item{padding:12px;border:1px solid var(--line,#263750);border-radius:9px;background:var(--surface3,#0d1726)}
      .ac-portfolio{display:grid;gap:12px}
      .ac-portfolio-head{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
      .ac-portfolio-sessions{display:flex;gap:7px;flex-wrap:wrap}
      .ac-session-btn{border:1px solid var(--line,#263750);border-radius:9px;padding:9px 12px;background:var(--surface2,#17243a);color:var(--text,#fff);cursor:pointer}
       .ac-session-btn.active{border-color:var(--primary,#444444);background:var(--surface2,#f1f1f1);color:var(--text,#202020)}
      .ac-portfolio-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,240px),1fr));width:100%;max-width:100%;min-width:0;gap:12px}
      .ac-portfolio-card{width:100%;max-width:100%;border:1px solid var(--line,#263750);border-radius:13px;background:var(--surface,#111c2e);overflow:hidden;min-width:0}
      .ac-portfolio-card-head{padding:15px;background:var(--surface2,#f1f1f1);cursor:pointer;list-style:none;color:var(--text,#202020)}
      .ac-portfolio-card-head::-webkit-details-marker{display:none}
      .ac-portfolio-card-head strong{font-size:15px;display:block}
      .ac-portfolio-card-head small{display:block;margin-top:5px;color:var(--muted,#9aa9bd)}
      .ac-portfolio-card-body{padding:12px;display:grid;gap:9px}
      .ac-portfolio-division{display:flex;align-items:center;gap:10px;text-align:left;width:100%;padding:11px;border:1px solid var(--line,#263750);border-radius:9px;background:var(--surface3,#0d1726);color:var(--text,#e8eef7);cursor:pointer}
      .ac-portfolio-division:hover{border-color:var(--line,#cccccc);background:var(--surface2,#f1f1f1)}
      .ac-portfolio-division-icon{width:32px;height:32px;border-radius:8px;background:var(--surface2,#f1f1f1);display:grid;place-items:center;flex:0 0 auto;color:var(--text,#202020)}
      .ac-portfolio-division strong{display:block;font-size:12px}
      .ac-portfolio-division small{display:block;font-size:11px;color:var(--muted,#9aa9bd);margin-top:3px}
      .ac-portfolio-paging{display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap}
      @media(max-width:600px){.ac-grid,.ac-portfolio-grid{grid-template-columns:minmax(0,1fr)}.ac-portfolio-sessions{overflow-x:auto;flex-wrap:nowrap}.ac-session-btn{white-space:nowrap}}

      .ac-item strong{display:block}.ac-pill{display:inline-block;padding:3px 7px;border-radius:20px;background:var(--surface2,#f1f1f1);color:var(--text,#404040);font-size:10px;margin:4px 4px 0 0}
      .ac-week{border:1px solid var(--line,#263750);border-radius:10px;margin:9px 0;overflow:hidden}.ac-week summary{padding:12px;background:var(--surface2,#17243a);cursor:pointer;font-weight:700}
      .ac-week-body{padding:10px}.ac-child{margin:8px 0 8px 16px;padding:10px;border-left:2px solid var(--line,#dddddd);background:var(--surface2,#f1f1f1);color:var(--text,#202020);border-radius:0 8px 8px 0}
      .ac-child h5{margin:0 0 5px}.ac-content{line-height:1.65;overflow-wrap:anywhere}.ac-content img{max-width:100%;height:auto}.ac-editor{min-height:170px;padding:12px;border:1px solid var(--line,#263750);border-radius:9px;background:#fff;color:#172033;overflow:auto}.ac-editor:empty:before{content:attr(data-placeholder);color:#64748b}.ac-editor-tools{display:flex;gap:6px;flex-wrap:wrap;margin:7px 0}.ac-editor-tools button{padding:6px 10px;border:1px solid var(--line,#263750);border-radius:6px;background:var(--surface2,#17243a);color:var(--text,#fff)}
      .ac-content table{border-collapse:collapse;max-width:100%}.ac-content td,.ac-content th{border:1px solid #53657d;padding:5px}
      .ac-question{padding:12px;border:1px solid var(--line,#263750);border-radius:9px;margin:10px 0}.ac-question p{line-height:1.5}
      .ac-signature{max-width:170px;max-height:65px;object-fit:contain;display:block;background:white;padding:5px;border-radius:4px;margin-top:6px}.ac-signature-pad{display:block;width:min(100%,560px);height:170px;background:#fff;border:2px dashed #8b9bb0;border-radius:10px;touch-action:none;cursor:crosshair}.ac-signature-help{font-size:12px;color:var(--muted,#9aa9bd);margin:6px 0}
      .ac-doc{background:#fff;color:#172033;padding:30px;max-width:900px;margin:auto}.ac-doc h1,.ac-doc h2,.ac-doc h3{color:#172033}
      .ac-doc table{width:100%;border-collapse:collapse}.ac-doc th,.ac-doc td{border:1px solid #b7c1ce;padding:7px;text-align:left}
      @media(max-width:600px){.ac-doc{padding:14px}.ac-tabs{overflow-x:auto;flex-wrap:nowrap}.ac-tabs button{white-space:nowrap}}
    `;
    document.head.appendChild(st);
  };
  // Strict allow-list sanitizer for authored HTML; scripts, event handlers and unsafe URL schemes are discarded.
  function safeUrl(value){const v=String(value||"").trim();return /^(https:\/\/|\/)/i.test(v)?v:"";}
  function safeHtml(input){
    const parser=new DOMParser(),doc=parser.parseFromString(String(input||""),"text/html");
    const tags=new Set(["P","BR","H1","H2","H3","H4","H5","H6","UL","OL","LI","STRONG","B","I","EM","U","BLOCKQUOTE","PRE","CODE","TABLE","THEAD","TBODY","TR","TH","TD","A","IMG","HR","DIV","SPAN","SUB","SUP"]);
    const clean=node=>{
      [...node.childNodes].forEach(child=>{
        if(child.nodeType===Node.ELEMENT_NODE){
          if(!tags.has(child.tagName)){child.replaceWith(...child.childNodes);return;}
          [...child.attributes].forEach(a=>{
            const k=a.name.toLowerCase(),v=a.value.trim();
            if(!["href","src","alt","title","target","rel","colspan","rowspan"].includes(k))child.removeAttribute(a.name);
            else if((k==="href"||k==="src")&&!/^(https:\/\/|mailto:|\/|#)/i.test(v))child.removeAttribute(a.name);
          });
          if(child.tagName==="A"){child.setAttribute("rel","noopener noreferrer");if(child.getAttribute("target")!=="_blank")child.removeAttribute("target");}
          if(child.tagName==="IMG"){child.setAttribute("loading","lazy");child.removeAttribute("srcset");}
          clean(child);
        }else if(child.nodeType!==Node.TEXT_NODE)child.remove();
      });
    };
    clean(doc.body);return doc.body.innerHTML;
  }
  function setArea(html,title="Academic Centre"){
    const area=academicCentreModalMode?$("academicCentreModalArea"):$("lessonArea");
    if(area)area.innerHTML=html;
    const h=$("heading"),sub=$("subheading");if(h)h.textContent=title;if(sub)sub.textContent="Academic calendar · Weekly learning · Assessment · Results";
  }
  function tabs(active){
    const items=[["overview","Overview",()=>master()||manageTerms()||manageWeeks()||manageAssessments()||manageResults()],["terms","Academic terms",()=>master()||manageTerms()],["weekly","Weekly learning",()=>master()||learner()||manageWeeks()],["assessments","Assessments",()=>master()||learner()||manageAssessments()],["results","Results & records",()=>master()||learner()||manageResults()],["signatures","Signatures & formats",()=>master()||manageSignatures()]];
    return '<nav class="ac-tabs">'+items.filter(x=>x[2]()).map(([id,label])=>'<button type="button" class="'+(id===active?"active":"")+'" onclick="window.academicOpenTab(\''+id+'\')">'+label+'</button>').join("")+'</nav>';
  }
  function shell(body,active="overview"){
    styles();
    return '<div class="ac-wrap"><header class="ac-hero"><h2>🎓 Academic Centre</h2><p>Manage the academic calendar, weekly course delivery, online assessment, grading and official learner records. Schools control their own adoption and academic decisions.</p></header>'+tabs(active)+'<div id="academicTabBody">'+body+'</div></div>';
  }
  async function schools(){
    return await call("schools",sb().from("schools").select("id,name,status").order("name"));
  }
  async function loadTerms(){
    return await call("academic_terms",sb().from("academic_terms").select("*").order("starts_on",{ascending:false}));
  }
  async function loadSchoolTerms(){
    if(!schoolId())return [];
    return await call("school_academic_terms",sb().from("school_academic_terms").select("*").eq("school_id",schoolId()).order("starts_on",{ascending:false}));
  }
  async function loadGlobalAssessments(){
    return await call("global_assessments",sb().from("global_assessments").select("id,title,assessment_type,term_id,instructions,duration_minutes,max_attempts,pass_mark,available_from,available_until,status,question_documents,google_form_url").order("created_at",{ascending:false}));
  }
  async function loadSchoolAssessments(){
    if(!schoolId())return [];
    return await call("school_assessments",sb().from("school_assessments").select("*").eq("school_id",schoolId()).order("received_at",{ascending:false}));
  }
  async function loadAcademicSubjectCatalog(){
    const [allSubjectRows,classRows,allLevelRows]=await Promise.all([
      call("subjects",sb().from("subjects").select("id,name,class_id").order("name")),
      call("classes",sb().from("classes").select("id,name,level_id").order("name")),
      call("education_levels",sb().from("education_levels").select("id,name,school_nature").order("name"))
    ]);
    const nature=String(state().schoolNature||"UNCLASSIFIED").toUpperCase();
    const levelRows=allLevelRows.filter(row=>String(row.school_nature||"SECONDARY").toUpperCase()===nature);
    const visibleLevelIds=new Set(levelRows.map(row=>row.id));
    const visibleClasses=classRows.filter(row=>visibleLevelIds.has(row.level_id));
    const classesById=new Map(visibleClasses.map(row=>[row.id,row]));
    const levelsById=new Map(levelRows.map(row=>[row.id,row]));
    const visibleClassIds=new Set(visibleClasses.map(row=>row.id));
    const subjectRows=allSubjectRows.filter(row=>visibleClassIds.has(row.class_id));
    const counts=new Map();
    subjectRows.forEach(row=>{
      const key=[String(row.name||"").trim().toLocaleLowerCase(),row.class_id||"unassigned"].join("|");
      counts.set(key,(counts.get(key)||0)+1);
    });
    return subjectRows.map(row=>{
      const cls=classesById.get(row.class_id),level=cls?levelsById.get(cls.level_id):null;
      const name=String(row.name||"Unnamed subject").trim();
      const context=[level?.name,cls?.name].filter(Boolean).join(" · ");
      const key=[name.toLocaleLowerCase(),row.class_id||"unassigned"].join("|");
      const suffix=(counts.get(key)||0)>1?" · Record "+String(row.id).slice(0,8):"";
      return {...row,display_label:name+(context?" — "+context:" — Class not assigned")+suffix};
    });
  }
  async function renderOverview(){
    const sid=schoolId();
    if(!sid&&!master())return setArea(shell('<section class="ac-panel">Your account is not assigned to an active school.</section>'));
    let terms=[],localTerms=[],assessments=[];
    try{[terms,localTerms,assessments]=await Promise.all([loadTerms(),loadSchoolTerms(),loadSchoolAssessments()]);}
    catch(e){return setArea(shell('<section class="ac-panel"><strong>Academic data is not ready.</strong><p class="ac-muted">'+esc(e.message)+'</p><p class="ac-muted">Confirm that the academic migration has been applied in Supabase.</p></section>'));}
    const body='<section class="ac-grid">'+
      '<article class="ac-panel"><div class="ac-muted">Global terms available</div><h2>'+terms.length+'</h2></article>'+
      '<article class="ac-panel"><div class="ac-muted">Terms adopted by this school</div><h2>'+localTerms.length+'</h2></article>'+
      '<article class="ac-panel"><div class="ac-muted">School assessments</div><h2>'+assessments.length+'</h2></article>'+
      '</section><section class="ac-panel"><h3>How the academic workflow operates</h3><ol><li>The Master Super Admin prepares and publishes a global term and its weekly structure.</li><li>Each school independently accepts the term and may adjust its local dates.</li><li>Global examinations are assigned to selected schools. Each school chooses when to schedule and publish them.</li><li>Learners study weekly material, complete online assessments and receive automatically calculated objective scores.</li><li>Teachers review written responses where required; the system calculates final grades using the school&#39;s grading scale.</li><li>Authorised staff generate reports, pass-slips or certificates using the institution&#39;s chosen format and signatures.</li></ol></section>'+
      (master()?'<section class="ac-panel"><h3>Master control</h3><p class="ac-muted">Select the school workspace in Platform Management before managing school-specific records. Global terms and examinations remain centrally controlled.</p><button class="btn primary" onclick="window.openPlatformManagementConsole?.()">Open Platform Management</button></section>':'');
    setArea(shell(body));
  }
  async function renderTerms(){
    const [global,local]=await Promise.all([loadTerms(),loadSchoolTerms()]);
    const adopted=new Set(local.map(x=>x.global_term_id).filter(Boolean));
    const masterForm=master()?'<section class="ac-panel"><h3>Create global academic term</h3><form onsubmit="return window.academicCreateTerm(event)"><div class="ac-grid"><div class="ac-field"><label>Term title</label><input id="acTermTitle" required placeholder="Term One"></div><div class="ac-field"><label>Academic year</label><input id="acTermYear" required placeholder="2027"></div><div class="ac-field"><label>Term number</label><select id="acTermNumber"><option value="1">Term 1</option><option value="2">Term 2</option><option value="3">Term 3</option><option value="4">Term 4</option></select></div><div class="ac-field"><label>Number of teaching weeks</label><input id="acTermWeeks" type="number" min="1" max="52" value="12" required></div><div class="ac-field"><label>Start date</label><input id="acTermStart" type="date" required></div><div class="ac-field"><label>End date</label><input id="acTermEnd" type="date" required></div></div><div class="ac-field"><label>Description</label><textarea id="acTermDescription" placeholder="Academic focus, expectations and calendar notes"></textarea></div><button class="btn primary" type="submit">Create global term and weekly outline</button></form></section>':'';
    const globalList='<section class="ac-panel"><h3>Global academic terms</h3><div class="ac-list">'+(global.map(t=>'<article class="ac-item"><div class="ac-row"><strong>'+esc(t.title)+' · '+esc(t.academic_year)+'</strong><span class="ac-pill">'+esc(t.status)+'</span></div><p class="ac-muted">'+fmt(t.starts_on)+' – '+fmt(t.ends_on)+' · Term '+t.term_number+'</p><p class="ac-muted">'+esc(t.description)+'</p>'+(master()?'<div class="ac-row">'+(t.status==="DRAFT"?'<button class="btn success" onclick="window.academicPublishTerm(\''+t.id+'\')">Publish</button>':'')+'<button class="btn" onclick="window.academicEditTermWeeks(\''+t.id+'\')">Manage weekly outline</button></div>':(!adopted.has(t.id)?'<button class="btn primary" onclick="window.academicAcceptTerm(\''+t.id+'\')">Receive this term</button>':'<span class="ac-pill">Already received</span>'))+'</article>').join("")||'<p class="ac-muted">No published global terms are available.</p>')+'</div></section>';
    const localList='<section class="ac-panel"><h3>My school academic terms</h3><div class="ac-list">'+(local.map(t=>'<article class="ac-item"><strong>'+esc(t.title)+' · '+esc(t.academic_year)+'</strong><span class="ac-pill">'+esc(t.status)+'</span><p class="ac-muted">'+fmt(t.starts_on)+' – '+fmt(t.ends_on)+'</p><div class="ac-row">'+(manageTerms()?'<button class="btn" onclick="window.academicSetTermStatus(\''+t.id+'\',\'ACTIVE\')">Activate</button><button class="btn" onclick="window.academicSetTermStatus(\''+t.id+'\',\'COMPLETED\')">Complete term</button>':'')+'<button class="btn primary" onclick="window.academicOpenWeeklyForTerm(\''+t.id+'\')">Open weekly learning</button></div></article>').join("")||'<p class="ac-muted">Your institution has not received an academic term yet.</p>')+'</div></section>';
    setArea(shell(masterForm+globalList+localList,"terms"));
  }
  window.academicCreateTerm=async e=>{
    e.preventDefault();if(!master())return toast("Only the Master Super Admin can create global terms.","err");
    const title=$("acTermTitle").value.trim(),year=$("acTermYear").value.trim(),start=$("acTermStart").value,end=$("acTermEnd").value,n=Math.max(1,Math.min(52,Number($("acTermWeeks").value)||1));
    if(end<start)return toast("The term end date must be on or after its start date.","err");
    try{
      const term=await call("academic_terms",sb().from("academic_terms").insert({title,academic_year:year,term_number:Number($("acTermNumber").value),starts_on:start,ends_on:end,description:$("acTermDescription").value.trim(),created_by:profile().id,status:"DRAFT"}).select("*").single());
      const a=new Date(start+"T00:00:00"),b=new Date(end+"T00:00:00"),days=Math.max(1,Math.ceil((b-a)/86400000)+1),rows=[];
      for(let i=0;i<n;i++){const x=new Date(a.getTime()+Math.floor(i*days/n)*86400000),y=new Date(a.getTime()+Math.max(Math.floor(i*days/n),Math.floor((i+1)*days/n)-1)*86400000);rows.push({term_id:term.id,week_number:i+1,title:"Week "+(i+1),starts_on:x.toISOString().slice(0,10),ends_on:y.toISOString().slice(0,10),sort_order:i+1});}
      const {error}=await sb().from("academic_term_weeks").insert(rows);if(error)throw error;
      toast("Global academic term and "+n+" weekly divisions created.");renderTerms();
    }catch(err){toast(err.message||"Could not create the term.","err");}
    return false;
  };
  window.academicPublishTerm=async id=>{try{const {error}=await sb().from("academic_terms").update({status:"PUBLISHED",updated_at:new Date().toISOString()}).eq("id",id);if(error)throw error;toast("Term published to eligible schools.");renderTerms();}catch(e){toast(e.message,"err");}};
  window.academicAcceptTerm=async id=>{try{const {data,error}=await sb().rpc("accept_global_academic_term",{p_term_id:id,p_school_id:master()?schoolId():null});if(error)throw error;toast("Global term received by this school.");renderTerms();}catch(e){toast(e.message,"err");}};
  window.academicSetTermStatus=async(id,status)=>{try{const {error}=await sb().from("school_academic_terms").update({status}).eq("id",id).eq("school_id",schoolId());if(error)throw error;toast("School term updated.");renderTerms();}catch(e){toast(e.message,"err");}};
  async function renderGlobalWeekly(termId){
    if(!master())return toast("Only the Master Super Admin can manage the global weekly outline.","err");
    const allTerms=await loadTerms();
    const term=await call("academic_terms",sb().from("academic_terms").select("*").eq("id",termId).single());
    const weeks=await call("academic_term_weeks",sb().from("academic_term_weeks").select("*").eq("term_id",termId).order("week_number"));
    if(!weeks.length){
      const picker=allTerms.length>1?'<section class="ac-panel"><label>Choose global academic term</label><select style="width:100%" onchange="window.academicEditTermWeeks(this.value)">'+allTerms.map(t=>'<option value="'+t.id+'" '+(t.id===term.id?'selected':'')+'>'+esc(t.title)+' · '+esc(t.academic_year)+' · '+esc(t.status)+'</option>').join("")+'</select></section>':"";
      const body='<section class="ac-panel"><div class="ac-row"><h3>Weekly outline · '+esc(term.title)+'</h3><span class="ac-pill">No weeks created</span></div><p class="ac-muted">This term exists, but its weekly divisions were not generated. You can safely create the missing outline without changing the term or deleting existing academic records.</p><button type="button" class="btn primary" onclick="window.academicGenerateMissingWeeks(\''+termId+'\')">Generate missing weekly outline</button><button type="button" class="btn" onclick="window.academicOpenTab(\'terms\')">Back to academic terms</button></section>';
      setArea(shell(picker+body,"weekly"));return;
    }
    const rows=await Promise.all(weeks.map(async w=>{
      const items=await call("academic_week_items",sb().from("academic_week_items").select("*").eq("week_id",w.id).order("sort_order"));
      const signed=await Promise.all(items.map(async item=>[item.id,await signedResource(item)]));
      const signedMap=Object.fromEntries(signed);
      const tree=(parent=null,depth=0)=>items.filter(x=>(x.parent_id||null)===parent).map(x=>{
        const url=signedMap[x.id]||safeUrl(x.resource_url),mime=x.metadata?.resource_file?.mime||"";
        const media=mime.startsWith("video/")?'<video controls preload="metadata" style="width:100%;max-height:360px" src="'+esc(url)+'"></video>':mime.startsWith("audio/")?'<audio controls preload="metadata" style="width:100%" src="'+esc(url)+'"></audio>':"";
        const file=url&&!media?'<p><a target="_blank" rel="noopener noreferrer" href="'+esc(url)+'">Open / download '+esc(x.metadata?.resource_file?.name||"resource")+'</a></p>':"";
        return '<article class="ac-child" style="margin-left:'+Math.min(depth*12,48)+'px"><h5>'+esc(x.title)+' <span class="ac-pill">'+esc(x.item_type)+'</span></h5><div class="ac-content">'+safeHtml(x.content_html)+'</div>'+media+file+tree(x.id,depth+1)+'</article>';
      }).join("");
      return '<details class="ac-week" open><summary>Week '+w.week_number+' · '+esc(w.title)+' <span class="ac-muted">'+fmt(w.starts_on)+' – '+fmt(w.ends_on)+'</span></summary><div class="ac-week-body">'+(w.objectives?'<p class="ac-muted"><strong>Learning objectives:</strong> '+esc(w.objectives)+'</p>':"")+(tree()||'<p class="ac-muted">No learning divisions have been added to this week yet.</p>')+'<button type="button" class="btn primary" onclick="window.academicAddGlobalItem(\''+w.id+'\')">Add learning activity to this week</button></div></details>';
    }));
    const termPicker='<section class="ac-panel"><div class="ac-row"><div style="flex:1"><label>Choose global academic term</label><select style="width:100%" onchange="window.academicEditTermWeeks(this.value)">'+allTerms.map(t=>'<option value="'+t.id+'" '+(t.id===term.id?'selected':'')+'">'+esc(t.title)+' · '+esc(t.academic_year)+' · '+esc(t.status)+'</option>').join("")+'</select></div><button type="button" class="btn" onclick="window.academicRefreshWeekly()">Refresh weekly learning</button></div></section>';
    setArea(shell(termPicker+'<section class="ac-panel"><div class="ac-row"><h3>'+esc(term.title)+' · Global weekly outline</h3><span class="ac-pill">'+weeks.length+' weeks</span></div><p class="ac-muted">Expand each week to view its nested divisions, lessons, resources and activities. Add content to the correct week.</p><button type="button" class="btn" onclick="window.academicOpenTab(\'terms\')">Back to academic terms</button><button type="button" class="btn primary" onclick="window.academicGenerateMissingWeeks(\''+termId+'\')">Check / repair missing weeks</button></section><section class="ac-panel"><h3>Teaching weeks</h3>'+rows.join("")+'</section>',"weekly"));
  }
  window.academicEditTermWeeks=async termId=>{
    try{return await renderGlobalWeekly(termId);}
    catch(e){toast(e.message||"The global weekly outline could not be loaded.","err");}
  };
  window.academicGenerateMissingWeeks=async termId=>{
    if(!master())return toast("Only the Root Master Super Admin can repair the global weekly outline.","err");
    try{const {data,error}=await sb().rpc("repair_global_academic_term_weeks",{p_term_id:termId});if(error)throw error;toast("Weekly outline checked. "+Number(data?.inserted||0)+" missing week(s) created; existing content was preserved.");return await renderGlobalWeekly(termId);}
    catch(e){toast(e.message||"Could not repair the global weekly outline.","err");}
  };
  window.academicAddGlobalItem=async weekId=>{
    const items=await call("academic_week_items",sb().from("academic_week_items").select("id,title,item_type").eq("week_id",weekId).order("sort_order"));
    const html='<section class="ac-panel"><h3>Add global weekly learning division</h3><form onsubmit="return window.academicSaveGlobalItem(event,\''+weekId+'\')"><div class="ac-grid"><div class="ac-field"><label>Title</label><input id="acItemTitle" required></div><div class="ac-field"><label>Division / activity type</label><select id="acItemType"><option>SECTION</option><option>LESSON</option><option>READING</option><option>VIDEO</option><option>AUDIO</option><option>DISCUSSION</option><option>ASSIGNMENT</option><option>QUIZ</option><option>LIVE_SESSION</option><option>HTML</option></select></div><div class="ac-field"><label>Place inside division (optional)</label><select id="acItemParent"><option value="">Top-level division</option>'+items.filter(x=>["SECTION","HTML"].includes(x.item_type)).map(x=>'<option value="'+x.id+'">'+esc(x.title)+'</option>').join("")+'</select></div><div class="ac-field"><label>External link (optional)</label><input id="acItemUrl" type="url" placeholder="https://..."></div><div class="ac-field"><label>Upload resource (optional)</label><input id="acItemFile" type="file" accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.mp3,.mp4,.webm,.ogg,.txt,.png,.jpg,.jpeg,.webp"></div></div><div class="ac-field"><label>HTML content / paste from Word or web (optional)</label>'+editorMarkup("acItemEditor","Type or paste formatted learning content here.")+'</div><label><input type="checkbox" id="acItemRequired"> Required activity</label><button class="btn primary">Save learning division</button></form></section>';setArea(shell(html,"weekly"));
  };
  window.academicSaveGlobalItem=async(e,weekId)=>{e.preventDefault();if(!master())return false;try{
    const resource_file=await uploadWeeklyResource($("acItemFile")?.files?.[0]||null,"global");
    const {error}=await sb().from("academic_week_items").insert({week_id:weekId,title:$("acItemTitle").value.trim(),item_type:$("acItemType").value,parent_id:$("acItemParent").value||null,resource_url:$("acItemUrl").value.trim()||null,content_html:$("acItemEditor").innerHTML,is_required:$("acItemRequired").checked,metadata:resource_file?{resource_file}:{},created_by:profile().id});
    if(error)throw error;toast("Global learning division added.");await renderGlobalWeekly((await call("academic_term_weeks",sb().from("academic_term_weeks").select("term_id").eq("id",weekId).single())).term_id);
  }catch(e){toast(e.message,"err");}return false;};
  async function signedResource(item){
    const path=item?.metadata?.resource_file?.path;
    if(!path)return "";
    const {data,error}=await sb().storage.from("academic-weekly-resources").createSignedUrl(path,3600);
    if(error){console.warn("Weekly resource link:",error.message);return "";}
    return data?.signedUrl||"";
  }
  async function uploadWeeklyResource(file,scope){
    if(!file)return null;
    const clean=file.name.replace(/[^a-zA-Z0-9._-]+/g,"_").slice(-120)||"resource";
    const folder=scope==="global"?"global":schoolId();
    if(!folder)throw new Error("Select a school before uploading a resource.");
    const path=folder+"/"+crypto.randomUUID()+"-"+clean;
    const {error}=await sb().storage.from("academic-weekly-resources").upload(path,file,{contentType:file.type||"application/octet-stream",upsert:false});
    if(error)throw error;
    return {path,name:file.name,mime:file.type||"application/octet-stream",size:file.size};
  }
  let activeAcademicEditor=null;
  document.addEventListener("focusin",event=>{if(event.target?.isContentEditable)activeAcademicEditor=event.target;});
  window.academicFormat=(command,value=null)=>{
    const target=activeAcademicEditor;
    target?.focus();
    document.execCommand(command,false,value);
    target?.focus();
  };
  function editorMarkup(id,placeholder){
    return '<div class="ac-editor-tools"><button type="button" onclick="window.academicFormat(\'bold\')"><b>B</b></button><button type="button" onclick="window.academicFormat(\'italic\')"><i>I</i></button><button type="button" onclick="window.academicFormat(\'insertUnorderedList\')">• List</button><button type="button" onclick="window.academicFormat(\'formatBlock\',\'H2\')">Heading</button><button type="button" onclick="window.academicFormat(\'formatBlock\',\'P\')">Paragraph</button></div><div id="'+id+'" class="ac-editor" contenteditable="true" data-placeholder="'+esc(placeholder)+'"></div><p class="ac-muted">Paste directly from Word or a browser, type content, or use the formatting tools. Unsafe scripts and embedded code are removed when displayed.</p>';
  }
  async function renderWeekly(termId){
    const localTerms=await loadSchoolTerms(),term=localTerms.find(t=>t.id===termId)||localTerms[0];
    if(!term)return setArea(shell('<section class="ac-panel"><h3>No adopted academic term</h3><p class="ac-muted">Your school must receive a published global academic term before weekly learning can be displayed.</p><button class="btn primary" onclick="window.academicOpenTab(\'terms\')">Open academic terms</button></section>'),"weekly");
    let weeks=[];
    try{weeks=await call("school_week_overrides",sb().from("school_week_overrides").select("*").eq("school_academic_term_id",term.id).order("week_number"));}
    catch(error){setArea(shell('<section class="ac-panel"><h3>Weekly outline could not be loaded</h3><p class="ac-muted">'+esc(error.message||"The school weekly outline query failed.")+'</p><p class="ac-muted">Check that migration 0006 is installed and that this account has the manage_weekly_content or learner access required for this school.</p><button class="btn" onclick="window.academicOpenTab(\'terms\')">Review academic terms</button></section>'),"weekly");return;}
    const [globalWeeks,localItems]=await Promise.all([
      term.global_term_id?call("academic_term_weeks",sb().from("academic_term_weeks").select("id,week_number,title,objectives").eq("term_id",term.global_term_id).order("week_number")):Promise.resolve([]),
      (async()=>{let q=sb().from("school_week_items").select("*").eq("school_academic_term_id",term.id).order("week_number").order("sort_order");if(!manageWeeks())q=q.eq("is_published",true);return call("school_week_items",q);})()
    ]);
    const globalItems=globalWeeks.length?await call("academic_week_items",sb().from("academic_week_items").select("*").in("week_id",globalWeeks.map(w=>w.id)).eq("is_published",true).order("sort_order")):[];
    const allItems=[...globalItems,...localItems];
    const signed=await Promise.all(allItems.map(async item=>[item.id,await signedResource(item)]));
    const signedMap=Object.fromEntries(signed);
    const weekRows=weeks.map(w=>{
      const gw=globalWeeks.find(x=>x.week_number===w.week_number);
      const gi=globalItems.filter(x=>x.week_id===gw?.id),li=localItems.filter(x=>x.week_number===w.week_number);
      const renderTree=(items,parent=null,depth=0,globalSource=false)=>items.filter(x=>(x.parent_id||null)===parent).map(x=>{
        const url=signedMap[x.id]||safeUrl(x.resource_url);
        const mime=x.metadata?.resource_file?.mime||"";
        const media=mime.startsWith("video/")?'<video controls preload="metadata" style="width:100%;max-height:420px" src="'+esc(url)+'"></video>':mime.startsWith("audio/")?'<audio controls preload="metadata" style="width:100%" src="'+esc(url)+'"></audio>':"";
        const fileLink=url?'<p><a target="_blank" rel="noopener noreferrer" href="'+esc(url)+'">'+(mime.startsWith("application/pdf")?"Open PDF": "Open / download "+esc(x.metadata?.resource_file?.name||"resource"))+'</a></p>':"";
        return '<article class="ac-child" style="margin-left:'+Math.min(depth*12,48)+'px"><h5>'+esc(x.title)+' <span class="ac-pill">'+esc(x.item_type)+'</span></h5><div class="ac-content">'+safeHtml(x.content_html)+'</div>'+media+fileLink+(x.item_type==="VIDEO"&&url&&!mime?'<video controls preload="metadata" style="width:100%;max-height:420px" src="'+esc(url)+'"></video>':"")+(x.item_type==="AUDIO"&&url&&!mime?'<audio controls preload="metadata" style="width:100%" src="'+esc(url)+'"></audio>':"")+(safeUrl(x.resource_url)?'<p><a target="_blank" rel="noopener noreferrer" href="'+esc(safeUrl(x.resource_url))+'">Open external link</a></p>':"")+(x.item_type==="ASSIGNMENT"&&learner()?'<button class="btn" onclick="window.academicOpenAssignment(\''+term.id+'\','+w.week_number+',\''+x.id+'\','+globalSource+')">Submit assignment</button>':"")+renderTree(items,x.id,depth+1,globalSource)+'</article>';
      }).join("");
      return '<details class="ac-week" open><summary>Week '+w.week_number+' · '+esc(w.title)+' <span class="ac-muted">'+fmt(w.starts_on)+' – '+fmt(w.ends_on)+'</span></summary><div class="ac-week-body">'+(gw?.objectives?'<p class="ac-muted"><strong>Learning objectives:</strong> '+esc(gw.objectives)+'</p>':"")+renderTree(gi,null,0,true)+renderTree(li,null,0,false)+(gi.length+li.length?"":'<p class="ac-muted">No activities have been published for this week yet.</p>')+'</div></details>';
    }).join("");
    const weekOptions=weeks.map(w=>'<option value="'+w.week_number+'">Week '+w.week_number+' · '+esc(w.title)+'</option>').join("");
    const add=manageWeeks()&&weeks.length?'<section class="ac-panel"><h3>Add school weekly learning division</h3><p class="ac-muted">Create an HTML-style section, lesson or activity. Every resource field is optional; a title is the only required field.</p><form onsubmit="return window.academicSaveSchoolItem(event,\''+term.id+'\')"><div class="ac-grid"><div class="ac-field"><label>Week</label><select id="acSchoolWeek">'+weekOptions+'</select></div><div class="ac-field"><label>Title</label><input id="acSchoolItemTitle" required placeholder="e.g. Introduction to the topic"></div><div class="ac-field"><label>Division / activity type</label><select id="acSchoolItemType"><option>SECTION</option><option>LESSON</option><option>READING</option><option>VIDEO</option><option>AUDIO</option><option>DISCUSSION</option><option>ASSIGNMENT</option><option>QUIZ</option><option>LIVE_SESSION</option><option>HTML</option></select></div><div class="ac-field"><label>Place inside division (optional)</label><select id="acSchoolParent"><option value="">Top-level division</option></select></div><div class="ac-field"><label>External link (optional)</label><input id="acSchoolUrl" type="url" placeholder="https://..."></div><div class="ac-field"><label>Upload a resource (optional)</label><input id="acSchoolFile" type="file" accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.mp3,.mp4,.webm,.ogg,.txt,.png,.jpg,.jpeg,.webp"></div></div><div class="ac-field"><label>Content / notes (optional)</label>'+editorMarkup("acSchoolEditor","Type here or paste formatted content from Word, a web page, or another editor.")+'</div><label><input type="checkbox" id="acSchoolPublish"> Publish to learners immediately</label><button class="btn primary">Save learning division</button></form></section>':"";
    const submissions=(manageWeeks()||manageResults())?await call("academic_activity_submissions",sb().from("academic_activity_submissions").select("id,learner_id,response_text,file_path,submitted_at,status,score,feedback").eq("school_id",schoolId()).order("submitted_at",{ascending:false}).limit(60)):[];
    let people={};if(submissions.length){const ids=[...new Set(submissions.map(x=>x.learner_id))];const rows=await call("profiles",sb().from("profiles").select("id,name,email").in("id",ids));people=Object.fromEntries(rows.map(x=>[x.id,x]));}
    const submissionPanel=(manageWeeks()||manageResults())?'<section class="ac-panel"><h3>Online assignment submissions</h3><div class="ac-list">'+(submissions.map(x=>'<article class="ac-item"><strong>'+esc(people[x.learner_id]?.name||people[x.learner_id]?.email||"Learner")+'</strong><span class="ac-pill">'+esc(x.status)+'</span><p class="ac-muted">'+new Date(x.submitted_at).toLocaleString()+'</p><p>'+esc(x.response_text||"File submission")+'</p>'+(x.file_path?'<button class="btn" onclick="window.academicOpenSubmission(\''+x.id+'\')">Open attachment</button>':"")+(canManageResults()?'<button class="btn primary" onclick="window.academicGradeActivitySubmission(\''+x.id+'\')">Review submission</button>':"")+'</article>').join("")||'<p class="ac-muted">No assignment submissions have been received.</p>')+'</div></section>':"";
    const termSelector='<section class="ac-panel"><div class="ac-row"><div style="flex:1"><label>Choose academic term</label><select style="width:100%" onchange="window.academicOpenWeeklyForTerm(this.value)">'+localTerms.map(t=>'<option value="'+t.id+'" '+(t.id===term.id?'selected':'')+'">'+esc(t.title)+' · '+esc(t.academic_year)+'</option>').join("")+'</select></div><button type="button" class="btn" onclick="window.academicRefreshWeekly()">Refresh weekly learning</button></div></section>';
    const repairButton=manageWeeks()?'<button class="btn primary" onclick="window.academicRepairSchoolWeeks(&quot;'+term.id+'&quot;)">Check / repair missing weeks</button>':"";
    const repair=weeks.length?"":'<section class="ac-panel"><h3>Weekly divisions are missing</h3><p class="ac-muted">This adopted term has no school week records. Existing global weeks can be copied into the school workspace. If the global outline is also empty, the system can safely generate weekly divisions from the school term dates. Existing learning content will not be deleted.</p>'+(manageWeeks()?'<p class="ac-muted">Use the repair control above to restore the missing weekly divisions.</p>':'<p class="ac-muted">Ask an authorised school administrator or teacher to repair the weekly outline.</p>')+'</section>';
    setArea(shell(termSelector+'<section class="ac-panel"><div class="ac-row"><h3>'+esc(term.title)+' · Weekly learning plan</h3>'+repairButton+'</div><p class="ac-muted">Each week is a clear learning division. Add nested HTML sections, lessons, readings, documents, audio, video, links, assignments and pasted content in an orderly hierarchy.</p></section>'+repair+add+'<section class="ac-panel"><h3>Term learning sequence</h3>'+(weekRows||'<p class="ac-muted">No weekly outline has been prepared.</p>')+'</section>'+submissionPanel,"weekly"));
    const parentSelect=$("acSchoolParent");if(parentSelect)$("acSchoolWeek")?.addEventListener("change",()=>populateSchoolParents(term.id));
    await populateSchoolParents(term.id);
  }
  window.academicRepairSchoolWeeks=async termId=>{
    if(!manageWeeks())return toast("You are not authorised to repair this school weekly outline.","err");
    try{const {data,error}=await sb().rpc("repair_school_academic_term_weeks",{p_school_academic_term_id:termId});if(error)throw error;toast("School weekly outline checked. "+Number(data?.inserted||0)+" missing week(s) restored; existing content was preserved.");return await renderWeekly(termId);}
    catch(error){toast(error.message||"Could not repair the school weekly outline.","err");}
  };
  async function populateSchoolParents(termId){
    const week=Number($("acSchoolWeek")?.value);const select=$("acSchoolParent");if(!select)return;
    const rows=await call("school_week_items",sb().from("school_week_items").select("id,title,item_type").eq("school_academic_term_id",termId).eq("week_number",week).order("sort_order"));
    select.innerHTML='<option value="">Top-level division</option>'+rows.filter(x=>["SECTION","HTML"].includes(x.item_type)).map(x=>'<option value="'+x.id+'">'+esc(x.title)+'</option>').join("");
  }
  window.academicOpenAssignment=(termId,weekNumber,itemId,isGlobal)=>{
    const html="<section class='ac-panel'><h3>Submit weekly assignment</h3><p class='ac-muted'>Submit written work, or attach a document, image, audio or video file. Maximum attachment size: 100 MB.</p><form onsubmit='return window.academicSubmitActivity(event,&quot;"+termId+"&quot;,"+weekNumber+",&quot;"+itemId+"&quot;,"+isGlobal+")'><div class='ac-field'><label>Your response</label><textarea rows='6' placeholder='Write your answer or explain your attachment'></textarea><label>Attachment (optional)</label><input type='file'></div><button class='btn primary'>Submit assignment</button></form></section>";
    setArea(shell(html,"weekly"));
  };
  window.academicSubmitActivity=async(e,termId,weekNumber,itemId,isGlobal)=>{
    e.preventDefault();let path=null;
    try{
      const form=e.target,response=form.querySelector("textarea")?.value.trim()||"",file=form.querySelector("input[type=file]")?.files?.[0];
      if(!response&&!file)throw new Error("Write a response or attach a file before submitting.");
      if(file&&file.size>100*1024*1024)throw new Error("Assignment attachments must not exceed 100 MB.");
      if(file){
        const safe=file.name.replace(/[^a-z0-9._-]/gi,"_");
        path=schoolId()+"/"+profile().id+"/"+crypto.randomUUID()+"-"+safe;
        const up=await sb().storage.from("academic-submissions").upload(path,file,{upsert:false,contentType:file.type||"application/octet-stream"});
        if(up.error)throw up.error;
      }
      const payload={school_id:schoolId(),learner_id:profile().id,response_text:response,file_path:path,
        global_week_item_id:isGlobal?itemId:null,school_week_item_id:isGlobal?null:itemId};
      const {error}=await sb().from("academic_activity_submissions").insert(payload);
      if(error){if(path)await sb().storage.from("academic-submissions").remove([path]);throw error;}
      toast("Assignment submitted successfully.");renderWeekly(termId);
    }catch(err){toast(err.message||"Could not submit the assignment.","err");}
    return false;
  };

  window.academicOpenSubmission=async id=>{
    try{const row=await call("academic_activity_submissions",sb().from("academic_activity_submissions").select("file_path").eq("id",id).single());if(!row.file_path)throw new Error("No file was attached.");const r=await sb().storage.from("academic-submissions").createSignedUrl(row.file_path,600);if(r.error)throw r.error;window.open(r.data.signedUrl,"_blank","noopener");}catch(e){toast(e.message,"err");}
  };
  window.academicGradeActivitySubmission=async id=>{
    const raw=window.prompt("Score awarded (optional):");if(raw===null)return;
    const score=raw.trim()===""?null:Number(raw);if(score!==null&&(!Number.isFinite(score)||score<0))return toast("Enter a valid non-negative score.","err");
    const feedback=window.prompt("Teacher feedback:")||"";
    try{const {error}=await sb().rpc("grade_academic_activity_submission",{p_submission_id:id,p_score:score,p_feedback:feedback});if(error)throw error;toast("Assignment reviewed.");window.academicOpenTab("weekly");}catch(e){toast(e.message,"err");}
  };
  window.academicOpenWeeklyForTerm=async id=>{try{return await renderWeekly(id);}catch(e){setArea(shell('<section class="ac-panel"><h3>Weekly learning could not be loaded</h3><p class="ac-muted">'+esc(e.message||"Check the school term and weekly learning permissions.")+'</p></section>'),"weekly");}};
  window.academicSaveSchoolItem=async(e,termId)=>{e.preventDefault();try{
    const file=$("acSchoolFile")?.files?.[0]||null,resource_file=await uploadWeeklyResource(file,"school");
    const {error}=await sb().from("school_week_items").insert({school_id:schoolId(),school_academic_term_id:termId,week_number:Number($("acSchoolWeek").value),title:$("acSchoolItemTitle").value.trim(),item_type:$("acSchoolItemType").value,parent_id:$("acSchoolParent").value||null,resource_url:$("acSchoolUrl").value.trim()||null,content_html:$("acSchoolEditor").innerHTML,is_published:$("acSchoolPublish").checked,metadata:resource_file?{resource_file}:{},created_by:profile().id});
    if(error)throw error;toast("School learning division saved.");renderWeekly(termId);
  }catch(e){toast(e.message,"err");}return false;};
  async function renderAssessments(){
    const [global,local,schoolList,subjectList]=await Promise.all([loadGlobalAssessments(),loadSchoolAssessments(),master()?schools():Promise.resolve([]),schoolId()?loadAcademicSubjectCatalog():Promise.resolve([])]);
    const existing=new Set(local.map(x=>x.global_assessment_id));
    questionDrafts=[];
    const create=master()?'<section class="ac-panel"><h3>Create global assessment / examination</h3><form onsubmit="return window.academicCreateAssessment(event)"><div class="ac-grid"><div class="ac-field"><label>Assessment title</label><input id="acExamTitle" required placeholder="End of Term Examination"></div><div class="ac-field"><label>Assessment type</label><select id="acExamType"><option>EXAM</option><option>QUIZ</option><option>DIAGNOSTIC</option><option>MID_TERM</option><option>PRACTICAL</option><option>PROJECT</option><option>ASSIGNMENT</option></select></div><div class="ac-field"><label>Academic term (optional)</label><select id="acExamTerm"><option value="">Not linked</option>'+(await loadTerms()).map(t=>'<option value="'+t.id+'">'+esc(t.title)+' · '+esc(t.academic_year)+'</option>').join("")+'</select></div><div class="ac-field"><label>Duration in minutes (optional)</label><input id="acExamDuration" type="number" min="1" max="600"></div><div class="ac-field"><label>Maximum attempts</label><input id="acExamAttempts" type="number" min="1" max="20" value="1"></div><div class="ac-field"><label>Pass mark (%)</label><input id="acExamPass" type="number" min="0" max="100" value="50"></div><div class="ac-field"><label>Maximum marks for document-based written response</label><input id="acExamDocumentMarks" type="number" min="1" max="1000" value="100"></div></div><div class="ac-field"><label>Instructions</label><textarea id="acExamInstructions"></textarea></div><div class="ac-field"><label>Assign to schools</label><select id="acExamSchools" multiple size="5">'+schoolList.map(s=>'<option value="'+s.id+'">'+esc(s.name)+'</option>').join("")+'</select><p class="ac-muted">Use Ctrl or Command to select multiple schools. Only selected schools will receive this examination.</p></div><section class="ac-panel"><h3>Optional question-paper methods</h3><p class="ac-muted">Choose any one method or combine several. None is compulsory when saving a draft. You may save the assessment first, then add its delivery content before publishing.</p><details class="ac-item"><summary><strong>1. Write or paste a question paper</strong></summary><p class="ac-muted">Type directly or paste formatted content from Word or another editor.</p>'+editorMarkup("acExamQuestionPaper","Write or paste the question paper here. You may include instructions, passages, diagrams, tables and questions.")+'</details><details class="ac-item"><summary><strong>2. Upload question-paper documents</strong></summary><div class="ac-field"><label>PDF, Word, Excel, PowerPoint, text or CSV files (optional)</label><input id="acExamQuestionFiles" type="file" multiple accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.rtf,.odt,.ods"></div></details><details class="ac-item"><summary><strong>3. Use Google Forms</strong></summary><div class="ac-field"><label>Google Forms URL (optional)</label><input id="acExamGoogleForm" type="url" placeholder="https://docs.google.com/forms/... or https://forms.gle/..."><p class="ac-muted">The form is embedded for learners. Google stores its responses; scores do not automatically synchronise to the LMS gradebook.</p></div></details><details class="ac-item"><summary><strong>4. Build individual questions</strong></summary><p class="ac-muted">Add any combination of single-choice, multiple-choice, true/false, short-answer and essay questions. Choose the marking method separately for each question.</p><div class="ac-grid"><div class="ac-field"><label>Question type</label><select id="acDraftType"><option value="SINGLE_CHOICE">Single choice</option><option value="MULTIPLE_CHOICE">Multiple choice</option><option value="TRUE_FALSE">True / False</option><option value="SHORT_ANSWER">Short answer / fill in the blank</option><option value="ESSAY">Essay / extended response</option></select></div><div class="ac-field"><label>Marks</label><input id="acDraftMarks" type="number" min="0.25" step="0.25" value="1"></div><div class="ac-field"><label>Marking method</label><select id="acDraftMarkingMethod"><option value="AUTO_EXACT">Automatic exact / answer-key marking</option><option value="AUTO_KEYWORDS">Automatic keyword marking</option><option value="AUTO_NUMERIC">Automatic numerical tolerance</option><option value="AUTO_RUBRIC">Automatic rubric / criteria marking</option><option value="MANUAL">Teacher marking only</option></select></div></div><div class="ac-field"><label>Question text</label><textarea id="acDraftPrompt" rows="4" placeholder="Write or paste one question here"></textarea></div><div class="ac-grid"><div class="ac-field"><label>Answer options (one per line, for choice questions)</label><textarea id="acDraftOptions" rows="4" placeholder="Option A&#10;Option B&#10;Option C"></textarea></div><div class="ac-field"><label>Correct answer / expected numerical value (use | for multiple correct options)</label><input id="acDraftAnswer" placeholder="Option A or expected answer"></div></div><div class="ac-grid"><div class="ac-field"><label>Accepted keywords / rubric terms (one per line)</label><textarea id="acDraftKeywords" rows="3" placeholder="keyword one&#10;keyword two&#10;keyword three"></textarea></div><div class="ac-field"><label>Numeric tolerance (optional)</label><input id="acDraftTolerance" type="number" min="0" step="any" value="0"></div></div><label><input type="checkbox" id="acDraftPartialCredit"> Allow partial marks for multiple-choice answers</label><div class="ac-row"><button type="button" class="btn" onclick="window.academicAddQuestionDraft()">Add question to assessment</button><button type="button" class="btn" onclick="window.academicClearQuestionDraft()">Clear question fields</button></div><div id="acDraftQuestionList" class="ac-list"><p class="ac-muted">No structured questions added yet. Other paper methods remain available.</p></div></details><details class="ac-item"><summary><strong>5. Add an optional scoring guide</strong></summary><p class="ac-muted">Only the Root Master Super Admin controls the global scoring guide. Upload a guide or write/paste it below. It remains private from learners and is available to authorised assessment staff.</p><div class="ac-field"><label>Upload scoring guide (PDF, Word, Excel, PowerPoint, text or CSV; optional)</label><input id="acExamRubricFiles" type="file" multiple accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.rtf,.odt,.ods"></div><div class="ac-field"><label>Write or paste scoring guide (optional)</label>'+editorMarkup("acExamRubricEditor","Write or paste marking criteria, grade descriptors and mark allocations here.")+'</div></details></section><button class="btn primary">Create global assessment and assign schools</button></form></section>':'';
    const published=global.filter(a=>a.status==="PUBLISHED");
    const available=published.filter(a=>!existing.has(a.id));
    const globalCatalog=master()?'<section class="ac-panel"><h3>Global assessment catalogue</h3><div class="ac-list">'+(global.map(a=>'<article class="ac-item"><strong>'+esc(a.title)+'</strong><span class="ac-pill">'+esc(a.status)+'</span><p class="ac-muted">'+esc(a.assessment_type)+' · '+a.max_attempts+' attempt(s) · Pass '+a.pass_mark+'% · '+(a.question_documents?.length||0)+' question document(s)'+(a.google_form_url?' · Google Forms linked':'')+'</p>'+(a.status==="DRAFT"?'<button class="btn success" onclick="window.academicPublishAssessment(&quot;'+a.id+'&quot;)">Publish to assigned schools</button>':'')+'</article>').join("")||'<p class="ac-muted">No global assessments created yet.</p>')+'</div></section>':' ';
    const schoolCatalog=!master()?'<section class="ac-panel"><h3>Global assessments available to this school</h3><div class="ac-list">'+(available.map(a=>'<article class="ac-item"><strong>'+esc(a.title)+'</strong><span class="ac-pill">'+esc(a.assessment_type)+'</span><p class="ac-muted">'+(a.duration_minutes||"Flexible")+' minutes · '+a.max_attempts+' attempt(s) · Pass mark '+a.pass_mark+'%</p><button class="btn primary" onclick="window.academicReceiveAssessment(\''+a.id+'\')">Receive examination</button></article>').join("")||'<p class="ac-muted">No new examinations have been assigned to this school.</p>')+'</div></section>':'';
    const localList='<section class="ac-panel"><h3>School assessment schedule</h3><div class="ac-list">'+(local.map(a=>'<article class="ac-item"><strong>'+esc(a.title)+'</strong><span class="ac-pill">'+esc(a.status)+'</span><p class="ac-muted">'+(a.available_from?new Date(a.available_from).toLocaleString():"Not scheduled")+' · '+(a.duration_minutes||"Flexible")+' minutes</p>' +(manageAssessments()?'<button class="btn" onclick="window.academicViewRootGuide(&quot;'+a.id+'&quot;)">View Root scoring guide</button>':"")+(master()?'<button class="btn" onclick="window.academicEditGlobalGuide(&quot;'+a.global_assessment_id+'&quot;)">Edit Root scoring guide</button>':"")+(manageAssessments()?'<form class="ac-grid" onsubmit="return window.academicScheduleAssessment(event,\''+a.id+'\')"><div class="ac-field"><label>Opens</label><input type="datetime-local" id="acOpen_'+a.id+'" value="'+(a.available_from?new Date(a.available_from).toISOString().slice(0,16):'')+'" required></div><div class="ac-field"><label>Closes</label><input type="datetime-local" id="acClose_'+a.id+'" value="'+(a.available_until?new Date(a.available_until).toISOString().slice(0,16):'')+'" required></div><div class="ac-field"><label>School pass mark (%)</label><input type="number" min="0" max="100" id="acPass_'+a.id+'" value="'+a.pass_mark+'" required></div><div class="ac-field"><label>Subject for consolidated reports (optional)</label><select id="acSubject_'+a.id+'"><option value="">Not linked</option>'+subjectList.map(s=>'<option value="'+s.id+'" '+(a.subject_id===s.id?'selected':'')+'>'+esc(s.display_label)+'</option>').join("")+'</select></div><button class="btn primary">Save schedule and publish</button></form>':'')+'</article>').join("")||'<p class="ac-muted">No examinations have been received yet.</p>')+'</div></section>';
    setArea(shell(create+globalCatalog+schoolCatalog+localList,"assessments"));
  }
  window.academicPublishAssessment=async id=>{if(!master())return toast("Only the Root Master Super Admin can publish global assessments.","err");try{const [targets,assessment,questions]=await Promise.all([sb().from("global_assessment_targets").select("id").eq("assessment_id",id),sb().from("global_assessments").select("question_documents,question_html,google_form_url").eq("id",id).single(),sb().from("assessment_questions").select("id").eq("assessment_id",id)]);if(targets.error)throw targets.error;if(assessment.error)throw assessment.error;if(questions.error)throw questions.error;if(!targets.data?.length)throw new Error("Assign this examination to at least one school before publishing.");if(!questions.data?.length&&!(assessment.data.question_documents||[]).length&&!String(assessment.data.question_html||"").replace(/<[^>]*>/g,"").trim()&&!assessment.data.google_form_url)throw new Error("Before publishing, add at least one method: written/pasted paper, uploaded question document, Google Form or structured questions.");const {error}=await sb().from("global_assessments").update({status:"PUBLISHED",updated_at:new Date().toISOString()}).eq("id",id);if(error)throw error;toast("Global assessment published to assigned schools.");renderAssessments();}catch(e){toast(e.message,"err");}};
  window.academicClearQuestionDraft=()=>{["acDraftPrompt","acDraftOptions","acDraftAnswer","acDraftKeywords"].forEach(id=>{if($(id))$(id).value="";});if($("acDraftTolerance"))$("acDraftTolerance").value="0";if($("acDraftPartialCredit"))$("acDraftPartialCredit").checked=false;};
  window.academicAddQuestionDraft=()=>{
    const type=$("acDraftType").value,prompt=$("acDraftPrompt").value.trim(),marks=Number($("acDraftMarks").value)||1,method=$("acDraftMarkingMethod").value,keywords=$("acDraftKeywords").value.split(/\r?\n/).map(x=>x.trim()).filter(Boolean),tolerance=Number($("acDraftTolerance").value)||0;
    if(!prompt)return toast("Write or paste the question before adding it.","err");
    if(!Number.isFinite(marks)||marks<=0)return toast("Question marks must be greater than zero.","err");
    const labels=$("acDraftOptions").value.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
    const answerText=$("acDraftAnswer").value.trim();
    let options=[],correct_answer=null;
    const manual=method==="MANUAL";
    if(type==="SINGLE_CHOICE"||type==="MULTIPLE_CHOICE"){
      if(labels.length<2)return toast("Enter at least two answer options, one per line.","err");
      options=labels.map((label,i)=>({value:label,label}));
      if(!answerText&&!manual)return toast("Enter the correct answer or choose teacher marking only.","err");
      if(manual)correct_answer=null;
      if(!manual&&type==="SINGLE_CHOICE"){
        if(!labels.includes(answerText))return toast("The correct answer must match one of the listed options.","err");
        correct_answer=answerText;
      }else if(!manual){
        const answers=answerText.split("|").map(x=>x.trim()).filter(Boolean);
        if(!answers.length||answers.some(x=>!labels.includes(x)))return toast("Every correct answer must match one of the listed options.","err");
        correct_answer=answers;
      }
    }else if(type==="TRUE_FALSE"){
      options=[{value:"true",label:"True"},{value:"false",label:"False"}];
      if(!manual&&!["true","false"].includes(answerText.toLowerCase()))return toast("For automatic True / False marking, enter true or false.","err");
      correct_answer=manual?null:answerText.toLowerCase();
    }else if(type==="SHORT_ANSWER"){
      if(!manual&&method==="AUTO_EXACT"&&!answerText)return toast("Enter the expected short answer for exact marking.","err");
      if(!manual&&method==="AUTO_KEYWORDS"&&!keywords.length)return toast("Enter accepted keywords for keyword marking.","err");
      if(!manual&&method==="AUTO_NUMERIC"&&(!answerText||!Number.isFinite(Number(answerText))))return toast("Enter the expected numerical answer.","err");
      if(!manual&&method==="AUTO_RUBRIC"&&!keywords.length)return toast("Enter rubric keywords for criteria marking.","err");
      correct_answer=answerText?{text:answerText}:null;
    }else if(type==="ESSAY"){
      if(!manual&&method!=="AUTO_RUBRIC")return toast("For essays, choose automatic rubric marking or teacher marking.","err");
      if(!manual&&!keywords.length)return toast("Enter criterion keywords for automatic essay marking.","err");
      correct_answer=null;
    }
    const rubric={marking_method:manual?"MANUAL":method,partial_credit:!!$("acDraftPartialCredit")?.checked,tolerance,criteria:keywords.map(k=>({label:k,keywords:[k],points:Number((marks/Math.max(1,keywords.length)).toFixed(4))}))};
    questionDrafts.push({question_type:type,prompt_html:textToHtml(prompt),options,correct_answer,rubric,marks,required:true});
    window.academicClearQuestionDraft();
    const list=$("acDraftQuestionList");
    if(list)list.innerHTML=questionDrafts.map((q,i)=>'<article class="ac-item"><div class="ac-row"><strong>Question '+(i+1)+'</strong><span class="ac-pill">'+esc(q.question_type)+'</span><span class="ac-pill">'+q.marks+' marks</span><button type="button" class="btn" onclick="window.academicRemoveQuestionDraft('+i+')">Remove</button></div><p class="ac-muted">'+esc(new DOMParser().parseFromString(q.prompt_html,"text/html").body.textContent)+'</p></article>').join("");
  };
  window.academicRemoveQuestionDraft=index=>{
    questionDrafts.splice(Number(index),1);
    const list=$("acDraftQuestionList");
    if(list)list.innerHTML=questionDrafts.map((q,i)=>'<article class="ac-item"><div class="ac-row"><strong>Question '+(i+1)+'</strong><span class="ac-pill">'+esc(q.question_type)+'</span><span class="ac-pill">'+q.marks+' marks</span><button type="button" class="btn" onclick="window.academicRemoveQuestionDraft('+i+')">Remove</button></div><p class="ac-muted">'+esc(new DOMParser().parseFromString(q.prompt_html,"text/html").body.textContent)+'</p></article>').join("")||'<p class="ac-muted">No structured questions added yet.</p>';
  };
  window.academicCreateAssessment=async e=>{e.preventDefault();if(!master())return false;let createdId=null,uploaded=[];
    try{
      const targets=[...$("acExamSchools").selectedOptions].map(o=>o.value);
      const files=[...($("acExamQuestionFiles")?.files||[])];
      const paperHtml=safeHtml($("acExamQuestionPaper")?.innerHTML||"");
      const googleForm=validGoogleFormUrl($("acExamGoogleForm").value);
      if($("acExamGoogleForm").value.trim()&&!googleForm)throw new Error("Enter a valid Google Forms URL beginning with docs.google.com/forms/ or forms.gle/.");
      if(!questionDrafts.length&&!files.length&&!paperHtml.replace(/<[^>]*>/g,"").trim()&&!googleForm)throw new Error("Choose at least one optional delivery method: write or paste a paper, upload a document, add a Google Form, or build questions.");
      // Every individual method and every scoring guide remains optional; choose at least one learner-facing delivery method.
      const exam=await call("global_assessments",sb().from("global_assessments").insert({title:$("acExamTitle").value.trim(),assessment_type:$("acExamType").value,term_id:$("acExamTerm").value||null,instructions:$("acExamInstructions").value,duration_minutes:Number($("acExamDuration").value)||null,max_attempts:Number($("acExamAttempts").value)||1,pass_mark:Number($("acExamPass").value)||0,status:"DRAFT",created_by:profile().id}).select("*").single());
      createdId=exam.id;
      let questions=[...questionDrafts];
      if(!questions.length&&(files.length||paperHtml.replace(/<[^>]*>/g,"").trim())){
        questions=[{question_type:"ESSAY",prompt_html:"<p>Read the attached or displayed question paper carefully. Write your complete responses in the answer area.</p>",options:[],correct_answer:null,rubric:{},marks:Number($("acExamDocumentMarks").value)||100,question_order:1,required:true}];
      }
      if(questions.length){
        const payload=questions.map((q,i)=>({assessment_id:exam.id,question_type:q.question_type,prompt_html:q.prompt_html,options:q.options||[],correct_answer:q.correct_answer??null,rubric:q.rubric||{},marks:Number(q.marks)||1,question_order:i+1,required:q.required!==false}));
        const qr=await sb().from("assessment_questions").insert(payload);if(qr.error)throw qr.error;
      }
      const documents=[];
      for(const file of files){const doc=await uploadAssessmentResource(file,"global",exam.id,"questions");documents.push(doc);uploaded.push(doc.path);}
      const rubricFiles=[...($("acExamRubricFiles")?.files||[])],rubricDocuments=[];
      for(const file of rubricFiles){const guide=await uploadAssessmentResource(file,"global",exam.id,"rubrics");rubricDocuments.push(guide);uploaded.push(guide.path);}
      const rubricHtml=safeHtml($("acExamRubricEditor")?.innerHTML||"");
      const update={question_documents:documents,question_html:paperHtml,google_form_url:googleForm||null};
      const saved=await sb().from("global_assessments").update(update).eq("id",exam.id);if(saved.error)throw saved.error;
      if(rubricDocuments.length||rubricHtml.replace(/<[^>]*>/g,"").trim()){
        const guide=await sb().from("global_assessment_marking_guides").upsert({assessment_id:exam.id,rubric_documents:rubricDocuments,rubric_html:rubricHtml,created_by:profile().id,updated_at:new Date().toISOString()},{onConflict:"assessment_id"});
        if(guide.error)throw guide.error;
      }
      if(targets.length){const tr=await sb().from("global_assessment_targets").insert(targets.map(school_id=>({assessment_id:exam.id,school_id,published:true,assigned_by:profile().id})));if(tr.error)throw tr.error;}
      toast("Assessment draft created. Publish it when the question paper, documents and school assignments are ready.");renderAssessments();
    }catch(err){
      if(uploaded.length)await sb().storage.from("academic-assessment-resources").remove(uploaded);
      if(createdId)console.error("Assessment draft needs review after an incomplete save:",createdId,err);
      toast(err.message||"Could not create the assessment.","err");
    }return false;
  };

  window.academicViewRootGuide=async id=>{
    if(!master()&&!manageAssessments())return toast("You are not authorised to view this assessment scoring guide.","err");
    try{
      const assessment=await call("school_assessments",sb().from("school_assessments").select("title,global_assessment_id").eq("id",id).eq("school_id",schoolId()).single());
      const {data:guide,error}=await sb().from("global_assessment_marking_guides").select("rubric_documents,rubric_html").eq("assessment_id",assessment.global_assessment_id).maybeSingle();if(error)throw error;
      const links=await Promise.all((guide?.rubric_documents||[]).map(async d=>({doc:d,url:await signedAssessmentDocument(d)})));
      const files=links.map(x=>'<p><a target="_blank" rel="noopener noreferrer" href="'+esc(x.url)+'">Open Root Master scoring guide: '+esc(x.doc.name||"document")+'</a></p>').join("");
      setArea(shell('<section class="ac-panel"><h3>Root Master scoring guide · '+esc(assessment.title)+'</h3><p class="ac-muted">This guide is centrally controlled by the Root Master Super Admin. School staff can view it but cannot change it.</p>'+(guide?.rubric_html?'<div class="ac-content">'+safeHtml(guide.rubric_html)+'</div>':'<p class="ac-muted">No written scoring guide was attached.</p>')+files+'<button type="button" class="btn" onclick="window.academicOpenTab(\'assessments\')">Back to assessments</button></section>',"assessments"));
    }catch(e){toast(e.message||"Could not load the Root Master scoring guide.","err");}
  };
  window.academicEditGlobalGuide=async assessmentId=>{
    if(!master())return toast("Only the Root Master Super Admin can edit the global scoring guide.","err");
    try{
      const {data:guide,error}=await sb().from("global_assessment_marking_guides").select("rubric_documents,rubric_html").eq("assessment_id",assessmentId).maybeSingle();if(error)throw error;
      const docs=await Promise.all((guide?.rubric_documents||[]).map(async d=>({doc:d,url:await signedAssessmentDocument(d)})));
      const list=docs.map(x=>'<p>'+esc(x.doc.name||"Scoring guide")+' · <a target="_blank" rel="noopener noreferrer" href="'+esc(x.url)+'">Open document</a></p>').join("");
      setArea(shell('<section class="ac-panel"><h3>Edit Root Master scoring guide</h3><p class="ac-muted">This global guide is private from learners. Delegated school assessment managers can view it, but only the Root Master Super Admin can update it.</p><form onsubmit="return window.academicSaveGlobalGuide(event,\''+assessmentId+'\')"><div class="ac-field"><label>Add scoring-guide documents (optional)</label><input id="acGlobalGuideFiles" type="file" multiple accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.rtf,.odt,.ods"></div>'+list+'<div class="ac-field"><label>Write or paste scoring guide (optional)</label><div id="acGlobalGuideEditor" class="ac-editor" contenteditable="true">'+safeHtml(guide?.rubric_html||"")+'</div></div><button class="btn primary">Save Root scoring guide</button><button type="button" class="btn" onclick="window.academicOpenTab(\'assessments\')">Back to assessments</button></form></section>',"assessments"));
    }catch(e){toast(e.message||"Could not open the Root Master scoring guide editor.","err");}
  };
  window.academicSaveGlobalGuide=async(e,assessmentId)=>{
    e.preventDefault();if(!master())return toast("Only the Root Master Super Admin can save the global scoring guide.","err");
    const uploaded=[];
    try{
      const {data:current,error:readError}=await sb().from("global_assessment_marking_guides").select("rubric_documents").eq("assessment_id",assessmentId).maybeSingle();if(readError)throw readError;
      const docs=[...(current?.rubric_documents||[])];
      for(const file of [...($("acGlobalGuideFiles")?.files||[])]){const item=await uploadAssessmentResource(file,"global",assessmentId,"rubrics");docs.push(item);uploaded.push(item.path);}
      const rubricHtml=safeHtml($("acGlobalGuideEditor")?.innerHTML||"");
      const {error}=await sb().from("global_assessment_marking_guides").upsert({assessment_id:assessmentId,rubric_documents:docs,rubric_html:rubricHtml,created_by:profile().id,updated_at:new Date().toISOString()},{onConflict:"assessment_id"});if(error)throw error;
      toast("Root Master scoring guide saved.");return renderAssessments();
    }catch(error){if(uploaded.length)await sb().storage.from("academic-assessment-resources").remove(uploaded);toast(error.message||"Could not save the Root Master scoring guide.","err");}
    return false;
  };
  window.academicEditRubric=async id=>{
    if(!master())return toast("Only the Root Master Super Admin can change assessment scoring guides.","err");
    try{
      const a=await call("school_assessments",sb().from("school_assessments").select("title,global_assessment_id,rubric_document,rubric_html").eq("id",id).single());
      const {data:globalGuide,error:globalGuideError}=await sb().from("global_assessment_marking_guides").select("rubric_documents,rubric_html").eq("assessment_id",a.global_assessment_id).maybeSingle();if(globalGuideError)throw globalGuideError;
      const qs=await call("assessment_questions",sb().from("assessment_questions").select("id,question_type,prompt_html,marks,rubric").eq("assessment_id",a.global_assessment_id).order("question_order"));
      const old=await call("school_assessment_rubrics",sb().from("school_assessment_rubrics").select("question_id,marks,rubric").eq("school_assessment_id",id));
      const rows=qs.map(q=>{const x=old.find(v=>v.question_id===q.id);return {question_id:q.id,marks:x?.marks??q.marks,rubric:x?.rubric??q.rubric};});
      const rubricUrl=a.rubric_document?.path?await signedAssessmentDocument(a.rubric_document):"";
      const globalGuideLinks=await Promise.all((globalGuide?.rubric_documents||[]).map(async d=>({doc:d,url:await signedAssessmentDocument(d)})));
      const globalGuideHtml=(globalGuide?.rubric_html?'<div class="ac-content">'+safeHtml(globalGuide.rubric_html)+'</div>':"")+globalGuideLinks.map(x=>'<p><a target="_blank" rel="noopener noreferrer" href="'+esc(x.url)+'">Open Root Master scoring guide: '+esc(x.doc.name||"document")+'</a></p>').join("");
      const existing=a.rubric_document?.name?'<p class="ac-muted">Current rubric document: '+esc(a.rubric_document.name)+(rubricUrl?' · <a target="_blank" rel="noopener noreferrer" href="'+esc(rubricUrl)+'">Open current document</a>':'')+'</p>':"";
      const html="<section class='ac-panel'><h3>Teacher marking rubric · "+esc(a.title)+"</h3><p class='ac-muted'>The Root Master Super Admin controls the global assessment and its scoring guide. Any school-level rubric override remains optional and subject to delegated permissions.</p>"+globalGuideHtml+"<form onsubmit='return window.academicSaveRubric(event,&quot;"+id+"&quot;)'><div class='ac-field'><label>Upload rubric document (optional)</label><input id='acRubricFile' type='file' accept='.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.rtf,.odt,.ods'></div>"+existing+"<div class='ac-field'><label>Write or paste rubric instructions (optional)</label><div id='acRubricEditor' class='ac-editor' contenteditable='true' data-placeholder='Write or paste the marking guide, criteria, grade descriptors and mark allocation here.'>"+safeHtml(a.rubric_html||"")+"</div></div><details class='ac-panel'><summary>Advanced per-question scoring criteria</summary><p class='ac-muted'>These structured values support automatic keyword marking. You do not need to edit this section when uploading a rubric document.</p><textarea id='acRubricJson' rows='12'>"+esc(JSON.stringify(rows,null,2))+"</textarea></details><button class='btn primary'>Save teacher rubric</button></form></section>";
      setArea(shell(html,"assessments"));
    }catch(e){toast(e.message,"err");}
  };
  window.academicSaveRubric=async(e,id)=>{
    e.preventDefault();if(!master())return toast("Only the Root Master Super Admin can change assessment scoring guides.","err");
    try{
      const raw=$("acRubricJson")?.value.trim()||"[]",rows=JSON.parse(raw);
      if(!Array.isArray(rows))throw new Error("Advanced scoring criteria must be a valid list.");
      const current=await call("school_assessments",sb().from("school_assessments").select("rubric_document").eq("id",id).eq("school_id",schoolId()).single());
      const file=$("acRubricFile")?.files?.[0]||null;
      const rubricDocument=file?await uploadAssessmentResource(file,"school",id,"rubric"):(current.rubric_document||null);
      const rubricHtml=safeHtml($("acRubricEditor")?.innerHTML||"");
      const update=await sb().from("school_assessments").update({rubric_document:rubricDocument,rubric_html:rubricHtml}).eq("id",id).eq("school_id",schoolId());
      if(update.error)throw update.error;
      if(rows.length){
        const payload=rows.map(r=>({school_assessment_id:id,question_id:r.question_id,marks:Number(r.marks),rubric:r.rubric||{},created_by:profile().id,updated_at:new Date().toISOString()}));
        const {error}=await sb().from("school_assessment_rubrics").upsert(payload,{onConflict:"school_assessment_id,question_id"});
        if(error)throw error;
      }
      toast("Teacher rubric saved, including the uploaded document or written guidance.");renderAssessments();
    }catch(e){toast(e.message,"err");}
    return false;
  };
  window.academicReceiveAssessment=async id=>{try{const a=await call("global_assessments",sb().from("global_assessments").select("*").eq("id",id).single());const terms=await loadSchoolTerms();const linkedTerm=a.term_id?terms.find(t=>t.global_term_id===a.term_id):null;if(a.term_id&&!linkedTerm)throw new Error("Receive the matching academic term before receiving this term examination.");const {error}=await sb().from("school_assessments").insert({school_id:schoolId(),global_assessment_id:id,school_academic_term_id:linkedTerm?.id||null,title:a.title,duration_minutes:a.duration_minutes,max_attempts:a.max_attempts,pass_mark:a.pass_mark,status:"RECEIVED",received_by:profile().id});if(error&&error.code!=="23505")throw error;toast("Examination received. Schedule it before publishing to learners.");renderAssessments();}catch(e){toast(e.message,"err");}};
  window.academicScheduleAssessment=async(e,id)=>{e.preventDefault();try{const from=$("acOpen_"+id).value,to=$("acClose_"+id).value;if(new Date(to)<=new Date(from))throw new Error("The closing date must be after the opening date.");const {error}=await sb().from("school_assessments").update({available_from:new Date(from).toISOString(),available_until:new Date(to).toISOString(),pass_mark:Number($("acPass_"+id).value),subject_id:$("acSubject_"+id)?.value||null,status:"PUBLISHED"}).eq("id",id).eq("school_id",schoolId());if(error)throw error;toast("Assessment published on the school schedule.");renderAssessments();}catch(e){toast(e.message,"err");}return false;};
  async function renderResults(){
    const academicUnit=["COLLEGE","UNIVERSITY"].includes(String(state().schoolNature||"").toUpperCase())?"courses":"subjects";
    const academicUnitSingular=academicUnit==="courses"?"course":"subject";
    if(!schoolId())return setArea(shell("<section class=\"ac-panel\">Select a school workspace to view results.</section>"),"results");
    try{
      let q=sb().from("assessment_attempts").select("id,school_assessment_id,learner_id,attempt_number,status,score,objective_score,written_score,max_score,percentage,grade,passed,feedback,submitted_at").eq("school_id",schoolId()).order("submitted_at",{ascending:false}).limit(150);
      if(learner())q=q.eq("learner_id",profile().id);
      const rows=await call("assessment_attempts",q);
      const assessmentIds=[...new Set(rows.map(r=>r.school_assessment_id))],learnerIds=[...new Set(rows.map(r=>r.learner_id))];
      const [assessments,profiles,local]=await Promise.all([
        assessmentIds.length?call("school_assessments",sb().from("school_assessments").select("id,title,school_academic_term_id,subject_id").in("id",assessmentIds)):Promise.resolve([]),
        !learner()&&learnerIds.length?call("profiles",sb().from("profiles").select("id,name,email").in("id",learnerIds)):Promise.resolve([]),
        loadSchoolTerms()
      ]);
      const assessmentMap=Object.fromEntries(assessments.map(x=>[x.id,x])),profileMap=Object.fromEntries(profiles.map(x=>[x.id,x]));
      let resultSubjectLabels=new Map();
      if(assessments.some(item=>item.subject_id)){
        try{resultSubjectLabels=new Map((await loadAcademicSubjectCatalog()).map(subject=>[subject.id,subject.display_label]));}
        catch(subjectError){console.warn("Could not load class-aware subject labels for results:",subjectError);}
      }
      const body='<section class="ac-panel"><h3>Assessment results</h3><p class="ac-muted">Objective questions are marked automatically. Written responses remain pending until an authorised teacher completes the rubric-based review.</p><div class="ac-list">'+(rows.map(r=>'<article class="ac-item"><strong>'+esc(assessmentMap[r.school_assessment_id]?.title||"Assessment")+'</strong><span class="ac-pill">'+esc(r.status)+'</span><p class="ac-muted">'+(resultSubjectLabels.get(assessmentMap[r.school_assessment_id]?.subject_id)?'Subject: '+esc(resultSubjectLabels.get(assessmentMap[r.school_assessment_id].subject_id))+' · ':"")+(learner()?"":esc(profileMap[r.learner_id]?.name||profileMap[r.learner_id]?.email||"Learner")+" · ")+'Attempt '+r.attempt_number+' · '+(r.submitted_at?new Date(r.submitted_at).toLocaleString():"In progress")+'</p><strong>'+(r.score??"—")+' / '+(r.max_score??"—")+' · '+(r.percentage??"—")+'% · '+esc(r.grade||"Pending")+' · '+(r.passed===true?"PASS":r.passed===false?"NOT PASSED":"PENDING")+'</strong>'+(r.feedback?'<p class="ac-muted">'+esc(r.feedback)+'</p>':"")+(manageResults()&&r.status==="PENDING_REVIEW"?'<button class="btn primary" onclick="window.academicGradeAttempt(\''+r.id+'\','+(Number(r.max_score||0)-Number(r.objective_score||0))+')">Review written responses</button>':"")+'</article>').join("")||'<p class="ac-muted">No assessment results are available yet.</p>')+'</div></section>';
      let docQuery=sb().from("academic_documents").select("*").eq("school_id",schoolId()).order("generated_at",{ascending:false}).limit(30);if(learner())docQuery=docQuery.eq("learner_id",profile().id);
      const docs=await call("academic_documents",docQuery);
      const docHtml='<section class="ac-panel"><h3>Reports, pass-slips and certificates</h3><div class="ac-list">'+(docs.map(d=>'<article class="ac-item"><strong>'+esc(d.document_type)+' · '+esc(d.document_number)+'</strong><p class="ac-muted">'+new Date(d.generated_at).toLocaleString()+'</p><button class="btn" onclick="window.academicPrintSavedDocument(\''+d.id+'\')">Print / Save PDF</button><button class="btn" onclick="window.academicExportSavedDocument(&quot;'+d.id+'&quot;,&quot;xls&quot;)">Excel</button><button class="btn" onclick="window.academicExportSavedDocument(&quot;'+d.id+'&quot;,&quot;csv&quot;)">CSV</button><button class="btn" onclick="window.academicExportSavedDocument(&quot;'+d.id+'&quot;,&quot;json&quot;)">JSON</button></article>').join("")||'<p class="ac-muted">No academic documents have been generated for this account.</p>')+'</div></section>';
      const subjectCatalog=(canManageResults()||learner())?await loadAcademicSubjectCatalog():[];
      const termOptions='<option value="">All terms / no term</option>'+local.map(t=>'<option value="'+t.id+'">'+esc(t.title)+' · '+esc(t.academic_year)+'</option>').join("");
      const subjectOptions=subjectCatalog.map(s=>'<option value="'+s.id+'">'+esc(s.display_label)+'</option>').join("");
      let learnerRegistrationPanel="";
      // Preserve the legacy CI invariant label: Register your subjects.
      if(learner()){
        const own=await call("academic_learner_subjects",sb().from("academic_learner_subjects").select("id,subject_id,school_academic_term_id,registration_type,registered_at").eq("school_id",schoolId()).eq("learner_id",profile().id).order("registered_at",{ascending:false}));
        const labels=new Map(subjectCatalog.map(s=>[s.id,s.display_label]));
        const sessionGroups=new Map();
        own.forEach(r=>{
          const term=r.school_academic_term_id?local.find(t=>t.id===r.school_academic_term_id):null;
          const key=r.school_academic_term_id||"__general__";
          if(!sessionGroups.has(key))sessionGroups.set(key,{id:key,title:term?(term.title+" · "+term.academic_year):"General registrations",items:[]});
          sessionGroups.get(key).items.push(r);
        });
        const sessionList=[...sessionGroups.values()];
        const portfolioCards=group=>group.items.map(r=>{
          const subjectName=labels.get(r.subject_id)||"Registered subject";
          const date=r.registered_at?new Date(r.registered_at).toLocaleDateString():"";
          const registrationMeta=(r.registration_type&&r.registration_type!=="NORMAL"?r.registration_type.replace(/_/g," "):"Registered subject")+(date?" · "+date:"");
          return '<details class="ac-portfolio-card"><summary class="ac-portfolio-card-head"><strong>'+esc(subjectName)+'</strong><small>'+esc(registrationMeta)+' · Open subject divisions</small></summary><div class="ac-portfolio-card-body">'+
            '<button class="ac-portfolio-division" type="button" onclick="window.academicOpenTab(\'weekly\')"><span class="ac-portfolio-division-icon">📚</span><span><strong>Learning content</strong><small>Weekly topics, notes and learning resources</small></span></button>'+
            '<button class="ac-portfolio-division" type="button" onclick="window.academicOpenTab(\'assessments\')"><span class="ac-portfolio-division-icon">📝</span><span><strong>Activities & assessments</strong><small>Assignments, quizzes and assessment activities</small></span></button>'+
            '<button class="ac-portfolio-division" type="button" onclick="window.academicOpenTab(\'results\')"><span class="ac-portfolio-division-icon">📊</span><span><strong>Results & progress</strong><small>Marks, feedback and academic records</small></span></button>'+
            '</div></details>';
        }).join("");
        const portfolioPageHtml=sessionList.map((group,index)=>
          '<section class="ac-portfolio-session" id="acPortfolioSession_'+index+'" '+(index===0?'':'hidden')+'><div class="ac-portfolio-head"><div><h4>'+esc(group.title)+'</h4><p class="ac-muted">'+group.items.length+' registered '+academicUnit+'</p></div><span class="ac-pill">Session '+(index+1)+' / '+sessionList.length+'</span></div><div class="ac-portfolio-grid">'+portfolioCards(group)+'</div></section>'
        ).join("");
        learnerRegistrationPanel='<section class="ac-panel ac-portfolio" aria-label="Learner portfolio"><div class="ac-portfolio-head"><div><h3>🎓 My Learning Portfolio</h3><p class="ac-muted">All registered '+academicUnit+' organized into session pages. Open a subject to access its learning divisions.</p></div></div><nav class="ac-portfolio-sessions" aria-label="Portfolio sessions">'+sessionList.map((g,index)=>'<button class="ac-session-btn '+(index===0?'active':'')+'" type="button" onclick="window.academicPortfolioPage('+index+')">'+esc(g.title)+'</button>').join("")+'</nav>'+portfolioPageHtml+'<div class="ac-portfolio-paging"><button class="btn" type="button" onclick="window.academicPortfolioMove(-1)">← Previous session</button><span class="ac-muted" id="acPortfolioPageStatus">Session 1 of '+sessionList.length+'</span><button class="btn" type="button" onclick="window.academicPortfolioMove(1)">Next session →</button></div></section><section class="ac-panel" aria-label="Register additional subjects"><h3>➕ Register your '+academicUnit+'</h3><p class="ac-muted">Add registrations to your current session or select a new academic term. A portfolio page appears automatically for each new session you register in.</p><form onsubmit="return window.academicRegisterSubject(event)"><div class="ac-field"><label>'+academicUnit.charAt(0).toUpperCase()+academicUnit.slice(1)+' (select one or more)</label><select id="acLearnerSubjects" multiple size="7" required>'+subjectOptions+'</select><p class="ac-muted">Hold Ctrl on a computer to select multiple subjects.</p></div><div class="ac-field"><label>Academic term / session</label><select id="acLearnerTerm">'+termOptions+'</select></div><button class="btn primary" type="submit">Register selected subjects</button></form></section>';
      }
      const generator=canManageResults()?'<section class="ac-panel"><h3>Register learner '+academicUnit+' / special programmes</h3><p class="ac-muted">Register every subject the learner is taking. For a special course, project or school-designated programme, choose its type and enter the school-approved programme name.</p><form onsubmit="return window.academicRegisterSubject(event)"><div class="ac-grid"><div class="ac-field"><label>Learner email</label><input id="acRegLearnerEmail" type="email" required></div><div class="ac-field"><label>'+academicUnitSingular.charAt(0).toUpperCase()+academicUnitSingular.slice(1)+'</label><select id="acRegSubject" required>'+subjectOptions+'</select></div><div class="ac-field"><label>Academic term</label><select id="acRegTerm">'+termOptions+'</select></div><div class="ac-field"><label>Registration type</label><select id="acRegType"><option value="NORMAL">Normal academic subject</option><option value="SPECIAL_COURSE">Special course</option><option value="PROJECT">Project</option><option value="SCHOOL_DESIGNATED">School-designated programme</option></select></div><div class="ac-field"><label>Special course / project name (required for special programmes)</label><input id="acRegProgramme" placeholder="e.g. Certificate in Digital Literacy"></div></div><button class="btn primary">Register subject for learner</button></form></section><section class="ac-panel"><h3>Enter a '+academicUnitSingular+' result</h3><p class="ac-muted">Different teachers can submit separate assessments for the same learner. Published results are consolidated; drafts are not printed as final marks.</p><form onsubmit="return window.academicRecordSubjectResult(event)"><div class="ac-grid"><div class="ac-field"><label>Learner email</label><input id="acResLearnerEmail" type="email" required></div><div class="ac-field"><label>'+academicUnitSingular.charAt(0).toUpperCase()+academicUnitSingular.slice(1)+'</label><select id="acResSubject" required>'+subjectOptions+'</select></div><div class="ac-field"><label>Academic term</label><select id="acResTerm">'+termOptions+'</select></div><div class="ac-field"><label>Assessment name</label><input id="acResTitle" required placeholder="Mid-term test, practical, project..."></div><div class="ac-field"><label>Marks obtained</label><input id="acResMarks" type="number" min="0" step="0.01" required></div><div class="ac-field"><label>Maximum marks</label><input id="acResMaximum" type="number" min="0.01" step="0.01" required></div></div><div class="ac-field"><label>Teacher comment (optional)</label><textarea id="acResComment"></textarea></div><label><input id="acResPublished" type="checkbox" checked> Publish this result for official records</label><button class="btn primary">Save subject result</button></form></section><section class="ac-panel"><h3>Generate learner academic document</h3><form onsubmit="return window.academicGenerateDocument(event)"><div class="ac-grid"><div class="ac-field"><label>Learner email</label><input id="acDocLearnerEmail" type="email" required placeholder="learner@school.org"></div><div class="ac-field"><label>Term</label><select id="acDocTerm">'+termOptions+'</select></div><div class="ac-field"><label>Document type</label><select id="acDocType"><option value="REPORT">Report</option><option value="PASS_SLIP">Pass-slip</option><option value="CERTIFICATE">Certificate</option></select></div></div><button class="btn primary">Generate official document</button></form></section>':"";
      setArea(shell(learnerRegistrationPanel+generator+body+docHtml,"results"));if(learner())window.academicPortfolioPage(0);
    }catch(e){setArea(shell('<section class="ac-panel"><h3>Results could not be loaded</h3><p class="ac-muted">'+esc(e.message||"Check Academic Centre access and the Supabase migration.")+'</p></section>',"results"));}
  }
  window.academicPortfolioPage=(index)=>{const pages=[...document.querySelectorAll(".ac-portfolio-session")],buttons=[...document.querySelectorAll(".ac-session-btn")];if(!pages.length)return;index=Math.max(0,Math.min(pages.length-1,Number(index)||0));pages.forEach((p,i)=>p.hidden=i!==index);buttons.forEach((b,i)=>b.classList.toggle("active",i===index));const status=document.getElementById("acPortfolioPageStatus");if(status)status.textContent="Session "+(index+1)+" of "+pages.length;const prev=document.querySelector(".ac-portfolio-paging button:first-child"),next=document.querySelector(".ac-portfolio-paging button:last-child");if(prev)prev.disabled=index===0;if(next)next.disabled=index===pages.length-1;};
  window.academicPortfolioMove=(delta)=>{const status=document.getElementById("acPortfolioPageStatus");const match=status?.textContent.match(/Session (\d+) of (\d+)/);if(match)window.academicPortfolioPage(Number(match[1])-1+delta);};
  window.academicGradeAttempt=async(id,maxWritten)=>{const raw=window.prompt("Enter total marks awarded for written responses (maximum "+maxWritten+"):");if(raw===null)return;const score=Number(raw);if(!Number.isFinite(score)||score<0||score>maxWritten)return toast("Enter a valid score within the remaining marks.","err");const feedback=window.prompt("Teacher feedback (optional):")||"";try{const {error}=await sb().rpc("teacher_grade_assessment_attempt",{p_attempt_id:id,p_written_score:score,p_feedback:feedback});if(error)throw error;toast("Written responses graded and final result calculated.");renderResults();}catch(e){toast(e.message,"err");}};
  window.academicRegisterSubject=async e=>{
    e.preventDefault();
    try{
      if(learner()){
        const subjectIds=[...$("acLearnerSubjects").selectedOptions].map(o=>o.value).filter(Boolean);
        if(!subjectIds.length)throw new Error("Select at least one subject.");
        const termId=$("acLearnerTerm").value||null;
        let existingQuery=sb().from("academic_learner_subjects").select("subject_id").eq("school_id",schoolId()).eq("learner_id",profile().id);
        existingQuery=termId?existingQuery.eq("school_academic_term_id",termId):existingQuery.is("school_academic_term_id",null);
        const existing=await call("academic_learner_subjects",existingQuery);
        const already=new Set(existing.map(x=>x.subject_id)),fresh=subjectIds.filter(id=>!already.has(id));
        if(!fresh.length)throw new Error("All selected subjects are already registered for this term.");
        const payload=fresh.map(subject_id=>({school_id:schoolId(),learner_id:profile().id,subject_id,school_academic_term_id:termId,registration_type:"NORMAL",programme_name:null,registered_by:profile().id}));
        const {error}=await sb().from("academic_learner_subjects").insert(payload);
        if(error)throw error;
        toast(fresh.length+" subject(s) registered successfully.");
        return renderResults();
      }
      if(!canManageResults())throw new Error("You are not authorised to register subjects for another learner.");
      const email=$("acRegLearnerEmail").value.trim().toLowerCase();
      const subjectId=$("acRegSubject").value;
      const termId=$("acRegTerm").value||null;
      const registrationType=$("acRegType").value;
      const programmeName=$("acRegProgramme").value.trim();
      if(registrationType!=="NORMAL"&&!programmeName)throw new Error("Name the special course, project or school-designated programme.");
      const learnerProfile=await call("profiles",sb().from("profiles").select("id").eq("school_id",schoolId()).eq("email",email).single());
      const {error}=await sb().from("academic_learner_subjects").insert({
        school_id:schoolId(),learner_id:learnerProfile.id,subject_id:subjectId,
        school_academic_term_id:termId,registration_type:registrationType,
        programme_name:registrationType==="NORMAL"?null:programmeName,registered_by:profile().id
      });
      if(error)throw error;
      toast("Learner subject registration saved.");
      renderResults();
    }catch(err){toast(err.message||"Could not register the learner's subject.","err");}
    return false;
  };
  window.academicRecordSubjectResult=async e=>{
    e.preventDefault();
    try{
      const email=$("acResLearnerEmail").value.trim().toLowerCase();
      const subjectId=$("acResSubject").value;
      const termId=$("acResTerm").value||null;
      const marks=Number($("acResMarks").value),maximum=Number($("acResMaximum").value);
      if(!Number.isFinite(marks)||!Number.isFinite(maximum)||maximum<=0||marks<0||marks>maximum)throw new Error("Enter valid marks: score must be between zero and the maximum marks.");
      const learnerProfile=await call("profiles",sb().from("profiles").select("id").eq("school_id",schoolId()).eq("email",email).single());
      let registrationQuery=sb().from("academic_learner_subjects").select("id").eq("school_id",schoolId()).eq("learner_id",learnerProfile.id).eq("subject_id",subjectId);
      registrationQuery=termId?registrationQuery.eq("school_academic_term_id",termId):registrationQuery.is("school_academic_term_id",null);
      const registration=await call("academic_learner_subjects",registrationQuery.single());
      const {error}=await sb().from("academic_subject_results").insert({
        school_id:schoolId(),registration_id:registration.id,learner_id:learnerProfile.id,
        subject_id:subjectId,school_academic_term_id:termId,
        assessment_title:$("acResTitle").value.trim(),marks,maximum_marks:maximum,
        teacher_id:profile().id,teacher_comment:$("acResComment").value.trim(),
        status:$("acResPublished").checked?"PUBLISHED":"DRAFT"
      });
      if(error)throw error;
      toast("Subject result saved with your teacher account as its author.");
      renderResults();
    }catch(err){toast(err.message||"Could not save the subject result.","err");}
    return false;
  };
  window.academicGenerateDocument=async e=>{e.preventDefault();try{
    const email=$("acDocLearnerEmail").value.trim().toLowerCase(),type=$("acDocType").value,termId=$("acDocTerm").value||null;
    const learnerProfile=await call("profiles",sb().from("profiles").select("id,name,email").eq("school_id",schoolId()).eq("email",email).single());
    let regQuery=sb().from("academic_learner_subjects").select("id,subject_id,school_academic_term_id,registration_type,programme_name,subjects(name)").eq("school_id",schoolId()).eq("learner_id",learnerProfile.id);
    regQuery=termId?regQuery.eq("school_academic_term_id",termId):regQuery;
    const registrations=await call("academic_learner_subjects",regQuery.order("registered_at"));
    const registeredSubjectLabels=new Map((await loadAcademicSubjectCatalog()).map(subject=>[subject.id,subject.display_label]));
    if(!registrations.length)throw new Error("No registered subjects or courses were found for this learner and period.");
    const registrationIds=registrations.map(x=>x.id),subjectIds=registrations.map(x=>x.subject_id);
    const [manualRows,onlineRows,settings,school,term,gradeScale]=await Promise.all([
      call("academic_subject_results",sb().from("academic_subject_results").select("id,registration_id,subject_id,assessment_title,marks,maximum_marks,teacher_id,teacher_comment,submitted_at,status").eq("school_id",schoolId()).eq("learner_id",learnerProfile.id).in("registration_id",registrationIds).eq("status","PUBLISHED").order("submitted_at")),
      call("assessment_attempts",sb().from("assessment_attempts").select("id,score,max_score,percentage,grade,passed,status,submitted_at,school_assessments!inner(title,subject_id,school_academic_term_id)").eq("school_id",schoolId()).eq("learner_id",learnerProfile.id).eq("status","GRADED").in("school_assessments.subject_id",subjectIds)),
      sb().from("academic_document_settings").select("*").eq("school_id",schoolId()).eq("document_type",type).maybeSingle(),
      call("schools",sb().from("schools").select("name,logo_path").eq("id",schoolId()).single()),
      termId?call("school_academic_terms",sb().from("school_academic_terms").select("title,academic_year").eq("id",termId).single()):Promise.resolve(null),
      sb().from("academic_grade_scales").select("grade_rules").eq("school_id",schoolId()).maybeSingle()
    ]);
    if(settings.error)throw settings.error;
    if(gradeScale.error)throw gradeScale.error;
    const online=onlineRows.filter(r=>!termId||r.school_assessments?.school_academic_term_id===termId);
    const teacherIds=[...new Set(manualRows.map(r=>r.teacher_id).filter(Boolean))];
    const teachers=teacherIds.length?await call("profiles",sb().from("profiles").select("id,name,email").in("id",teacherIds)):[];
    const teacherMap=Object.fromEntries(teachers.map(t=>[t.id,t.name||t.email||"Teacher"]));
    const results=registrations.map(reg=>{
      const assessments=[
        ...manualRows.filter(r=>r.registration_id===reg.id).map(r=>({
          assessment:r.assessment_title,score:Number(r.marks),max_score:Number(r.maximum_marks),
          percentage:Number((Number(r.marks)/Number(r.maximum_marks)*100).toFixed(2)),
          teacher:teacherMap[r.teacher_id]||"Teacher",teacher_comment:r.teacher_comment||"",
          date:r.submitted_at,source:"Teacher result"
        })),
        ...online.filter(r=>r.school_assessments?.subject_id===reg.subject_id&&(!reg.school_academic_term_id||r.school_assessments?.school_academic_term_id===reg.school_academic_term_id)).map(r=>({
          assessment:r.school_assessments?.title||"Online assessment",score:r.score,max_score:r.max_score,
          percentage:r.percentage,grade:r.grade,passed:r.passed,date:r.submitted_at,
          teacher:"Online assessment",source:"LMS assessment"
        }))
      ];
      const valid=assessments.filter(a=>Number.isFinite(Number(a.percentage)));
      const totalScore=valid.reduce((sum,a)=>sum+Number(a.score||0),0),totalMaximum=valid.reduce((sum,a)=>sum+Number(a.max_score||0),0);
      const percentage=valid.length&&totalMaximum>0?Number((totalScore/totalMaximum*100).toFixed(2)):null;
      const rules=Array.isArray(gradeScale.data?.grade_rules)?[...gradeScale.data.grade_rules].sort((a,b)=>Number(b.min)-Number(a.min)):[];
      const grade=percentage===null?"—":(rules.find(rule=>percentage>=Number(rule.min))?.grade||"");
      return {
        subject:registeredSubjectLabels.get(reg.subject_id)||reg.subjects?.name||"Registered subject",subject_id:reg.subject_id,
        registration_type:reg.registration_type,programme_name:reg.programme_name,
        status:valid.length?"RESULT RECORDED":"MISSED ASSESSMENT",
        score:valid.length?Number(totalScore.toFixed(2)):null,
        max_score:valid.length?Number(totalMaximum.toFixed(2)):null,
        percentage,grade,assessments:valid
      };
    });
    const available=results.filter(r=>r.percentage!==null);
    const special=registrations.length===1&&registrations[0].registration_type!=="NORMAL";
    if(type==="CERTIFICATE"&&special===false&&registrations.length<2)throw new Error("A normal academic certificate requires more than one registered subject. A single-subject certificate is available for a school-designated special course or project.");
    if(!available.length)throw new Error("No published subject results are available. Save at least one subject result before generating this document.");
    if(type!=="CERTIFICATE"&&registrations.length<2)throw new Error("A report or pass-slip requires more than one registered subject. Single-subject eligibility applies only to a special-course or project Certificate of Merit.");
    const average=Number((available.reduce((sum,r)=>sum+Number(r.percentage),0)/available.length).toFixed(2));
    const min=Number(settings.data?.settings?.minimum_percentage??50);
    if(type==="CERTIFICATE"&&average<min)throw new Error("The learner's available subject average is below the school's certificate threshold of "+min+"%.");
    const number="AC-"+new Date().getFullYear()+"-"+crypto.randomUUID().slice(0,8).toUpperCase();
    const signerRows=(settings.data?.signatory_ids||[]).length?await call("academic_signatories",sb().from("academic_signatories").select("id,full_name,title,signature_path,signature_text").in("id",settings.data.signatory_ids)):[];
    const specialRegistration=special?registrations[0]:null;
    const specialCertificate=type==="CERTIFICATE"&&special;
    const documentTitle=specialCertificate?"Certificate of Merit in "+specialRegistration.programme_name:(settings.data?.title||type.replace("_"," "));
    const snapshot={
      school_name:school.name,learner_name:learnerProfile.name,learner_email:learnerProfile.email,
      document_type:type,document_title:documentTitle,document_number:number,
      term_title:term?.title||"Academic record",academic_year:term?.academic_year||"",
      average_percentage:average,registered_subject_count:registrations.length,
      assessed_subject_count:available.length,results,programme_name:specialRegistration?.programme_name||null,
      certificate_kind:specialCertificate?"SPECIAL_COURSE_MERIT":null,
      signatories:signerRows.map(x=>({full_name:x.full_name,title:x.title,signature_path:x.signature_path,signature_text:x.signature_text})),
      issued_at:new Date().toISOString(),school_logo_path:school.logo_path||null
    };
    const {error}=await sb().from("academic_documents").insert({
      school_id:schoolId(),learner_id:learnerProfile.id,school_academic_term_id:termId,
      document_type:type,document_number:number,data_snapshot:snapshot,generated_by:profile().id
    });
    if(error)throw error;
    await printSnapshot(snapshot);toast(type+" generated and saved.");renderResults();
  }catch(err){toast(err.message||"Could not generate the document.","err");}return false;};
  async function printSnapshot(snap){
    let sign=Array.isArray(snap.signatories)?snap.signatories:[];
    if(!sign.length&&snap.signatory_ids?.length){sign=await call("academic_signatories",sb().from("academic_signatories").select("*").in("id",snap.signatory_ids).eq("active",true));}
    const signatureImgs=await Promise.all(sign.map(async s=>{if(!s.signature_path)return {s,url:""};const r=await sb().storage.from("academic-signatures").createSignedUrl(s.signature_path,600);return {s,url:r.data?.signedUrl||""};}));
    const rows=Array.isArray(snap.results)?snap.results:[];
    const table=rows.map(r=>{
      const detail=(r.assessments||[]).map(a=>esc(a.assessment)+": "+esc(a.score)+" / "+esc(a.max_score)+" ("+esc(a.percentage)+"%)"+(a.teacher?" · "+esc(a.teacher):"")).join("<br>");
      return "<tr><td>"+esc(r.subject)+"</td><td>"+(detail||esc(r.status))+"</td><td>"+(r.percentage===null?"—":esc(r.score)+" / "+esc(r.max_score))+"</td><td>"+(r.percentage===null?"—":esc(r.percentage)+"%")+"</td><td>"+esc(r.grade||"—")+"</td><td>"+esc(r.status)+"</td></tr>";
    }).join("");
    const signHtml=signatureImgs.map(({s,url})=>'<div style="min-width:180px;text-align:center;margin-top:36px">'+(url?'<img src="'+esc(url)+'" style="max-width:150px;max-height:65px;object-fit:contain"><br>':(s.signature_text?'<div style="font-family:cursive;font-size:24px;font-style:italic;padding:8px 0">'+esc(s.signature_text)+'</div>':''))+'<strong>'+esc(s.full_name)+'</strong><br><small>'+esc(s.title)+'</small><hr></div>').join("");
    const specialCertificate=snap.certificate_kind==="SPECIAL_COURSE_MERIT";
    const w=window.open("","_blank");if(!w)throw new Error("Allow pop-ups to print the academic document.");
    w.document.write('<!doctype html><html><head><title>'+esc(snap.document_title)+'</title><style>body{font:14px Arial;color:#172033;padding:35px}h1,h2{text-align:center}table{width:100%;border-collapse:collapse;margin-top:24px}td,th{border:1px solid #9aa6b5;padding:9px;text-align:left}.sign{display:flex;gap:35px;flex-wrap:wrap;justify-content:space-around;margin-top:35px}.meta{text-align:center;color:#46556a}@media print{button{display:none}}</style></head><body><h1>'+esc(snap.school_name)+'</h1><h2>'+esc(snap.document_title)+'</h2><p class="meta">'+esc(snap.term_title)+' · '+esc(snap.academic_year)+'</p><p><strong>Learner:</strong> '+esc(snap.learner_name)+' · '+esc(snap.learner_email)+'</p>'+(snap.document_type==="CERTIFICATE"?(specialCertificate?'<h2>This certifies that '+esc(snap.learner_name)+' has demonstrated merit in '+esc(snap.programme_name)+'.</h2><p class="meta">Achievement average: '+esc(snap.average_percentage)+'%</p>':'<h2>This certifies that '+esc(snap.learner_name)+' has successfully completed the stated academic programme.</h2>'):'<table><thead><tr><th>Registered subject</th><th>Assessment details / teacher</th><th>Total</th><th>Average</th><th>Grade</th><th>Status</th></tr></thead><tbody>'+table+'</tbody></table><h3>Overall average of assessed subjects: '+esc(snap.average_percentage)+'%</h3><p>'+esc(snap.assessed_subject_count)+' of '+esc(snap.registered_subject_count)+' registered subjects have published results. Subjects without results are explicitly marked MISSED ASSESSMENT.</p>')+'<div class="sign">'+signHtml+'</div><p class="meta">Document No: '+esc(snap.document_number)+' · Issued '+new Date(snap.issued_at).toLocaleDateString()+'</p><button onclick="window.print()">Print / Save as PDF</button></body></html>');
    w.document.close();setTimeout(()=>w.print(),500);
  }
  function academicDownload(name,content,mime){
    const blob=new Blob([content],{type:mime}),url=URL.createObjectURL(blob),a=document.createElement("a");
    a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1200);
  }
  function academicSnapshotRows(s){
    return (Array.isArray(s.results)?s.results:[]).map(r=>({School:s.school_name||"",Learner:s.learner_name||"",Email:s.learner_email||"",Document:s.document_title||s.document_type||"",Document_Number:s.document_number||"",Term:s.term_title||"",Academic_Year:s.academic_year||"",Subject:r.subject||"",Programme:r.programme_name||s.programme_name||"",Score:r.score??"",Maximum:r.max_score??"",Percentage:r.percentage??"",Grade:r.grade||"",Status:r.status||"",Assessments:(r.assessments||[]).map(a=>a.assessment+": "+a.score+"/"+a.max_score+" ("+a.percentage+"%)").join("; ")}));
  }
  function academicExportSnapshot(s,format){
    const rows=academicSnapshotRows(s),base=String(s.document_number||"academic-record").replace(/[^a-z0-9_-]/gi,"_");
    const data=rows.length?rows:[{School:s.school_name||"",Learner:s.learner_name||"",Email:s.learner_email||"",Document:s.document_title||s.document_type||"",Document_Number:s.document_number||"",Term:s.term_title||"",Academic_Year:s.academic_year||"",Average_Percentage:s.average_percentage??""}];
    const cols=Object.keys(data[0]);
    if(format==="json"){academicDownload(base+".json",JSON.stringify(s,null,2),"application/json;charset=utf-8");return;}
    if(format==="csv"){const q=v=>'"'+String(v??"").replace(/"/g,'""')+'"';academicDownload(base+".csv",[cols.map(q).join(","),...data.map(r=>cols.map(k=>q(r[k])).join(","))].join("\r\n"),"text/csv;charset=utf-8");return;}
    const html='<html><head><meta charset="utf-8"></head><body><table><thead><tr>'+cols.map(k=>'<th>'+esc(k)+'</th>').join("")+'</tr></thead><tbody>'+data.map(r=>'<tr>'+cols.map(k=>'<td>'+esc(r[k])+'</td>').join("")+'</tr>').join("")+'</tbody></table></body></html>';
    academicDownload(base+".xls",html,"application/vnd.ms-excel;charset=utf-8");
  }
  window.academicExportSavedDocument=async(id,format)=>{try{const d=await call("academic_documents",sb().from("academic_documents").select("data_snapshot").eq("id",id).single());academicExportSnapshot(d.data_snapshot,format);}catch(e){toast(e.message||"Could not export the document.","err");}};
  window.academicPrintSavedDocument=async id=>{try{const d=await call("academic_documents",sb().from("academic_documents").select("data_snapshot").eq("id",id).single());await printSnapshot(d.data_snapshot);}catch(e){toast(e.message,"err");}};

  async function renderSignatures(){
    if(!schoolId())return setArea(shell("<section class=\"ac-panel\">Select a school workspace to manage signatures and formats.</section>"),"signatures");
    const [signs,settings,grade]=await Promise.all([
      call("academic_signatories",sb().from("academic_signatories").select("*").eq("school_id",schoolId()).order("full_name")),
      call("academic_document_settings",sb().from("academic_document_settings").select("*").eq("school_id",schoolId())),
      call("academic_grade_scales",sb().from("academic_grade_scales").select("*").eq("school_id",schoolId()).maybeSingle())
    ]);
    const gradeForm=manageResults()?'<section class="ac-panel"><h3>Institution grading scale</h3><p class="ac-muted">Set grade thresholds and remarks. The grading engine selects the highest minimum percentage reached.</p><textarea id="acGradeRules" rows="9">'+esc(JSON.stringify(grade?.grade_rules||[],null,2))+'</textarea><button class="btn primary" onclick="window.academicSaveGradeScale()">Save grading scale</button></section>':'';
    const form=manageSignatures()?'<section class="ac-panel"><h3>Add digital signatory</h3><p class="ac-muted">Choose at most one optional signature method. You may also register the signatory without attaching a signature and configure it later.</p><form onsubmit="return window.academicSaveSignatory(event)"><div class="ac-grid"><div class="ac-field"><label>Full name</label><input id="acSignerName" required></div><div class="ac-field"><label>Official title / position</label><input id="acSignerTitle" required placeholder="Head Teacher, Principal, Registrar"></div><div class="ac-field"><label>Signature method (optional — choose one)</label><select id="acSignerMethod" onchange="window.academicSelectSignatureMethod(this.value)"><option value="">No signature method</option><option value="upload">Upload signature image</option><option value="draw">Draw signature directly</option><option value="typed">Type approved signature</option></select></div></div><div id="acSignerUploadPanel" class="ac-field" hidden><label>Signature image (PNG, JPG or WebP; max 2 MB)</label><input id="acSignerImage" type="file" accept="image/png,image/jpeg,image/webp"></div><div id="acSignerDrawPanel" class="ac-field" hidden><label>Draw signature (mouse, touchscreen or stylus)</label><canvas id="acSignaturePad" class="ac-signature-pad" width="1120" height="340" aria-label="Draw signature here"></canvas><p class="ac-signature-help">Sign inside the white area. Use Clear to start again.</p><div class="ac-row"><button class="btn" type="button" onclick="window.academicClearSignaturePad()">Clear signature</button></div></div><div id="acSignerTypedPanel" class="ac-field" hidden><label>Approved typed signature</label><input id="acSignerText" placeholder="Name or approved digital signature text"></div><button class="btn primary" type="submit">Save digital signatory</button></form></section>':'';
    const config=manageResults()?'<section class="ac-panel"><h3>Institution document formats</h3><form onsubmit="return window.academicSaveDocumentSettings(event)"><div class="ac-grid"><div class="ac-field"><label>Document type</label><select id="acSettingType"><option value="REPORT">Report</option><option value="PASS_SLIP">Pass-slip</option><option value="CERTIFICATE">Certificate</option></select></div><div class="ac-field"><label>Document heading</label><input id="acSettingTitle" placeholder="Official academic report"></div><div class="ac-field"><label>Minimum percentage for certificate</label><input id="acSettingMinimum" type="number" min="0" max="100" value="50"></div></div><div class="ac-field"><label>Signatories to append</label><select id="acSettingSigners" multiple size="5">'+signs.filter(s=>s.active).map(s=>'<option value="'+s.id+'">'+esc(s.full_name)+' · '+esc(s.title)+'</option>').join("")+'</select></div><button class="btn primary">Save document settings</button></form></section>':'';
    const list='<section class="ac-panel"><h3>Registered signatories</h3><div class="ac-list">'+(signs.map(s=>'<article class="ac-item"><strong>'+esc(s.full_name)+'</strong><p class="ac-muted">'+esc(s.title)+' · '+(s.active?"Active":"Inactive")+'</p>'+(s.signature_path?'<button class="btn" onclick="window.academicPreviewSignature(\''+s.id+'\')">Preview signature</button>':(s.signature_text?'<span class="ac-muted">Typed signature configured.</span>':'<span class="ac-muted">No signature method configured.</span>'))+'</article>').join("")||'<p class="ac-muted">No signatories have been configured.</p>')+'</div></section>';
    setArea(shell(gradeForm+form+config+list,"signatures"));
    wireSignaturePad();
  }
  window.academicSelectSignatureMethod=method=>{
    const selected=["upload","draw","typed"].includes(method)?method:"";
    const panels={upload:$("acSignerUploadPanel"),draw:$("acSignerDrawPanel"),typed:$("acSignerTypedPanel")};
    Object.entries(panels).forEach(([key,panel])=>{if(panel)panel.hidden=key!==selected;});
    if(selected!=="upload"&&$("acSignerImage"))$("acSignerImage").value="";
    if(selected!=="draw")window.academicClearSignaturePad();
    if(selected!=="typed"&&$("acSignerText"))$("acSignerText").value="";
  };
  function wireSignaturePad(){
    const canvas=$("acSignaturePad");if(!canvas)return;
    const ctx=canvas.getContext("2d");if(!ctx)return;
    ctx.clearRect(0,0,canvas.width,canvas.height);ctx.strokeStyle="#172033";ctx.lineWidth=5;ctx.lineCap="round";ctx.lineJoin="round";
    let drawing=false;
    const point=e=>{const r=canvas.getBoundingClientRect();return {x:(e.clientX-r.left)*canvas.width/r.width,y:(e.clientY-r.top)*canvas.height/r.height};};
    canvas.onpointerdown=e=>{e.preventDefault();drawing=true;canvas.setPointerCapture?.(e.pointerId);const p=point(e);ctx.beginPath();ctx.moveTo(p.x,p.y);ctx.lineTo(p.x+.1,p.y+.1);ctx.stroke();canvas.dataset.hasInk="true";};
    canvas.onpointermove=e=>{if(!drawing)return;e.preventDefault();const p=point(e);ctx.lineTo(p.x,p.y);ctx.stroke();};
    const stop=e=>{if(!drawing)return;drawing=false;try{canvas.releasePointerCapture?.(e.pointerId);}catch(_){}ctx.closePath();};
    canvas.onpointerup=stop;canvas.onpointercancel=stop;canvas.onlostpointercapture=()=>{drawing=false;};
    canvas.dataset.hasInk="false";
  }
  window.academicClearSignaturePad=()=>{const c=$("acSignaturePad");if(!c)return;const x=c.getContext("2d");x.clearRect(0,0,c.width,c.height);c.dataset.hasInk="false";};
  window.academicSaveGradeScale=async()=>{try{
    const rules=JSON.parse($("acGradeRules").value||"[]");
    if(!Array.isArray(rules)||!rules.length)throw new Error("Enter at least one grading band.");
    const mins=rules.map(r=>Number(r.min));
    if(mins.some(n=>!Number.isFinite(n)||n<0||n>100)||new Set(mins).size!==mins.length||!mins.includes(0))throw new Error("Grade thresholds must be unique percentages from 0 to 100 and include a 0% band.");
    if(rules.some(r=>!String(r.grade||"").trim()))throw new Error("Every grading band needs a grade label.");
    const {error}=await sb().from("academic_grade_scales").upsert({school_id:schoolId(),name:"Institution grading scale",grade_rules:rules,updated_by:profile().id,updated_at:new Date().toISOString()},{onConflict:"school_id"});
    if(error)throw error;toast("Institution grading scale saved.");renderSignatures();
  }catch(e){toast(e.message,"err");}};
  window.academicSaveSignatory=async e=>{e.preventDefault();let path=null;try{
    if(!manageSignatures())throw new Error("You are not authorised to manage signatories.");
    const method=$("acSignerMethod")?.value||"";
    const pad=$("acSignaturePad");
    let file=null,signatureText=null;
    if(method==="upload"){
      file=$("acSignerImage")?.files?.[0]||null;
      if(!file)throw new Error("Choose a signature image or select another method.");
    }else if(method==="draw"){
      if(pad?.dataset.hasInk!=="true")throw new Error("Draw the signature in the white area or select another method.");
      file=await new Promise(resolve=>pad.toBlob(resolve,"image/png"));
      if(!file)throw new Error("The drawn signature could not be prepared. Please try again.");
    }else if(method==="typed"){
      signatureText=$("acSignerText")?.value.trim()||null;
      if(!signatureText)throw new Error("Enter the approved typed signature or select another method.");
    }else if(method!=="")throw new Error("Choose one available signature method.");
    if(file){
      const isImage=["image/png","image/jpeg","image/webp"].includes(file.type);
      if(!isImage||file.size>2097152)throw new Error("Use a PNG, JPG or WebP signature image up to 2 MB.");
      const uploadName=(file.name||"drawn-signature.png").replace(/[^a-z0-9._-]/gi,"_");
      path=schoolId()+"/"+crypto.randomUUID()+"-"+uploadName;
      const up=await sb().storage.from("academic-signatures").upload(path,file,{upsert:false,contentType:file.type});
      if(up.error)throw up.error;
    }
    const fullName=$("acSignerName").value.trim(),title=$("acSignerTitle").value.trim();
    if(!fullName||!title)throw new Error("Enter the signatory's full name and official title.");
    const {error}=await sb().from("academic_signatories").insert({school_id:schoolId(),full_name:fullName,title,signature_path:path,signature_text:signatureText,created_by:profile().id});
    if(error)throw error;
    toast("Digital signatory saved successfully.");renderSignatures();
  }catch(e){if(path)try{await sb().storage.from("academic-signatures").remove([path]);}catch(_){}toast(e.message||"Could not save the signatory.","err");}
  return false;};
  window.academicPreviewSignature=async id=>{try{const s=await call("academic_signatories",sb().from("academic_signatories").select("*").eq("id",id).single());const r=await sb().storage.from("academic-signatures").createSignedUrl(s.signature_path,300);if(r.error)throw r.error;window.open(r.data.signedUrl,"_blank","noopener");}catch(e){toast(e.message,"err");}};
  window.academicSaveDocumentSettings=async e=>{e.preventDefault();try{const type=$("acSettingType").value,title=$("acSettingTitle").value.trim()||type,minimum=Number($("acSettingMinimum").value)||0,signatory_ids=[...$("acSettingSigners").selectedOptions].map(o=>o.value);const {error}=await sb().from("academic_document_settings").upsert({school_id:schoolId(),document_type:type,title,enabled:true,settings:{minimum_percentage:minimum},signatory_ids,updated_by:profile().id,updated_at:new Date().toISOString()},{onConflict:"school_id,document_type"});if(error)throw error;toast("Document format and signatories saved.");renderSignatures();}catch(e){toast(e.message,"err");}return false;};
  async function startAssessment(id){
    try{
      const schoolAssessment=await call("school_assessments",sb().from("school_assessments").select("global_assessment_id").eq("id",id).eq("school_id",schoolId()).single());
      const extras=await call("global_assessments",sb().from("global_assessments").select("question_documents,question_html,google_form_url").eq("id",schoolAssessment.global_assessment_id).single());
      const formUrl=validGoogleFormUrl(extras.google_form_url);
      const paper=safeHtml(extras.question_html||"");
      const documents=await Promise.all((extras.question_documents||[]).map(async doc=>({doc,url:await signedAssessmentDocument(doc)})));
      if(formUrl){
        const embed=formUrl+(formUrl.includes("?")?"&":"?")+"embedded=true";
        const formPanel='<section class="ac-panel"><h3>Google Forms assessment</h3><p class="ac-muted">Complete and submit the form below. Google Forms collects the answers. Its scores are not automatically transferred to the LMS gradebook.</p><div style="width:100%;height:75vh;min-height:560px"><iframe title="Google Forms assessment" src="'+esc(embed)+'" style="width:100%;height:100%;border:0;background:#fff" loading="lazy" allowfullscreen></iframe></div><p><a class="btn" target="_blank" rel="noopener noreferrer" href="'+esc(formUrl)+'">Open Google Form in a new tab</a></p></section>';
        if(!paper.replace(/<[^>]*>/g,"").trim()&&!documents.length){
          setArea(shell('<section class="ac-panel"><h3>External assessment</h3><p class="ac-muted">This assessment is delivered through the linked Google Form. Submit your answers in the form; your teacher will review the response in Google Forms.</p></section>'+formPanel,"assessments"));return;
        }
      }
      const result=await call("start_school_assessment",sb().rpc("start_school_assessment",{p_school_assessment_id:id})),q=result.questions||[];
      const docLinks=documents.map(({doc,url})=>'<article class="ac-item"><strong>'+esc(doc.name||"Question document")+'</strong><p class="ac-muted">'+esc(doc.mime||"Document")+' · '+Math.round((doc.size||0)/1024)+' KB</p><a target="_blank" rel="noopener noreferrer" href="'+esc(url)+'">Open / download question document</a></article>').join("");
      const questionPaper=paper?'<section class="ac-panel"><h3>Question paper / additional instructions</h3><div class="ac-content">'+paper+'</div></section>':"";
      const googlePanel=formUrl?'<section class="ac-panel"><h3>Additional Google Forms questions</h3><p class="ac-muted">Complete the embedded Google Form as well as any questions in this LMS assessment. Google Forms responses are stored by Google and do not automatically sync to LMS grades.</p><iframe title="Google Forms questions" src="'+esc(formUrl+(formUrl.includes("?")?"&":"?")+"embedded=true")+'" style="width:100%;height:620px;border:0;background:#fff" loading="lazy"></iframe><p><a target="_blank" rel="noopener noreferrer" href="'+esc(formUrl)+'">Open Google Form in a new tab</a></p></section>':"";
      const html='<section class="ac-panel"><h3>'+esc(result.title)+'</h3><p class="ac-muted">'+esc(result.instructions)+' · '+(result.duration_minutes||"No time limit")+' minutes</p></section>'+(documents.length?'<section class="ac-panel"><h3>Question documents</h3>'+docLinks+'</section>':"")+questionPaper+googlePanel+'<section class="ac-panel"><h3>Answer the assessment questions</h3><form onsubmit="return window.academicSubmitAttempt(event,\''+result.attempt_id+'\')">'+q.map((x,i)=>'<article class="ac-question"><strong>Question '+(i+1)+' · '+x.marks+' mark(s)</strong><div class="ac-content">'+safeHtml(x.prompt_html)+'</div>'+(x.question_type==="SINGLE_CHOICE"||x.question_type==="TRUE_FALSE"?((x.options?.length?x.options:[{value:"true",label:"True"},{value:"false",label:"False"}]).map(o=>'<label><input type="radio" name="aq_'+x.id+'" value="'+esc(o.value)+'"> '+esc(o.label??o.value)+'</label>').join("")):x.question_type==="MULTIPLE_CHOICE"?(x.options||[]).map(o=>'<label><input type="checkbox" name="aq_'+x.id+'" value="'+esc(o.value)+'"> '+esc(o.label??o.value)+'</label>').join(""):'<textarea name="aq_'+x.id+'" rows="6" placeholder="Enter your answer"></textarea>')+'</article>').join("")+'<button class="btn primary">Submit assessment</button></form></section>';
      setArea(shell(html,"assessments"));
    }catch(e){toast(e.message,"err");}
  }
  window.academicSubmitAttempt=async(e,attemptId)=>{e.preventDefault();try{const {data:attempt}=await sb().from("assessment_attempts").select("id").eq("id",attemptId).single();if(!attempt)throw new Error("Assessment attempt not found.");const form=e.target,responses=[];form.querySelectorAll(".ac-question").forEach(q=>{const label=q.querySelector("strong")?.textContent||"",name=q.querySelector("[name^=aq_]")?.name;if(!name)return;const els=[...q.querySelectorAll('[name="'+name+'"]')];let answer;if(els[0].type==="checkbox")answer=els.filter(x=>x.checked).map(x=>x.value);else if(els[0].type==="radio")answer=els.find(x=>x.checked)?.value??null;else answer=els[0].value.trim();responses.push({question_id:name.slice(3),answer});});const result=await call("submit_school_assessment",sb().rpc("submit_school_assessment",{p_attempt_id:attemptId,p_responses:responses}));setArea(shell('<section class="ac-panel"><h3>Assessment submitted</h3><h2>'+result.score+' / '+result.max_score+'</h2><h3>'+result.percentage+'% · '+esc(result.grade||"Pending grade")+'</h3><p class="ac-muted">'+(result.status==="PENDING_REVIEW"?"Objective questions were marked automatically. Written answers are awaiting teacher review.":"Your assessment has been graded automatically.")+'</p><button class="btn primary" onclick="window.academicOpenTab(\'results\')">View results</button></section>',"results"));}catch(e){toast(e.message,"err");}return false;};
  async function renderLearnerAssessments(){
    const local=await loadSchoolAssessments();const now=Date.now();
    const eligible=local.filter(a=>a.status==="PUBLISHED"&&(!a.available_from||new Date(a.available_from).getTime()<=now)&&(!a.available_until||new Date(a.available_until).getTime()>=now));
    setArea(shell('<section class="ac-panel"><h3>Available online assessments</h3><p class="ac-muted">Open an examination during its scheduled window. Your attempt is securely associated with your learner account.</p><div class="ac-list">'+(eligible.map(a=>'<article class="ac-item"><strong>'+esc(a.title)+'</strong><p class="ac-muted">'+(a.duration_minutes||"Flexible")+' minutes · '+a.max_attempts+' permitted attempt(s) · Pass '+a.pass_mark+'%</p><button class="btn primary" onclick="window.academicStartAssessment(\''+a.id+'\')">Start assessment</button></article>').join("")||'<p class="ac-muted">No online assessments are currently open.</p>')+'</div></section>',"assessments"));
  }
  window.academicStartAssessment=startAssessment;
  function tabAllowed(tab){
    if(master())return true;
    if(tab==="overview")return manageTerms()||manageWeeks()||manageAssessments()||manageResults();
    if(tab==="terms")return manageTerms();
    if(tab==="weekly")return learner()||manageWeeks();
    if(tab==="assessments")return learner()||manageAssessments();
    if(tab==="results")return learner()||manageResults();
    if(tab==="signatures")return manageSignatures();
    return false;
  }
  async function schoolCentreEnabled(){
    if(master())return true;
    const sid=schoolId();if(!sid)return false;
    try{const {data,error}=await sb().from("school_academic_centre_access").select("enabled").eq("school_id",sid).maybeSingle();if(error)throw error;return data?.enabled===true;}
    catch(e){console.warn("Academic Centre is not enabled or migration 0007 is missing:",e.message);return false;}
  }
  window.academicOpenWeekly=async(termId=null)=>{
    setArea(shell('<section class="ac-panel"><h3>Loading weekly learning...</h3><p class="ac-muted">Checking available academic terms and teaching weeks.</p></section>',"weekly"));
    try{
      if(master()){
        const terms=await loadTerms();
        if(!terms.length){setArea(shell('<section class="ac-panel"><h3>No global academic term is available</h3><p class="ac-muted">Create a global academic term first. Weekly divisions belong to an academic term.</p><button type="button" class="btn primary" onclick="window.academicOpenTab(\'terms\')">Create / view academic terms</button></section>',"weekly"));return;}
        const selected=terms.find(t=>t.id===termId)||terms[0];
        return await renderGlobalWeekly(selected.id);
      }
      const terms=await loadSchoolTerms();
      if(!terms.length){setArea(shell('<section class="ac-panel"><h3>No academic term has been adopted by this school</h3><p class="ac-muted">The Root Master Super Admin must publish a term and the school must receive it before weekly learning can be displayed.</p><button type="button" class="btn" onclick="window.academicOpenTab(\'terms\')">View adopted terms</button></section>',"weekly"));return;}
      const selected=terms.find(t=>t.id===termId)||terms[0];
      return await renderWeekly(selected.id);
    }catch(error){
      console.error("Academic Centre weekly learning:",error);
      setArea(shell('<section class="ac-panel"><h3>Weekly learning could not be opened</h3><p class="ac-muted">'+esc(error?.message||"The weekly learning request failed.")+'</p><button type="button" class="btn primary" onclick="window.academicOpenWeekly()">Try again</button><button type="button" class="btn" onclick="window.academicOpenTab(\'terms\')">Open academic terms</button><p class="ac-muted">Confirm migrations 0006-0009, the school grant and delegated permissions.</p></section>',"weekly"));
      toast(error?.message||"Weekly learning could not be opened.","err");
    }
  };
  window.academicRefreshWeekly=()=>window.academicOpenWeekly();
  window.academicOpenTab=async tab=>{
    try{
      if(!tabAllowed(tab))return toast("Your account has not been authorised to access this Academic Centre section.","err");
      if(tab==="overview")return renderOverview();
      if(tab==="terms")return renderTerms();
      if(tab==="weekly")return window.academicOpenWeekly();
      if(tab==="assessments")return learner()?renderLearnerAssessments():renderAssessments();
      if(tab==="results")return renderResults();
      if(tab==="signatures")return renderSignatures();
    }catch(e){setArea(shell('<section class="ac-panel"><h3>Weekly learning could not be opened</h3><p class="ac-muted">'+esc(e.message||"Academic Centre could not load this section.")+'</p><p class="ac-muted">The error is shown here so it is not hidden behind a notification. Check the relevant migration, school grant and delegated permissions.</p><button class="btn" onclick="window.academicOpenTab(\'terms\')">Open academic terms</button></section>'),tab==="weekly"?"weekly":"overview");toast(e.message||"Academic Centre could not load this section.","err");}
  };
  window.openAcademicCentre=async tab=>{
    if(!profile().id)return toast("Sign in to access the Academic Centre.","err");
    if(!master()&&!await schoolCentreEnabled())return toast("The Master Super Admin has not enabled the Academic Centre for your school.","err");
    if(!schoolId()&&!master())return toast("Your account is not assigned to an active school.","err");
    const target=tab||(master()?"terms":learner()?"weekly":manageWeeks()?"weekly":manageAssessments()?"assessments":manageResults()?"results":"overview");
    await window.academicOpenTab(target);
  };
  // Launch Academic Centre in a foreground modal, replacing the Platform Management modal.
  window.openAcademicCentreInManagement=async tab=>{
    if(typeof window.closeModal==="function")window.closeModal();
    if(typeof window.openModalContent!=="function")return toast("The LMS modal interface is not available.","err");
    if(!window.__academicCentreCloseWrapped&&typeof window.closeModal==="function"){
      const originalClose=window.closeModal;
      window.closeModal=function(...args){academicCentreModalMode=false;return originalClose.apply(this,args);};
      window.__academicCentreCloseWrapped=true;
    }
    academicCentreModalMode=true;
    window.openModalContent('<div id="academicCentreModalArea"><section class="ac-panel"><h3>Opening Academic Centre...</h3><p class="ac-muted">Loading the selected academic workspace.</p></section></div>');
    await window.openAcademicCentre(tab);
  };
  async function installButton(){
    const badge=$("roleBadge"),allowed=!!profile().id&&(master()||await schoolCentreEnabled()&&(manageTerms()||manageWeeks()||manageAssessments()||manageResults()||manageSignatures()||learner()));
    let b=$("academicCentreButton");
    if(!allowed){b?.remove();return;}
    if(!badge)return;
    if(!b){b=document.createElement("button");b.id="academicCentreButton";b.type="button";b.className="btn";b.textContent="🎓 Academic Centre";b.addEventListener("click",()=>window.openAcademicCentre());badge.parentNode?.insertBefore(b,badge);}
  }
  const oldBoot=window.bootUI;
  if(typeof oldBoot==="function")window.bootUI=function(...args){const r=oldBoot.apply(this,args);installButton();return r;};
  document.addEventListener("DOMContentLoaded",installButton,{once:true});
  const oldApply=window.applyPermissionsToUI;
  if(typeof oldApply==="function")window.applyPermissionsToUI=function(...args){const r=oldApply.apply(this,args);installButton();return r;};
  window.academicCentreReady=true;
})();