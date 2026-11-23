/* Mboineki LMS — integrated course-content experience.
   Keeps the existing curriculum IDs and content tables. Course pages now
   expose lessons and approved learning resources directly under each course. */
(() => {
  "use strict";

  const app = () => window.MboinekiLMS;
  const state = () => app()?.state || {};
  const sb = () => app()?.sb;
  const $ = id => document.getElementById(id);
  const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({
    "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"
  }[c]));
  const alpha = (a,b) => String(a ?? "").localeCompare(String(b ?? ""), undefined, {sensitivity:"base", numeric:true});
  const norm = value => String(value ?? "").trim().toLocaleLowerCase();
  const isHigherEd = () => ["COLLEGE","UNIVERSITY"].includes(String(state().schoolNature || "").toUpperCase());
  const isStaff = () => state().profile?.platform_role === "MASTER_SUPER_ADMIN" ||
    ["ADMIN","TUTOR"].includes(String(state().profile?.role || "").toUpperCase());
  const schoolId = () => state().profile?.platform_role === "MASTER_SUPER_ADMIN"
    ? (state().activeSchoolId || "")
    : (state().profile?.school_id || "");

  const isMaster = () => state().profile?.platform_role === "MASTER_SUPER_ADMIN";
  const globalActions = (table,id,level,cls,subject) => isMaster()
    ? '<div class="cc-tools cc-admin-actions"><button type="button" class="btn warn" data-master-record-action="edit" data-table="'+esc(table)+'" data-id="'+esc(id)+'" data-level="'+esc(level)+'" data-cls="'+esc(cls)+'" data-subject="'+esc(subject)+'">Edit</button><button type="button" class="btn danger" data-master-record-action="delete" data-table="'+esc(table)+'" data-id="'+esc(id)+'" data-level="'+esc(level)+'" data-cls="'+esc(cls)+'" data-subject="'+esc(subject)+'">Permanently delete</button></div>'
    : "";

  async function findSubjectId(levelName, className, subjectName) {
    const client = sb();
    if (!client) throw new Error("The LMS database connection is not ready.");
    const {data:levels,error:levelError} = await client.from("education_levels")
      .select("id,name,school_nature").eq("name",levelName);
    if (levelError) throw levelError;
    let matchingLevels = levels || [];
    const scope = String(state().curriculumNatureScope || state().schoolNature || "").toUpperCase();
    if (scope && scope !== "UNCLASSIFIED") {
      const scoped = matchingLevels.filter(row => String(row.school_nature || "").toUpperCase() === scope);
      if (scoped.length) matchingLevels = scoped;
    }
    if (!matchingLevels.length) return null;
    const {data:classes,error:classError} = await client.from("classes")
      .select("id,level_id,name").in("level_id",matchingLevels.map(row => row.id)).eq("name",className);
    if (classError) throw classError;
    if (!classes?.length) return null;
    const {data:subjects,error:subjectError} = await client.from("subjects")
      .select("id,class_id,name").in("class_id",classes.map(row => row.id)).eq("name",subjectName);
    if (subjectError) throw subjectError;
    if ((subjects || []).length > 1) throw new Error("This course name matches more than one institution type. Choose the institution nature before opening it.");
    return subjects?.[0]?.id || null;
  }

  function plainText(value) {
    let text = String(value ?? "");
    text = text.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
      .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
      .replace(/<[^>]*>/g, " ")
      .replace(/&nbsp;/gi, " ")
      .replace(/&amp;/gi, "&")
      .replace(/&lt;/gi, "<")
      .replace(/&gt;/gi, ">")
      .replace(/&quot;/gi, '"')
      .replace(/&#39;/gi, "'");
    return text.replace(/\s+/g, " ").trim();
  }

  function renderNestedOutline(nodes, depth = 0) {
    if (!Array.isArray(nodes) || !nodes.length) return "";
    return '<div class="cc-nested-outline ' + (depth ? 'cc-nested-child' : '') + '">' +
      nodes.map((node, index) => {
        const title = node?.title || node?.name || node?.label || ("Section " + (index + 1));
        const children = Array.isArray(node?.children) ? node.children : [];
        const body = node?.content || node?.text || node?.description || "";
        return '<details class="cc-nested-node" ' + (!depth && index === 0 ? 'open' : '') + '>' +
          '<summary><strong>' + esc(title) + '</strong><span class="cc-pill">' + children.length + ' subitem(s)</span></summary>' +
          '<div class="cc-nested-body">' + (body ? '<div class="cc-text-content">' + esc(body) + '</div>' : '') +
          (children.length ? renderNestedOutline(children, depth + 1) : '<span class="cc-muted">No nested items.</span>') +
          '</div></details>';
      }).join("") + '</div>';
  }

  function lessonOutline(lesson) {
    try {
      const parsed = typeof window.parseLessonStructure === "function"
        ? window.parseLessonStructure(lesson.content)
        : JSON.parse(lesson.content || "null");
      const roots = Array.isArray(parsed) ? parsed : (parsed?.children || []);
      const names = [];
      const visit = (nodes, depth = 0) => (nodes || []).forEach(node => {
        if (node?.title) names.push({title:String(node.title), depth});
        visit(node?.children, depth + 1);
      });
      visit(roots);
      return names.slice(0, 40);
    } catch (_) {
      return [];
    }
  }

  function styles() {
    if ($("courseContentExplorerStyles")) return;
    const style = document.createElement("style");
    style.id = "courseContentExplorerStyles";
    style.textContent = [
      ".cc-wrap,.cc-wrap *{box-sizing:border-box;min-width:0}",".cc-wrap{display:grid;grid-template-columns:minmax(0,1fr);width:100%;max-width:100%;gap:14px}",
      ".cc-hero{min-width:0;max-width:100%;overflow-wrap:anywhere;padding:18px;border:1px solid #d9d9d9;border-radius:14px;background:#f1f1f1;color:#202020}",
      ".cc-hero h2{margin:0 0 6px;color:#202020}.cc-hero .cc-muted{color:#444444;font-size:12px;line-height:1.55}",
      ".cc-stats{display:flex;gap:8px;flex-wrap:wrap;margin-top:12px}",
      ".cc-stats{align-items:stretch}",
      ".cc-stat{padding:6px 10px;border-radius:30px;background:#fafafa;color:#333333;border:1px solid #dddddd;font-size:11px}",
      ".cc-stat{display:inline-flex;align-items:center;justify-content:center;min-width:0;max-width:100%;white-space:normal;overflow-wrap:anywhere;line-height:1.4}",
      ".cc-tools{display:flex;min-width:0;max-width:100%;gap:8px;flex-wrap:wrap}.cc-tools input{flex:1 1 220px;width:100%;min-width:0;max-width:100%}",
      ".cc-tools>.btn,.cc-tools>a.btn{flex:0 1 auto;min-width:0;max-width:100%;white-space:normal;overflow-wrap:anywhere}",
      ".cc-admin-actions{display:flex;gap:8px;flex-wrap:wrap;align-items:center;min-width:0;max-width:100%}",
      ".cc-admin-actions .btn{flex:0 1 auto;min-width:0;max-width:100%;white-space:normal;overflow-wrap:anywhere}",
      ".cc-wrap>section{min-width:0;max-width:100%}.cc-wrap>section>h3{margin:0 0 10px}",
      ".cc-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),1fr));width:100%;max-width:100%;min-width:0;gap:10px}",
      ".cc-card{width:100%;max-width:100%;min-width:0;overflow:hidden;padding:14px;border:1px solid var(--line);border-radius:12px;background:var(--surface3)}",
      ".cc-card h3{font-size:15px;margin:0 0 7px;color:#202020}.cc-card p{font-size:12px;line-height:1.55;color:#444444;overflow-wrap:anywhere}",
      ".cc-meta{display:flex;gap:6px;flex-wrap:wrap;margin:8px 0}.cc-pill{font-size:10px;padding:4px 8px;border-radius:20px;background:#f1f1f1;color:#333333;border:1px solid #dddddd}",
      ".cc-nested-outline{display:grid;grid-template-columns:minmax(0,1fr);width:100%;max-width:100%;min-width:0;gap:7px;margin-top:7px}",
      ".cc-nested-child{margin:0;padding:8px 0 0 10px;border-left:2px solid #dddddd}",
      ".cc-nested-node{width:100%;max-width:100%;min-width:0;border:1px solid var(--line);border-radius:9px;background:var(--surface);overflow:hidden}",
      ".cc-nested-node>summary{display:flex;min-width:0;max-width:100%;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;padding:10px;cursor:pointer}",
      ".cc-nested-node>summary:hover{background:#f1f1f1}",
      ".cc-nested-body{display:grid;grid-template-columns:minmax(0,1fr);min-width:0;max-width:100%;gap:8px;padding:10px;border-top:1px solid var(--line)}",
      ".cc-text-content{min-width:0;max-width:100%;line-height:1.6;overflow-wrap:anywhere}.cc-text-content img,.cc-text-content video,.cc-text-content iframe{max-width:100%}",
      ".cc-outline{margin:8px 0 0;padding:9px 10px;border-left:2px solid #dddddd;background:#f1f1f1;color:#333333;border-radius:0 8px 8px 0;font-size:12px;display:grid;gap:5px}",
      ".cc-resource{display:flex;min-width:0;max-width:100%;gap:10px;align-items:flex-start;justify-content:space-between;padding:11px;border:1px solid var(--line);border-radius:10px;background:var(--surface3)}",
      ".cc-resource>div:first-child{min-width:0}.cc-resource strong{font-size:13px}.cc-resource p{margin:4px 0 0}",
      ".cc-empty{padding:18px;border:1px dashed var(--line);border-radius:10px;text-align:center;color:var(--muted);font-size:12px}",
      ".cc-item[hidden]{display:none!important}@media(max-width:600px){.cc-grid{grid-template-columns:minmax(0,1fr)}.cc-resource{flex-direction:column}.cc-tools input{min-width:0}}"
    ].join("");
    document.head.appendChild(style);
  }

  function patchHigherEducationLabels(container, childLabel) {
    if (!isHigherEd() || !container) return;
    container.querySelectorAll("h3").forEach(heading => {
      if (heading.textContent.trim() === "Subjects") heading.textContent = "Courses";
      if (heading.textContent.trim() === "Classes") heading.textContent = "Programmes / Departments";
    });
    container.querySelectorAll(".item button").forEach(button => {
      if (button.textContent.trim() === "View") button.textContent = childLabel === "course" ? "Open course" : "Open programme";
    });
  }

  async function renderCourseContent(level, cls, subject) {
    const activeKey = level + "__" + cls + "__" + subject;
    if (state().active !== activeKey) return;
    const area = $("lessonArea");
    if (!area) return;
    styles();

    const lessons = (state().lessons || [])
      .filter(row => row.level === level && row.class === cls && row.subject === subject)
      .sort((a,b) => alpha(a.title,b.title));
    const subjectId = await findSubjectId(level, cls, subject);
    const sid = schoolId();
    let files = [], links = [], topics = [], subtopics = [], resourceWarning = "", syllabusWarning = "";

    if (subjectId && sb()) {
      try {
        const topicResult = await sb().from("subject_topics")
          .select("id,title,sort_order").eq("subject_id",subjectId)
          .order("sort_order",{ascending:true}).order("title",{ascending:true}).limit(500);
        if (topicResult.error) throw topicResult.error;
        topics = (topicResult.data || []).sort((a,b) => alpha(a.title,b.title));
        if (topics.length) {
          const subtopicResult = await sb().from("subject_subtopics")
            .select("id,title,topic_id,sort_order")
            .in("topic_id",topics.map(topic => topic.id))
            .order("sort_order",{ascending:true}).order("title",{ascending:true}).limit(1000);
          if (subtopicResult.error) throw subtopicResult.error;
          subtopics = (subtopicResult.data || []).sort((a,b) => alpha(a.title,b.title));
        }
      } catch (error) {
        console.warn("Course syllabus lookup:",error);
        syllabusWarning = "The course topic outline could not be loaded. Lessons and other resources remain available.";
      }
    }

    if (subjectId && sid && sb()) {
      try {
        let fileQuery = sb().from("content_resources")
          .select("id,title,description,category,file_name,mime_type,file_size,status,subject_id,school_id")
          .eq("subject_id", subjectId);
        let linkQuery = sb().from("learning_space_links")
          .select("id,title,description,url,link_type,status,subject_id,school_id")
          .eq("subject_id", subjectId);
        const scope = "school_id.eq." + sid + ",school_id.is.null";
        fileQuery = fileQuery.or(scope);
        linkQuery = linkQuery.or(scope);
        if (!isStaff()) {
          fileQuery = fileQuery.eq("status","APPROVED");
          linkQuery = linkQuery.eq("status","APPROVED");
        }
        const [fileResult, linkResult] = await Promise.all([
          fileQuery.order("title",{ascending:true}).limit(250),
          linkQuery.order("title",{ascending:true}).limit(250)
        ]);
        if (fileResult.error) throw fileResult.error;
        if (linkResult.error) throw linkResult.error;
        files = fileResult.data || [];
        links = linkResult.data || [];
      } catch (error) {
        console.warn("Course resource lookup:", error);
        resourceWarning = "Some library resources could not be loaded. Your lesson content remains available.";
      }
    }

    if (state().active !== activeKey || !$("lessonArea")) return;
    const lessonCards = lessons.map(lesson => {
      const outline = lessonOutline(lesson);
      const preview = plainText(lesson.content || lesson.notes || lesson.paste_content || "").slice(0,420);
      const paid = String(lesson.accessType || lesson.access || "").toUpperCase() === "PAID";
      const video = lesson.videoUrl || lesson.video_url || "";
      return '<article class="cc-card cc-item" data-search="' + esc([lesson.title,preview,...outline.map(x=>x.title)].join(" ").toLocaleLowerCase()) + '">' +
        '<div class="cc-meta"><span class="cc-pill">📖 Lesson</span><span class="cc-pill">' + (paid ? "🔒 Paid" : "Free") + '</span>' +
        (outline.length ? '<span class="cc-pill">' + outline.length + ' topic item(s)</span>' : '') + '</div>' +
        '<h3>' + esc(lesson.title) + '</h3>' +
        (preview ? '<p>' + esc(preview) + (preview.length >= 420 ? "…" : "") + '</p>' : '<p>No text introduction has been added. Open the lesson to view its media and structured content.</p>') +
        (outline.length ? '<div class="cc-outline"><strong>Nested lesson structure</strong>' + renderNestedOutline((() => { try { const parsed = typeof window.parseLessonStructure === "function" ? window.parseLessonStructure(lesson.content) : JSON.parse(lesson.content || "null"); return Array.isArray(parsed) ? parsed : (parsed?.children || []); } catch (_) { return []; } })()) + '</div>' : '') +
        (video && /^https?:\/\//i.test(video) ? '<p><a href="' + esc(video) + '" target="_blank" rel="noopener noreferrer">Open lesson video ↗</a></p>' : '') +
        '<div class="cc-tools" style="margin-top:10px"><button type="button" class="btn primary" data-open-lesson="' + esc(lesson.id) + '">Open full lesson and content</button></div>' +
        globalActions("lessons",lesson.id,level,cls,subject) + '</article>';
    }).join("");

    const fileCards = files.map(file =>
      '<article class="cc-resource cc-item" data-search="' + esc([file.title,file.description,file.file_name,file.category].join(" ").toLocaleLowerCase()) + '">' +
      '<div><div class="cc-meta"><span class="cc-pill">📎 ' + esc(file.category || "Learning material") + '</span><span class="cc-pill">' + esc(file.status) + '</span></div><strong>' + esc(file.title || file.file_name) + '</strong>' +
      '<p>' + esc(file.description || file.file_name || "Uploaded learning material") + ' · ' + Math.max(1,Math.round(Number(file.file_size || 0)/1024)) + ' KB</p></div>' +
      '<div class="cc-tools"><button type="button" class="btn" data-open-resource="' + esc(file.id) + '">Open resource</button></div>' +
      globalActions("content_resources",file.id,level,cls,subject) + '</article>'
    ).join("");

    const topicCards = topics.map(topic => {
      const children = subtopics.filter(row => row.topic_id === topic.id);
      const topicLessons = lessons.filter(row => String(row.topic_id || "") === String(topic.id));
      const childCards = children.map(child => {
        const childLessons = lessons.filter(row => String(row.subtopic_id || "") === String(child.id));
        return '<article class="cc-resource cc-item" data-search="' + esc([child.title,topic.title,...childLessons.map(x=>x.title)].join(" ").toLocaleLowerCase()) + '">' +
          '<div><strong>↳ ' + esc(child.title) + '</strong><p>' + childLessons.length + ' linked lesson(s)</p>' +
          (childLessons.length ? childLessons.map(lesson => '<p><button type="button" class="btn" data-open-lesson="' + esc(lesson.id) + '">Open ' + esc(lesson.title) + '</button></p>').join("") : "") +
          '</div>' + globalActions("subject_subtopics",child.id,level,cls,subject) + '</article>';
      }).join("");
      return '<details class="cc-card cc-item" data-search="' + esc([topic.title,...children.map(x=>x.title),...topicLessons.map(x=>x.title)].join(" ").toLocaleLowerCase()) + '" open>' +
        '<summary><strong>📚 ' + esc(topic.title) + '</strong> <span class="cc-pill">' + children.length + ' subtopic(s) · ' + topicLessons.length + ' lesson(s)</span></summary>' +
        '<div class="cc-outline">' + (topicLessons.length ? topicLessons.map(lesson => '<p><button type="button" class="btn" data-open-lesson="' + esc(lesson.id) + '">Open ' + esc(lesson.title) + '</button></p>').join("") : '<p class="cc-muted">No lessons are directly linked to this topic.</p>') +
        (childCards || '<p class="cc-muted">No subtopics have been added yet.</p>') + '</div>' +
        globalActions("subject_topics",topic.id,level,cls,subject) + '</details>';
    }).join("");
    const linkCards = links.map(link =>
      '<article class="cc-resource cc-item" data-search="' + esc([link.title,link.description,link.link_type].join(" ").toLocaleLowerCase()) + '">' +
      '<div><div class="cc-meta"><span class="cc-pill">🔗 ' + esc(link.link_type || "Online resource") + '</span><span class="cc-pill">' + esc(link.status) + '</span></div><strong>' + esc(link.title) + '</strong><p>' + esc(link.description || "Online learning resource") + '</p></div>' +
      '<div class="cc-tools"><a class="btn" href="' + esc(link.url) + '" target="_blank" rel="noopener noreferrer">Open link ↗</a></div>' +
      globalActions("learning_space_links",link.id,level,cls,subject) + '</article>'
    ).join("");

    const count = lessons.length + files.length + links.length + topics.length + subtopics.length;
    const empty = count ? "" : '<div class="cc-empty">No learning content has been added to this course yet. Authorised staff can add lessons, upload learning materials or attach trusted online resources. New content will appear here automatically.</div>';
    const staffHint = isStaff() ? '<p class="cc-muted">To add structured lesson content, use <strong>+ Add Lesson</strong> and select this level, programme and course. Course-linked library uploads and online resources are also shown here.</p>' : "";
    area.innerHTML = '<div class="cc-wrap">' +
      '<section class="cc-hero"><div class="cc-meta"><span class="cc-pill">' + (isHigherEd() ? "🎓 Course" : "📘 Subject") + '</span><span class="cc-pill">' + esc(level) + '</span><span class="cc-pill">' + esc(cls) + '</span></div>' +
      '<h2>' + esc(subject) + '</h2><p class="cc-muted">All learning content belonging to this ' + (isHigherEd() ? "course" : "subject") + ', organised alphabetically. Open any lesson to access its complete notes, topics, subtopics, media and learning materials.</p>' +
      globalActions("subjects",subjectId,level,cls,subject) +
      '<div class="cc-stats"><span class="cc-stat">' + topics.length + ' topic(s)</span><span class="cc-stat">' + subtopics.length + ' subtopic(s)</span><span class="cc-stat">' + lessons.length + ' lesson(s)</span><span class="cc-stat">' + files.length + ' file resource(s)</span><span class="cc-stat">' + links.length + ' online link(s)</span></div></section>' +
      staffHint +
      '<section id="rcb-course-panel"></section>' +
      '<section class="cc-tools"><input id="ccCourseSearch" type="search" placeholder="Search this course’s lessons and resources…" aria-label="Search course content"><button type="button" class="btn" data-course-action="clear-search">Clear search</button></section>' +
      (resourceWarning ? '<p class="cc-muted">' + esc(resourceWarning) + '</p>' : "") +
      (syllabusWarning ? '<p class="cc-muted">' + esc(syllabusWarning) + '</p>' : "") +
      '<section><h3>Course syllabus: topics and subtopics</h3><div class="cc-grid">' + (topicCards || '<div class="cc-empty">No course topics have been added yet.</div>') + '</div></section>' +
      '<section><h3>Lessons and learning activities</h3><div class="cc-grid">' + (lessonCards || "") + '</div></section>' +
      '<section><h3>Uploaded learning materials</h3><div class="list">' + (fileCards || '<div class="cc-empty">No uploaded files are linked to this course.</div>') + '</div></section>' +
      '<section><h3>Online learning resources</h3><div class="list">' + (linkCards || '<div class="cc-empty">No online links are linked to this course.</div>') + '</div></section>' + empty +
      '<div class="cc-tools"><button type="button" class="btn" data-course-action="back-class" data-level="' + esc(level) + '" data-cls="' + esc(cls) + '">← Back to ' + (isHigherEd() ? "programme courses" : "class subjects") + '</button><button type="button" class="btn" data-course-action="back-level" data-level="' + esc(level) + '">Back to level</button></div>' +
      '</div>';
    $("ccCourseSearch")?.addEventListener("input", window.filterCourseContent);
    if (typeof window.renderRecursiveCourseBuilder === "function") window.renderRecursiveCourseBuilder($("rcb-course-panel"), schoolId(), subjectId, level, cls, subject).catch(error => { console.error("Recursive course builder:", error); window.toast?.("Course structure could not load. Apply its database migration and retry.", "err"); });
  }

  window.filterCourseContent = () => {
    const query = norm($("ccCourseSearch")?.value);
    document.querySelectorAll("#lessonArea .cc-item").forEach(item => {
      item.hidden = !!query && !norm(item.dataset.search || item.textContent).includes(query);
    });
  };

  window.clearCourseContentSearch = () => {
    const input = $("ccCourseSearch");
    if (input) input.value = "";
    window.filterCourseContent();
  };

  const originalLevel = window.filterByLevel;
  if (typeof originalLevel === "function") {
    window.filterByLevel = function (...args) {
      const result = originalLevel.apply(this,args);
      patchHigherEducationLabels($("lessonArea"), "programme");
      if (isHigherEd()) {
        const description = $("lessonArea")?.querySelector(".card p.muted");
        if (description) description.textContent = "Qualification / study level containing programmes and departments.";
      }
      return result;
    };
  }

  const originalClass = window.filterByClass;
  if (typeof originalClass === "function") {
    window.filterByClass = function (...args) {
      const result = originalClass.apply(this,args);
      patchHigherEducationLabels($("lessonArea"), "course");
      if (isHigherEd()) {
        const description = $("lessonArea")?.querySelector(".card p.muted");
        if (description) description.textContent = "Programme / department under " + String(args[0] || "") + ".";
      }
      return result;
    };
  }

  const originalSubject = window.filterBySubject;
  if (typeof originalSubject === "function") {
    window.filterBySubject = function (level, cls, subject, ...rest) {
      const result = originalSubject.call(this,level,cls,subject,...rest);
      if (state().active === level + "__" + cls + "__" + subject) {
        renderCourseContent(level,cls,subject).catch(error => {
          console.error("Course content explorer:",error);
          window.toast?.("Course content could not be loaded. Please try again.", "err");
        });
      }
      return result;
    };
  }

  // Delegated actions survive workspace re-renders and avoid inline-handler quoting bugs.
  document.addEventListener("click",event=>{
    const lessonButton=event.target.closest?.("[data-open-lesson]");
    if(lessonButton){
      event.preventDefault();
      if(typeof window.openLesson==="function") window.openLesson(lessonButton.dataset.openLesson);
      return;
    }
    const resourceButton=event.target.closest?.("[data-open-resource]");
    if(resourceButton){
      event.preventDefault();
      if(typeof window.openLearningResource==="function") window.openLearningResource(resourceButton.dataset.openResource);
      return;
    }
    const courseAction=event.target.closest?.("[data-course-action]");
    if(courseAction){
      event.preventDefault();
      const {courseAction:action,level,cls}=courseAction.dataset;
      if(action==="clear-search") window.clearCourseContentSearch?.();
      else if(action==="back-class") window.filterByClass?.(level,cls);
      else if(action==="back-level") window.filterByLevel?.(level);
      return;
    }
    const openButton=event.target.closest?.("[data-open-course]");
    if(openButton){
      event.preventDefault();
      const {level,cls,subject}=openButton.dataset;
      if(typeof window.filterBySubject!=="function"){
        window.toast?.("Course navigation is not ready. Refresh the page and try again.","err");
        return;
      }
      window.filterBySubject(level,cls,subject);
      return;
    }
    const adminButton=event.target.closest?.("[data-master-record-action]");
    if(!adminButton)return;
    event.preventDefault();
    const {masterRecordAction:action,table,id,level,cls,subject}=adminButton.dataset;
    if(action==="edit"&&typeof window.masterEditGlobalRecord==="function"){
      window.masterEditGlobalRecord(table,id,level,cls,subject);
    }else if(action==="delete"&&typeof window.masterDeleteGlobalRecord==="function"){
      window.masterDeleteGlobalRecord(table,id,level,cls,subject);
    }else{
      window.toast?.("Global course controls are not ready. Refresh the page and try again.","err");
    }
  });

  styles();
})();