/* Mboineki LMS — Institution course/subject enrolment panel.
   Additive integration with tenant management and existing academic registrations. */
(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const getClient = () => sb;
  const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({
    "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
  }[c]));
  const getState = () => state;
  const master = () => getState().profile?.platform_role === "MASTER_SUPER_ADMIN";
  const permitted = () => master() || (typeof window.hasPermission === "function" && (window.hasPermission("manage_enrolments") || window.hasPermission("manage_results")));
  const schoolId = () => master() ? String(getState().activeSchoolId || "") : String(getState().profile?.school_id || "");
  const toast = (msg, type="ok") => typeof window.toast === "function" ? window.toast(msg,type) : alert(msg);
  const apiCall = async (label, query) => {
    const {data,error}=await query;
    if(error)throw new Error(label+": "+error.message);
    return data||[];
  };

  async function getInstitution(){
    const sid=schoolId();
    if(!sid)throw new Error("Select an institution workspace first.");
    const rows=await apiCall("Institution",getClient().from("schools").select("id,name,school_nature,status").eq("id",sid).single());
    return rows;
  }
  async function loadCatalog(nature){
    const [subjects,classes,levels]=await Promise.all([
      apiCall("Courses/subjects",getClient().from("subjects").select("id,name,class_id").order("name")),
      apiCall("Classes",getClient().from("classes").select("id,name,level_id").order("name")),
      apiCall("Academic levels",getClient().from("education_levels").select("id,name,school_nature").order("name"))
    ]);
    const levelsForNature=levels.filter(l=>String(l.school_nature||"SECONDARY").toUpperCase()===String(nature||"UNCLASSIFIED").toUpperCase());
    const levelMap=new Map(levelsForNature.map(l=>[l.id,l]));
    const classMap=new Map(classes.filter(c=>levelMap.has(c.level_id)).map(c=>[c.id,c]));
    return subjects.filter(s=>classMap.has(s.class_id)).map(s=>{
      const cls=classMap.get(s.class_id),level=levelMap.get(cls.level_id);
      return {...s,label:[s.name,level?.name,cls?.name].filter(Boolean).join(" · ")};
    });
  }
  async function loadTerms(sid){
    return apiCall("Academic terms",getClient().from("school_academic_terms").select("id,title,academic_year,status,starts_on,ends_on").eq("school_id",sid).order("starts_on",{ascending:false}));
  }
  async function loadLearners(sid){
    return apiCall("Learners",getClient().from("profiles").select("id,name,email,role,status,school_id").eq("school_id",sid).in("role",["STUDENT","STUDENT_FREE"]).order("name"));
  }
  async function loadRegistrations(sid){
    return apiCall("Course registrations",getClient().from("academic_learner_subjects").select("id,school_id,learner_id,subject_id,school_academic_term_id,registration_type,programme_name,registered_by,registered_at").eq("school_id",sid).order("registered_at",{ascending:false}).limit(1500));
  }
  function workspaceOptions(schools,selected){
    return (schools||[]).filter(s=>s.status==="ACTIVE").map(s=>'<option value="'+esc(s.id)+'" '+(s.id===selected?"selected":"")+'>'+esc(s.name)+'</option>').join("");
  }
  function renderPanel(institution,learners,catalog,terms,registrations){
    const box=$("modalBox");
    if(!box||$("institutionEnrollmentPanel"))return;
    const nature=String(institution.school_nature||"UNCLASSIFIED").toUpperCase();
    const academicUnit=["COLLEGE","UNIVERSITY"].includes(nature)?"course":"subject";
    const academicUnits=["COLLEGE","UNIVERSITY"].includes(nature)?"courses":"subjects";
    const learnerMap=new Map(learners.map(l=>[l.id,l]));
    const unitMap=new Map(catalog.map(s=>[s.id,s]));
    const termMap=new Map(terms.map(t=>[t.id,t]));
    const registrationsForLearners=registrations.filter(r=>learnerMap.has(r.learner_id));
    const enrolledLearnerIds=new Set(registrationsForLearners.map(r=>r.learner_id));
    const activeLearners=learners.filter(l=>String(l.status||"ACTIVE").toUpperCase()==="ACTIVE");
    const panel=document.createElement("section");
    panel.id="institutionEnrollmentPanel";
    panel.className="panel";
    panel.style.cssText="margin-top:18px;border:1px solid var(--line);border-radius:14px;padding:18px;background:var(--surface)";
    panel.innerHTML=`
      <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap">
        <div><h3 style="margin:0 0 6px">📚 Student course / subject enrolment</h3>
        <p class="muted" style="margin:0">Register learners to institution-approved ${academicUnits}. Enrolments are saved to academic records and remain institution-scoped.</p></div>
        <div style="display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="btn" id="ieByCourseBtn">👥 Enrolled learners by course</button><button type="button" class="btn" id="ieRefresh">Refresh</button></div>
      </div>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:10px;margin:14px 0">
        <div class="stat"><small class="muted">Active learners</small><strong>${activeLearners.length}</strong></div>
        <div class="stat"><small class="muted">Available ${academicUnits}</small><strong>${catalog.length}</strong></div>
        <div class="stat"><small class="muted">Registrations</small><strong>${registrationsForLearners.length}</strong></div>
        <div class="stat"><small class="muted">Learners enrolled</small><strong>${enrolledLearnerIds.size}</strong></div>
      </div>
      <section id="ieByCourseReport" style="display:none;border:1px solid var(--line);border-radius:12px;padding:14px;margin:0 0 14px;background:var(--surface2)"><div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap"><div><h4 style="margin:0 0 4px">Enrolled learners by course / subject</h4><p class="muted" style="margin:0">View course-by-course learner lists.</p></div><button type="button" class="btn" id="ieByCourseClose">Close report</button></div><div style="display:flex;gap:10px;flex-wrap:wrap;margin:12px 0"><input id="ieByCourseSearch" type="search" placeholder="Search course, subject, learner…" style="flex:1;min-width:180px"><select id="ieByCourseTerm" style="min-width:180px"><option value="">All terms</option></select></div><div id="ieByCourseRows"></div></section><div style="border:1px solid var(--line);border-radius:12px;padding:14px;margin-bottom:14px">
        <h4 style="margin:0 0 10px">Register a learner</h4>
        <form id="ieRegisterForm">
          <label for="ieLearner">Learner</label>
          <select id="ieLearner" required><option value="">Select a learner</option>${activeLearners.map(l=>'<option value="'+esc(l.id)+'">'+esc(l.name||l.email)+' · '+esc(l.email||"")+'</option>').join("")}</select>
          <div style="margin:14px 0;padding:12px;border:1px solid var(--line);border-radius:10px;background:var(--surface2)">\n<strong>Step 1 · Confirm institution type</strong>\n<p class="muted" style="margin:5px 0 10px">The institution category controls the academic catalogue shown below.</p>\n<label for="ieInstitutionType">Institution type</label>\n<select id="ieInstitutionType" required><option value="${esc(nature)}">${esc(nature.replace(/_/g," "))}</option></select>\n<small class="muted">Locked to the institution profile to prevent registering against the wrong catalogue.</small>\n</div>\n<div style="margin:14px 0"><strong>Step 2 · Select ${academicUnits}</strong>\n<p class="muted" style="margin:5px 0 10px">Click cards to select or deselect. Selected items are highlighted.</p>\n<div id="ieSubjectCards" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:9px">${catalog.map(s=>'<button type="button" class="ie-unit-card" data-unit="'+esc(s.id)+'" aria-pressed="false" style="text-align:left;border:1px solid var(--line);border-radius:11px;padding:12px;background:var(--surface2);color:var(--text);cursor:pointer"><span style="display:flex;gap:8px;align-items:flex-start"><span class="ie-unit-check" style="width:20px;height:20px;border:1px solid var(--line);border-radius:5px;display:grid;place-items:center;flex:none"></span><span><strong>'+esc(s.name)+'</strong><small class="muted" style="display:block;margin-top:4px">'+esc(s.label)+'</small></span></button>').join("")}</div>\n<p id="ieSelectionSummary" class="muted" style="margin:9px 0">0 ${academicUnits} selected</p>\n</div>\n<div style="margin:14px 0;padding:12px;border:1px solid var(--line);border-radius:10px"><strong>Step 3 · Review and register</strong>\n<p class="muted" style="margin:5px 0 10px">Choose the academic term, then register the selected catalogue items.</p>
          <label for="ieTerm">Academic term (optional)</label>
          <select id="ieTerm"><option value="">General / no term</option>${terms.map(t=>'<option value="'+esc(t.id)+'">'+esc(t.title)+' · '+esc(t.academic_year)+' · '+esc(t.status)+'</option>').join("")}</select>
          <button class="btn primary" type="submit" id="ieSubmitRegistration" style="margin-top:12px" disabled>Register selected ${academicUnits}</button>
        </form>
        </div>
      </div>
      <div style="border:1px solid var(--line);border-radius:12px;padding:14px">
        <div style="display:flex;justify-content:space-between;gap:10px;align-items:center;flex-wrap:wrap"><h4 style="margin:0">Institution enrolment register</h4>
        <input id="ieSearch" placeholder="Search learner, email, ${academicUnit}…" style="max-width:330px"></div>
        <div id="ieRegisterRows" style="margin-top:12px;max-height:460px;overflow:auto"></div>
      </div>`;
    box.appendChild(panel);
    const rows=panel.querySelector("#ieRegisterRows");
    const renderRoster=query=>{
      const search=String(query||"").trim().toLowerCase();
      const groups=new Map();
      registrationsForLearners.forEach(r=>{
        const l=learnerMap.get(r.learner_id),u=unitMap.get(r.subject_id),term=termMap.get(r.school_academic_term_id);
        if(!l||!u)return;
        const text=[l.name,l.email,u.name,u.label,term?.title,term?.academic_year,r.registration_type,r.programme_name].join(" ").toLowerCase();
        if(search&&!text.includes(search))return;
        const key=l.id;
        if(!groups.has(key))groups.set(key,{learner:l,items:[]});
        groups.get(key).items.push({registration:r,unit:u,term});
      });
      const output=[...groups.values()].sort((a,b)=>String(a.learner.name||a.learner.email).localeCompare(String(b.learner.name||b.learner.email)));
      rows.innerHTML=output.map(g=>`
        <article class="item" style="align-items:flex-start;display:block;margin-bottom:9px">
          <div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap"><strong>${esc(g.learner.name||"Learner")}</strong><span class="status">${g.items.length} ${academicUnits}</span></div>
          <small class="muted">${esc(g.learner.email||"")}</small>
          <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px">${g.items.map(x=>'<span style="display:inline-flex;border:1px solid var(--line);border-radius:18px;padding:5px 9px;background:var(--surface2);font-size:12px">'+esc(x.unit.name)+' · '+esc(x.term?.title||"General")+'</span>').join("")}</div>
        </article>`).join("")||'<p class="empty">No course/subject registrations match your search. Use the registration form above to enrol learners.</p>';
      };

    const courseReport=panel.querySelector("#ieByCourseReport");
    const courseRows=panel.querySelector("#ieByCourseRows");
    const courseSearch=panel.querySelector("#ieByCourseSearch");
    const courseTerm=panel.querySelector("#ieByCourseTerm");
    terms.forEach(t=>{const o=document.createElement("option");o.value=t.id;o.textContent=(t.title||"Term")+" · "+(t.academic_year||"");courseTerm.appendChild(o);});
    const renderByCourse=()=>{
      const search=String(courseSearch.value||"").trim().toLowerCase(),selectedTerm=courseTerm.value||"";
      const grouped=new Map();
      registrationsForLearners.forEach(r=>{
        const learner=learnerMap.get(r.learner_id),unit=unitMap.get(r.subject_id),term=termMap.get(r.school_academic_term_id);
        if(!learner||!unit||(selectedTerm&&r.school_academic_term_id!==selectedTerm))return;
        if(search&&! [unit.name,unit.label,learner.name,learner.email,term?.title,term?.academic_year].join(" ").toLowerCase().includes(search))return;
        if(!grouped.has(unit.id))grouped.set(unit.id,{unit,learners:new Map()});
        const g=grouped.get(unit.id);
        if(!g.learners.has(learner.id))g.learners.set(learner.id,{learner,terms:new Set()});
        g.learners.get(learner.id).terms.add(term?.title?(term.title+" · "+term.academic_year):"General / no term");
      });
      const cards=[...grouped.values()].sort((a,b)=>String(a.unit.name).localeCompare(String(b.unit.name)));
      courseRows.innerHTML=cards.map(card=>{
        const list=[...card.learners.values()].sort((a,b)=>String(a.learner.name||a.learner.email).localeCompare(String(b.learner.name||b.learner.email)));
        const studentHtml=list.map(item=>'<div style="border:1px solid var(--line);border-radius:10px;padding:9px"><strong>'+esc(item.learner.name||"Learner")+'</strong><small class="muted" style="display:block">'+esc(item.learner.email||"")+'</small><small class="muted" style="display:block;margin-top:4px">'+esc([...item.terms].join("; "))+'</small></div>').join("");
        return '<article class="item" style="display:block;margin:0 0 10px;padding:14px"><div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;flex-wrap:wrap"><div><strong>'+esc(card.unit.name)+'</strong><small class="muted" style="display:block">'+esc(card.unit.label||"")+'</small></div><span class="status">'+list.length+' learner'+(list.length===1?"":"s")+'</span></div><div style="margin-top:10px;display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:8px">'+studentHtml+'</div></article>';
      }).join("")||'<p class="empty">No enrolled learners found for this filter.</p>';
    };
    const selectedUnits=new Set();
    const subjectCards=panel.querySelector("#ieSubjectCards");
    const submitRegistration=panel.querySelector("#ieSubmitRegistration");
    const selectionSummary=panel.querySelector("#ieSelectionSummary");
    const updateSelection=()=>{
      const cards=[...subjectCards.querySelectorAll(".ie-unit-card")];
      cards.forEach(card=>{
        const selected=selectedUnits.has(card.dataset.unit);
        card.setAttribute("aria-pressed",String(selected));
        card.style.borderColor=selected?"var(--primary)":"var(--line)";
        card.style.background=selected?"#8b5cf622":"var(--surface2)";
        card.style.boxShadow=selected?"0 0 0 2px #8b5cf633":"none";
        const mark=card.querySelector(".ie-unit-check");
        mark.textContent=selected?"✓":"";
        mark.style.background=selected?"var(--primary)":"transparent";
      });
      selectionSummary.textContent=selectedUnits.size+" "+academicUnits+" selected";
      submitRegistration.disabled=!$("ieLearner").value||!selectedUnits.size;
    };
    subjectCards.addEventListener("click",event=>{
      const card=event.target.closest(".ie-unit-card");if(!card)return;
      const id=card.dataset.unit;selectedUnits.has(id)?selectedUnits.delete(id):selectedUnits.add(id);updateSelection();
    });
    $("ieLearner").addEventListener("change",updateSelection);
    updateSelection();
    panel.querySelector("#ieByCourseBtn").onclick=()=>{courseReport.style.display=courseReport.style.display==="none"?"block":"none";if(courseReport.style.display==="block")renderByCourse();};
    panel.querySelector("#ieByCourseClose").onclick=()=>courseReport.style.display="none";
    courseSearch.addEventListener("input",renderByCourse);
    courseTerm.addEventListener("change",renderByCourse);
    panel.querySelector("#ieSearch").addEventListener("input",e=>renderRoster(e.target.value));

    panel.querySelector("#ieRefresh").onclick=()=>window.openTenantManagementPortal("overview");
    panel.querySelector("#ieRegisterForm").onsubmit=async e=>{
      e.preventDefault();
      if(!permitted())return toast("You need the Manage Learner Enrolments permission to enrol learners.","err");
      const learnerId=$("ieLearner").value,termId=$("ieTerm").value||null;
      const ids=[...selectedUnits].filter(Boolean);
      if(!learnerId||!ids.length)return toast("Select a learner and at least one "+academicUnit+".","err");
      if(!learnerMap.has(learnerId))return toast("This learner does not belong to this institution.","err");
      const existing=registrations.filter(r=>r.learner_id===learnerId&&(termId?r.school_academic_term_id===termId:!r.school_academic_term_id));
      const already=new Set(existing.map(r=>r.subject_id)),fresh=ids.filter(id=>!already.has(id));
      if(!fresh.length)return toast("All selected "+academicUnits+" are already registered for this term.","err");
      const payload=fresh.map(subject_id=>({school_id:institution.id,learner_id:learnerId,subject_id,school_academic_term_id:termId,registration_type:"NORMAL",programme_name:null,registered_by:getState().profile.id}));
      const {error}=await getClient().from("academic_learner_subjects").insert(payload);
      if(error){
        if(error.code==="23505")return toast("One or more registrations already exist. Refresh the register and try again.","err");
        return toast("Registration failed: "+error.message,"err");
      }
      toast(fresh.length+" "+academicUnits+" registered successfully.");
      window.openTenantManagementPortal("overview");
    };
  }
  async function attachPanel(){
    if(!permitted())return;
    const box=$("modalBox");
    if(!box||!box.querySelector("h2")||!box.querySelector("h2").textContent.includes("Management Portal"))return;
    try{
      const institution=await getInstitution();
      const [learners,catalog,terms,registrations]=await Promise.all([
        loadLearners(institution.id),loadCatalog(institution.school_nature),loadTerms(institution.id),loadRegistrations(institution.id)
      ]);
      renderPanel(institution,learners,catalog,terms,registrations);
    }catch(error){
      const box=$("modalBox");
      if(box&&!$("institutionEnrollmentPanel")){
        const panel=document.createElement("section");panel.id="institutionEnrollmentPanel";panel.className="panel";
        panel.innerHTML='<h3>Student course / subject enrolment</h3><p class="danger-text">'+esc(error.message||"Could not load the institution enrolment register.")+'</p><button class="btn" onclick="window.openTenantManagementPortal(\'overview\')">Retry</button>';
        box.appendChild(panel);
      }
      console.error("Institution enrolment panel:",error);
    }
  }
  const originalPortal=window.openTenantManagementPortal;
  if(typeof originalPortal==="function"){
    window.openTenantManagementPortal=async function(...args){
      const result=await originalPortal.apply(this,args);
      await attachPanel();
      return result;
    };
  }
})();
