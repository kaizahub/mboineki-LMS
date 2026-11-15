/* Mboineki LMS — global Subject > Topic > Subtopic manager.
   Loaded after the main LMS and tenant-management scripts. */
(() => {
  "use strict";

  const $ = id => document.getElementById(id);
  const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({
    "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"
  }[c]));
  const canManage = () => typeof window.isMasterSuperAdmin === "function"
    ? window.isMasterSuperAdmin()
    : state?.profile?.platform_role === "MASTER_SUPER_ADMIN";

  function ensureButton() {
    const tools = $("adminTools");
    if (!tools || $("subjectHierarchyButton")) return;
    if (!canManage()) return;
    const button = document.createElement("button");
    button.id = "subjectHierarchyButton";
    button.type = "button";
    button.className = "btn primary";
    button.textContent = "📚 Subject Topics & Subtopics";
    button.addEventListener("click", openSubjectHierarchyManager);
    const curriculumButton = $("curriculumManagerButton");
    if (curriculumButton?.parentNode === tools) {
      curriculumButton.insertAdjacentElement("afterend", button);
    } else {
      tools.prepend(button);
    }
  }

  const oldApply = window.applyPermissionsToUI;
  if (typeof oldApply === "function") {
    window.applyPermissionsToUI = function (...args) {
      const result = oldApply.apply(this, args);
      ensureButton();
      return result;
    };
  }

  const oldBoot = window.bootUI;
  if (typeof oldBoot === "function") {
    window.bootUI = function (...args) {
      const result = oldBoot.apply(this, args);
      ensureButton();
      return result;
    };
  }

  async function openSubjectHierarchyManager() {
    if (!canManage()) {
      toast("Only the Master Super Admin can manage the global subject hierarchy.", "err");
      return;
    }
    try {
      const [subjectsResult, topicsResult, subtopicsResult] = await Promise.all([
        sb.from("subjects").select("id,name,class_id,classes(name,level_id)").order("name"),
        sb.from("subject_topics").select("id,subject_id,title,description,sort_order").order("title",{ascending:true}),
        sb.from("subject_subtopics").select("id,topic_id,title,description,sort_order").order("title",{ascending:true})
      ]);
      for (const result of [subjectsResult, topicsResult, subtopicsResult]) {
        if (result.error) throw result.error;
      }
      const alpha = (a,b) => String(a||"").localeCompare(String(b||""),undefined,{sensitivity:"base",numeric:true});
      const subjects = [...(subjectsResult.data || [])].sort((a,b)=>alpha(a.name,b.name));
      const subjectNameKey = value => String(value||"").trim().replace(/\\s+/g," ").toLocaleLowerCase();
      const subjectNameCounts = new Map();
      subjects.forEach(subject => { const key=subjectNameKey(subject.name); subjectNameCounts.set(key,(subjectNameCounts.get(key)||0)+1); });
      const duplicateSubjectNames = [...subjectNameCounts.values()].filter(count=>count>1).length;
      const topics = [...(topicsResult.data || [])].sort((a,b)=>alpha(a.title,b.title));
      const subtopics = [...(subtopicsResult.data || [])].sort((a,b)=>alpha(a.title,b.title));
      const levels = new Map((state.levelRows || []).map(row => [row.id, row.name]));
      const classRows = new Map((state.classRows || []).map(row => [row.id, row]));
      const subjectCards = subjects.map(subject => {
        const cls = classRows.get(subject.class_id);
        const level = cls ? levels.get(cls.level_id) : "";
        const subjectTopics = topics.filter(topic => topic.subject_id === subject.id);
        return `
          <section class="panel" data-global-subject-card data-subject-name="${esc(subjectNameKey(subject.name))}" style="margin:12px 0">
            <div class="row wrap" style="justify-content:space-between">
              <div>
                <h3 style="margin:0">📘 ${esc(subject.name)} ${(subjectNameCounts.get(subjectNameKey(subject.name))||0)>1?'<span class="status" title="This subject name is used by more than one class">Same subject name · '+subjectNameCounts.get(subjectNameKey(subject.name))+' class records</span>':''}</h3>
                <small class="muted">Education level: ${esc(level || "Not assigned")} · Class: ${esc(cls?.name || subject.classes?.name || "Not assigned")} · Record: ${esc(String(subject.id).slice(0,8))}</small>
              </div>
              <span class="status">${subjectTopics.length} topic(s)</span>
            </div>
            <div class="row wrap" style="margin-top:12px">
              <input id="newTopic_${esc(subject.id)}" placeholder="Enter a topic name" style="flex:1;min-width:180px">
              <button class="btn primary" type="button" onclick="addGlobalSubjectTopic('${esc(subject.id)}')">+ Add Topic</button>
            </div>
            <div style="margin-top:12px">
              ${subjectTopics.length ? subjectTopics.map(topic => {
                const children = subtopics.filter(item => item.topic_id === topic.id);
                return `
                  <div class="structure-node structure-topic" style="margin:10px 0">
                    <div class="row wrap" style="justify-content:space-between">
                      <strong>📚 ${esc(topic.title)}</strong>
                      <div class="row wrap">
                        <button class="btn success" type="button" onclick="addGlobalSubjectSubtopic('${esc(topic.id)}')">+ Add Subtopic</button>
                        <button class="btn warn" type="button" data-node-title="${esc(topic.title)}" onclick="renameGlobalSubjectNode('topic','${esc(topic.id)}',this.dataset.nodeTitle)">Edit</button>
                        <button class="btn danger" type="button" onclick="deleteGlobalSubjectNode('topic','${esc(topic.id)}')">Delete</button>
                      </div>
                    </div>
                    <div class="row wrap" style="margin:10px 0 0 18px">
                      <input id="newSubtopic_${esc(topic.id)}" placeholder="Enter a subtopic name" style="flex:1;min-width:180px">
                      <button class="btn success" type="button" onclick="addGlobalSubjectSubtopic('${esc(topic.id)}')">+ Add Subtopic</button>
                    </div>
                    <div style="margin:10px 0 0 18px">
                      ${children.length ? children.map(child => `
                        <div class="item" style="margin:6px 0">
                          <span>📑 ${esc(child.title)}</span>
                          <span class="row">
                            <button class="btn warn" type="button" data-node-title="${esc(child.title)}" onclick="renameGlobalSubjectNode('subtopic','${esc(child.id)}',this.dataset.nodeTitle)">Edit</button>
                            <button class="btn danger" type="button" onclick="deleteGlobalSubjectNode('subtopic','${esc(child.id)}')">Delete</button>
                          </span>
                        </div>
                      `).join("") : '<div class="empty small">No subtopics yet. Use + Add Subtopic to create one.</div>'}
                    </div>
                  </div>`;
              }).join("") : '<div class="empty">This subject is ready. Add its first topic above.</div>'}
            </div>
          </section>`;
      }).join("");

      openModalContent(`
        <h2>📚 Global Subject Structure</h2>
        <p class="muted">Every existing and newly created global subject is listed here. Add topics under a subject, then add subtopics under each topic. Nothing is created automatically; you control the curriculum structure.</p>
        <div class="notice"><strong>Structure:</strong> Subject → Topic → Subtopic. Add learning material in the appropriate subtopic after organising the subject.</div>
        <div class="row wrap" style="justify-content:space-between;margin-top:14px">
          <div><strong>${subjects.length} class-specific subject record(s)</strong><div class="muted small">${subjectNameCounts.size} distinct subject name(s) · ${duplicateSubjectNames} name(s) shared across multiple class records</div></div>
          <button class="btn" type="button" onclick="openSubjectHierarchyManager()">↻ Refresh</button>
        </div>
        <div class="row wrap" style="margin:10px 0"><input id="globalSubjectSearch" type="search" placeholder="Search by subject, education level or class…" aria-label="Search global subjects" style="flex:1;min-width:220px"></div>
        <div style="max-height:65vh;overflow:auto;margin-top:10px">
          ${subjectCards || '<div class="empty">No global subjects exist yet. Create subjects in Curriculum Management; they will appear here automatically.</div>'}
        </div>
        <div class="row" style="justify-content:flex-end;margin-top:16px">
          <button class="btn" type="button" onclick="closeModal()">Close</button>
        </div>
      `);
      const search=$("globalSubjectSearch");
      search?.addEventListener("input",function(){
        const q=this.value.trim().toLocaleLowerCase();
        document.querySelectorAll("[data-global-subject-card]").forEach(card=>{
          card.hidden=!card.textContent.toLocaleLowerCase().includes(q);
        });
      });
    } catch (error) {
      console.error("Global subject hierarchy:", error);
      toast("Could not load subject topics and subtopics: " + (error.message || "Database error"), "err");
    }
  }

  async function addGlobalSubjectTopic(subjectId) {
    if (!canManage()) return;
    const input = $("newTopic_" + subjectId);
    const title = input?.value.trim();
    if (!title) { toast("Enter a topic name first.", "err"); return; }
    const { error } = await sb.from("subject_topics").insert({
      subject_id: subjectId, title, created_by: state.authUser?.id || null
    });
    if (error) { toast(error.message, "err"); return; }
    toast("Topic added to the subject.");
    await openSubjectHierarchyManager();
  }

  async function addGlobalSubjectSubtopic(topicId) {
    if (!canManage()) return;
    const input = $("newSubtopic_" + topicId);
    const title = input?.value.trim();
    if (!title) { toast("Enter a subtopic name first.", "err"); return; }
    const { error } = await sb.from("subject_subtopics").insert({
      topic_id: topicId, title, created_by: state.authUser?.id || null
    });
    if (error) { toast(error.message, "err"); return; }
    toast("Subtopic added to the topic.");
    await openSubjectHierarchyManager();
  }

  async function renameGlobalSubjectNode(type, id, oldTitle) {
    if (!canManage()) return;
    const title = prompt(type === "topic" ? "Edit topic name:" : "Edit subtopic name:", oldTitle);
    if (title === null) return;
    if (!title.trim()) { toast("Name cannot be empty.", "err"); return; }
    const table = type === "topic" ? "subject_topics" : "subject_subtopics";
    const { error } = await sb.from(table).update({ title: title.trim() }).eq("id", id);
    if (error) { toast(error.message, "err"); return; }
    toast(type === "topic" ? "Topic updated." : "Subtopic updated.");
    await openSubjectHierarchyManager();
  }

  async function deleteGlobalSubjectNode(type, id) {
    if (!canManage()) return;
    const label = type === "topic" ? "topic and all its subtopics" : "subtopic";
    if (!confirm("Delete this " + label + "? This cannot be undone.")) return;
    const table = type === "topic" ? "subject_topics" : "subject_subtopics";
    const { error } = await sb.from(table).delete().eq("id", id);
    if (error) { toast(error.message, "err"); return; }
    toast(type === "topic" ? "Topic and its subtopics deleted." : "Subtopic deleted.");
    await openSubjectHierarchyManager();
  }


  // Fast cascading curriculum selectors. Levels, classes and subjects are
  // already loaded into state by the main LMS; only fetch the selected
  // subject's topics and selected topic's subtopics, once per session.
  const topicCache = new Map();
  const subtopicCache = new Map();
  const topicRequests = new Map();
  const subtopicRequests = new Map();
  let lessonFormSequence = 0;

  function replaceInputWithSelect(id, placeholder) {
    const old = $(id);
    if (!old || old.tagName === "SELECT") return old;
    const select = document.createElement("select");
    select.id = id;
    select.required = old.required;
    select.className = old.className || "";
    select.style.cssText = old.style.cssText || "";
    select.setAttribute("aria-label", placeholder);
    old.replaceWith(select);
    return select;
  }

  function fillSelect(select, placeholder, rows, valueOf, labelOf, selected = "") {
    if (!select) return;
    const availableRows = Array.isArray(rows) ? rows : [];
    const fragment = document.createDocumentFragment();
    const first = document.createElement("option");
    first.value = "";
    first.textContent = placeholder;
    fragment.appendChild(first);
    availableRows.forEach(row => {
      const option = document.createElement("option");
      option.value = String(valueOf(row) ?? "");
      option.textContent = String(labelOf(row) ?? "");
      fragment.appendChild(option);
    });
    select.replaceChildren(fragment);
    select.value = selected && Array.from(select.options).some(o => o.value === String(selected))
      ? String(selected) : "";
    // Keep populated native selects interactive. Empty dependent selects remain
    // disabled until their parent has a valid selection.
    select.disabled = availableRows.length === 0;
  }

  async function ensureLessonCurriculumData() {
    const hasCompleteCache = Array.isArray(state.levelRows) && state.levelRows.length &&
      Array.isArray(state.classRows) && state.classRows.length &&
      Array.isArray(state.subjectRows) && state.subjectRows.length;
    if (hasCompleteCache) return;

    const [levelsResult, classesResult, subjectsResult] = await Promise.all([
      sb.from("education_levels").select("id,name").order("name"),
      sb.from("classes").select("id,level_id,name").order("name"),
      sb.from("subjects").select("id,class_id,name").order("name")
    ]);
    for (const result of [levelsResult, classesResult, subjectsResult]) {
      if (result.error) throw result.error;
    }
    state.levelRows = levelsResult.data || [];
    state.classRows = classesResult.data || [];
    state.subjectRows = subjectsResult.data || [];
    state.levels = state.levelRows.map(row => row.name).filter(Boolean);
  }

  function findByName(rows, name) {
    const target = String(name || "").trim().toLocaleLowerCase();
    return (rows || []).find(row =>
      String(row.name || "").trim().toLocaleLowerCase() === target
    );
  }

  async function cachedRows(cache, inflight, key, table, foreignKey) {
    if (cache.has(key)) return cache.get(key);
    if (inflight.has(key)) return inflight.get(key);
    const request = sb.from(table)
      .select("id,title")
      .eq(foreignKey, key)
      .order("sort_order", { ascending: true })
      .order("title", { ascending: true })
      .limit(500)
      .then(result => {
        if (result.error) throw result.error;
        const rows = result.data || [];
        cache.set(key, rows);
        return rows;
      })
      .finally(() => inflight.delete(key));
    inflight.set(key, request);
    return request;
  }

  async function populateLessonTopicOptions(selectedTopicId = "", selectedSubtopicId = "") {
    const topicSelect = $("LESSON_TOPIC");
    const subtopicSelect = $("LESSON_SUBTOPIC");
    const subjectSelect = $("LESSON_SUBJECT");
    if (!topicSelect || !subtopicSelect || !subjectSelect) return;

    const sequence = lessonFormSequence;
    const subject = (state.subjectRows || []).find(row => row.id === subjectSelect.dataset.subjectId);
    const subjectId = subject?.id || "";
    fillSelect(topicSelect, "Select a topic", [], row => row.id, row => row.title);
    fillSelect(subtopicSelect, "Select a subtopic", [], row => row.id, row => row.title);
    subtopicSelect.disabled = true;

    if (!subjectId) {
      fillSelect(topicSelect, "Select a subject first", [], row => row.id, row => row.title);
      topicSelect.disabled = true;
      return;
    }

    topicSelect.disabled = true;
    topicSelect.options[0].textContent = "Loading topics…";
    try {
      const topics = await cachedRows(topicCache, topicRequests, subjectId,
        "subject_topics", "subject_id");
      if (sequence !== lessonFormSequence || subjectSelect.dataset.subjectId !== subjectId) return;
      fillSelect(topicSelect, topics.length ? "Choose a topic" : "No topics added for this subject",
        topics, row => row.id, row => row.title, selectedTopicId);
      await loadLessonSubtopics(selectedSubtopicId);
    } catch (error) {
      console.error("Load lesson topics:", error);
      if (sequence === lessonFormSequence) {
        fillSelect(topicSelect, "Topics could not be loaded", [], row => row.id, row => row.title);
        toast("Could not load topics: " + (error.message || "Database error"), "err");
      }
    }
  }

  async function loadLessonSubtopics(selectedSubtopicId = "") {
    const topicSelect = $("LESSON_TOPIC");
    const subtopicSelect = $("LESSON_SUBTOPIC");
    if (!topicSelect || !subtopicSelect) return;
    const topicId = topicSelect.value;
    const sequence = lessonFormSequence;
    fillSelect(subtopicSelect, topicId ? "Loading subtopics…" : "Choose a topic first",
      [], row => row.id, row => row.title);
    if (!topicId) {
      subtopicSelect.disabled = true;
      return;
    }
    try {
      const rows = await cachedRows(subtopicCache, subtopicRequests, topicId,
        "subject_subtopics", "topic_id");
      if (sequence !== lessonFormSequence || topicSelect.value !== topicId) return;
      fillSelect(subtopicSelect, rows.length ? "Choose a subtopic" : "No subtopics added for this topic",
        rows, row => row.id, row => row.title, selectedSubtopicId);
    } catch (error) {
      console.error("Load lesson subtopics:", error);
      if (sequence === lessonFormSequence) {
        fillSelect(subtopicSelect, "Subtopics could not be loaded", [], row => row.id, row => row.title);
        toast("Could not load subtopics: " + (error.message || "Database error"), "err");
      }
    }
  }

  async function setupLessonCurriculumForm(lesson) {
    const form = $("lessonForm");
    const titleInput = $("LESSON_TITLE");
    if (!form || !titleInput) return;

    const levelSelect = replaceInputWithSelect("LESSON_LEVEL", "Education level");
    const classSelect = replaceInputWithSelect("LESSON_CLASS", "Class");
    const subjectSelect = replaceInputWithSelect("LESSON_SUBJECT", "Subject");
    if (!levelSelect || !classSelect || !subjectSelect) return;

    const sequence = ++lessonFormSequence;
    levelSelect.disabled = true;
    classSelect.disabled = true;
    subjectSelect.disabled = true;
    fillSelect(levelSelect, "Loading education levels…", [], row => row.name, row => row.name);
    fillSelect(classSelect, "Choose a level first", [], row => row.name, row => row.name);
    fillSelect(subjectSelect, "Choose a class first", [], row => row.id, row => row.name);

    try {
      await ensureLessonCurriculumData();
      if (sequence !== lessonFormSequence || !form.isConnected) return;

      const levels = state.levelRows || [];
      const classes = state.classRows || [];
      const subjects = state.subjectRows || [];
      const oldLevel = lesson?.level || "";
      const oldClass = lesson?.class || "";
      const oldSubject = lesson?.subject || "";

      fillSelect(levelSelect,
        levels.length ? "Choose education level" : "No education levels found",
        levels, row => row.name, row => row.name, oldLevel);

      const populateSubjects = (selectedSubject = "") => {
        const selectedLevel = levels.find(row => row.name === levelSelect.value);
        const cls = classes.find(row => row.name === classSelect.value &&
          row.level_id === selectedLevel?.id);
        const rows = cls ? subjects.filter(row => row.class_id === cls.id) : [];
        fillSelect(subjectSelect, cls ? "Choose subject" : "Choose a class first",
          rows, row => row.id, row => row.name,
          rows.find(row => row.name === selectedSubject)?.id || "");
        subjectSelect.dataset.subjectId = subjectSelect.value || "";
        // Topic and subtopic are entered manually; no dependent fetch is needed.
      };

      const populateClasses = (selectedClass = "", selectedSubject = "") => {
        const level = levels.find(row => row.name === levelSelect.value);
        const rows = level ? classes.filter(row => row.level_id === level.id) : [];
        fillSelect(classSelect, level ? "Choose class" : "Choose a level first",
          rows, row => row.name, row => row.name, selectedClass);
        populateSubjects(selectedSubject);
      };

      levelSelect.onchange = () => {
        classSelect.value = "";
        subjectSelect.value = "";
        subjectSelect.dataset.subjectId = "";
        lessonFormSequence += 1;
        populateClasses("", "");
      };
      classSelect.onchange = () => {
        subjectSelect.value = "";
        subjectSelect.dataset.subjectId = "";
        lessonFormSequence += 1;
        populateSubjects("");
      };
      subjectSelect.onchange = () => {
        subjectSelect.dataset.subjectId = subjectSelect.value || "";
      };

      const hierarchy = document.createElement("div");
      hierarchy.id = "lessonHierarchyFields";
      hierarchy.className = "notice";
      hierarchy.style.margin = "12px 0";
      hierarchy.innerHTML = `
        <strong>📚 Subject content placement</strong>
        <p class="small" style="margin:5px 0 8px">Enter the topic and subtopic manually. They will be saved under the selected subject; no topic or subtopic dropdown is required.</p>
        <label for="LESSON_TOPIC">Topic</label>
        <input id="LESSON_TOPIC" type="text" maxlength="200" placeholder="Enter topic name">
        <label for="LESSON_SUBTOPIC">Subtopic</label>
        <input id="LESSON_SUBTOPIC" type="text" maxlength="200" placeholder="Enter subtopic name (optional)">
      `;
      form.insertBefore(hierarchy, titleInput.previousElementSibling || titleInput);

      // Restore the names when editing a lesson that already has curriculum IDs.
      if (lesson?.topic_id) {
        try {
          const { data: topicRow, error: topicError } = await sb.from("subject_topics")
            .select("title").eq("id", lesson.topic_id).maybeSingle();
          if (topicError) throw topicError;
          if (topicRow && $("LESSON_TOPIC")) $("LESSON_TOPIC").value = topicRow.title || "";
          if (lesson?.subtopic_id) {
            const { data: subtopicRow, error: subtopicError } = await sb.from("subject_subtopics")
              .select("title").eq("id", lesson.subtopic_id).maybeSingle();
            if (subtopicError) throw subtopicError;
            if (subtopicRow && $("LESSON_SUBTOPIC")) $("LESSON_SUBTOPIC").value = subtopicRow.title || "";
          }
        } catch (error) {
          console.warn("Could not restore lesson topic names:", error);
        }
      }

      if (levels.length) {
        populateClasses(oldClass, oldSubject);
      } else {
        fillSelect(levelSelect, "No education levels available", [], row => row.name, row => row.name);
        toast("No education levels are available. Add education levels in Curriculum Management first.", "err");
      }
    } catch (error) {
      console.error("Initialize lesson curriculum selectors:", error);
      if (sequence === lessonFormSequence && form.isConnected) {
        fillSelect(levelSelect, "Could not load education levels", [], row => row.name, row => row.name);
        toast("Could not load lesson curriculum: " + (error.message || "Database error"), "err");
      }
    }
  }

  const originalOpenLessonModal = window.openLessonModal;
  if (typeof originalOpenLessonModal === "function") {
    window.openLessonModal = function (editId = null) {
      originalOpenLessonModal(editId);
      const lesson = editId
        ? (state.lessons || []).find(row => String(row.id) === String(editId))
        : null;
      setupLessonCurriculumForm(lesson);
    };
  }

  const originalSaveLesson = window.saveLesson;
  if (typeof originalSaveLesson === "function") {
    window.saveLesson = function (event, editId) {
      if (!editId && !$("LESSON_TOPIC")?.value?.trim()) {
        event?.preventDefault();
        toast("Enter a topic before creating a new lesson. A subtopic is optional.", "err");
        return;
      }
      return originalSaveLesson(event, editId);
    };
  }

  window.openSubjectHierarchyManager = openSubjectHierarchyManager;
  window.addGlobalSubjectTopic = addGlobalSubjectTopic;
  window.addGlobalSubjectSubtopic = addGlobalSubjectSubtopic;
  window.renameGlobalSubjectNode = renameGlobalSubjectNode;
  window.deleteGlobalSubjectNode = deleteGlobalSubjectNode;

  document.addEventListener("DOMContentLoaded", ensureButton);
  ensureButton();
})();
