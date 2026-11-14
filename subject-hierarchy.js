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
        sb.from("subject_topics").select("id,subject_id,title,description,sort_order").order("sort_order").order("title"),
        sb.from("subject_subtopics").select("id,topic_id,title,description,sort_order").order("sort_order").order("title")
      ]);
      for (const result of [subjectsResult, topicsResult, subtopicsResult]) {
        if (result.error) throw result.error;
      }
      const subjects = subjectsResult.data || [];
      const topics = topicsResult.data || [];
      const subtopics = subtopicsResult.data || [];
      const levels = new Map((state.levelRows || []).map(row => [row.id, row.name]));
      const classRows = new Map((state.classRows || []).map(row => [row.id, row]));
      const subjectCards = subjects.map(subject => {
        const cls = classRows.get(subject.class_id);
        const level = cls ? levels.get(cls.level_id) : "";
        const subjectTopics = topics.filter(topic => topic.subject_id === subject.id);
        return `
          <section class="panel" style="margin:12px 0">
            <div class="row wrap" style="justify-content:space-between">
              <div>
                <h3 style="margin:0">📘 ${esc(subject.name)}</h3>
                <small class="muted">${esc(level || "Global curriculum")} · ${esc(cls?.name || "Class")}</small>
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
          <strong>${subjects.length} global subject(s)</strong>
          <button class="btn" type="button" onclick="openSubjectHierarchyManager()">↻ Refresh</button>
        </div>
        <div style="max-height:65vh;overflow:auto;margin-top:10px">
          ${subjectCards || '<div class="empty">No global subjects exist yet. Create subjects in Curriculum Management; they will appear here automatically.</div>'}
        </div>
        <div class="row" style="justify-content:flex-end;margin-top:16px">
          <button class="btn" type="button" onclick="closeModal()">Close</button>
        </div>
      `);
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


  // Add subject-level placement controls to the existing lesson form.
  // Existing lesson editing remains compatible; new lessons must be filed under a subtopic.
  async function populateLessonTopicOptions(selectedTopicId = "", selectedSubtopicId = "") {
    const topicSelect = $("LESSON_TOPIC");
    const subtopicSelect = $("LESSON_SUBTOPIC");
    if (!topicSelect || !subtopicSelect) return;

    const levelName = $("LESSON_LEVEL")?.value?.trim();
    const className = $("LESSON_CLASS")?.value?.trim();
    const subjectName = $("LESSON_SUBJECT")?.value?.trim();
    const cls = (state.classRows || []).find(row =>
      row.name?.toLowerCase() === className?.toLowerCase() &&
      (state.levelRows || []).some(level => level.id === row.level_id && level.name === levelName)
    );
    const subject = (state.subjectRows || []).find(row =>
      row.class_id === cls?.id && row.name?.toLowerCase() === subjectName?.toLowerCase()
    );

    topicSelect.innerHTML = '<option value="">Select a topic</option>';
    subtopicSelect.innerHTML = '<option value="">Select a subtopic</option>';
    subtopicSelect.disabled = true;
    if (!subject) {
      topicSelect.disabled = true;
      topicSelect.innerHTML = '<option value="">Select a valid level, class and subject first</option>';
      return;
    }

    const { data, error } = await sb.from("subject_topics")
      .select("id,title").eq("subject_id", subject.id).order("sort_order").order("title");
    if (error) {
      console.error("Load subject topics:", error);
      topicSelect.innerHTML = '<option value="">Unable to load topics — apply the subject hierarchy migration</option>';
      topicSelect.disabled = true;
      return;
    }
    topicSelect.disabled = false;
    topicSelect.innerHTML += (data || []).map(row =>
      '<option value="' + esc(row.id) + '">' + esc(row.title) + '</option>'
    ).join("");
    if (selectedTopicId) topicSelect.value = selectedTopicId;

    const loadSubtopics = async () => {
      const topicId = topicSelect.value;
      subtopicSelect.innerHTML = '<option value="">Select a subtopic</option>';
      subtopicSelect.disabled = !topicId;
      if (!topicId) return;
      const result = await sb.from("subject_subtopics")
        .select("id,title").eq("topic_id", topicId).order("sort_order").order("title");
      if (result.error) {
        console.error("Load subject subtopics:", result.error);
        toast("Could not load subtopics: " + result.error.message, "err");
        return;
      }
      subtopicSelect.innerHTML += (result.data || []).map(row =>
        '<option value="' + esc(row.id) + '">' + esc(row.title) + '</option>'
      ).join("");
      if (selectedSubtopicId) subtopicSelect.value = selectedSubtopicId;
    };
    topicSelect.onchange = () => { selectedSubtopicId = ""; loadSubtopics(); };
    await loadSubtopics();
  }

  const originalOpenLessonModal = window.openLessonModal;
  if (typeof originalOpenLessonModal === "function") {
    window.openLessonModal = function (editId = null) {
      originalOpenLessonModal(editId);
      const form = $("lessonForm");
      const titleInput = $("LESSON_TITLE");
      if (!form || !titleInput || $("lessonHierarchyFields")) return;
      const lesson = editId ? (state.lessons || []).find(row => String(row.id) === String(editId)) : null;
      const wrapper = document.createElement("div");
      wrapper.id = "lessonHierarchyFields";
      wrapper.className = "notice";
      wrapper.style.margin = "12px 0";
      wrapper.innerHTML = `
        <strong>📚 Subject content placement</strong>
        <p class="small" style="margin:5px 0 8px">Choose the topic and subtopic where this lesson belongs. Create these first in Subject Topics & Subtopics.</p>
        <label for="LESSON_TOPIC">Topic</label>
        <select id="LESSON_TOPIC"><option value="">Loading topics…</option></select>
        <label for="LESSON_SUBTOPIC">Subtopic</label>
        <select id="LESSON_SUBTOPIC"><option value="">Select a subtopic</option></select>
      `;
      form.insertBefore(wrapper, titleInput.previousElementSibling || titleInput);
      const refresh = () => populateLessonTopicOptions(lesson?.topic_id || "", lesson?.subtopic_id || "");
      ["LESSON_LEVEL", "LESSON_CLASS", "LESSON_SUBJECT"].forEach(id => {
        const input = $(id);
        if (input) input.addEventListener("change", () => populateLessonTopicOptions());
      });
      refresh();
    };
  }

  const originalSaveLesson = window.saveLesson;
  if (typeof originalSaveLesson === "function") {
    window.saveLesson = function (event, editId) {
      if (!editId && (!$("LESSON_TOPIC")?.value || !$("LESSON_SUBTOPIC")?.value)) {
        event?.preventDefault();
        toast("Choose a topic and subtopic before creating a new lesson. Add them from Subject Topics & Subtopics if they do not exist yet.", "err");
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
