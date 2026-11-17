/* Mboineki LMS — global Subject > Topic > Subtopic manager.
   Loaded after the main LMS and tenant-management scripts. */
(() => {
  "use strict";

  const $ = id => document.getElementById(id);
  const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({
    "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"
  }[c]));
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
      sb.from("education_levels").select("id,name,school_nature").order("name"),
      sb.from("classes").select("id,level_id,name").order("name"),
      sb.from("subjects").select("id,class_id,name").order("name")
    ]);
    for (const result of [levelsResult, classesResult, subjectsResult]) {
      if (result.error) throw result.error;
    }
    const nature = String(state.schoolNature || "UNCLASSIFIED").toUpperCase();
    state.levelRows = (levelsResult.data || []).filter(row =>
      String(row.school_nature || "SECONDARY").toUpperCase() === nature
    );
    const visibleLevelIds = new Set(state.levelRows.map(row => row.id));
    state.classRows = (classesResult.data || []).filter(row => visibleLevelIds.has(row.level_id));
    const visibleClassIds = new Set(state.classRows.map(row => row.id));
    state.subjectRows = (subjectsResult.data || []).filter(row => visibleClassIds.has(row.class_id));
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
    const higherEducation = ["COLLEGE","UNIVERSITY"].includes(String(state.schoolNature || "").toUpperCase());
    const labels = {
      level: higherEducation ? "Programme level" : "Education level",
      className: higherEducation ? "Programme / Department" : "Class",
      subject: higherEducation ? "Course" : "Subject"
    };
    const formLabels = form.querySelectorAll("label");
    formLabels.forEach(label => {
      const target = label.nextElementSibling?.id;
      if (target === "LESSON_LEVEL") label.textContent = labels.level;
      if (target === "LESSON_CLASS") label.textContent = labels.className;
      if (target === "LESSON_SUBJECT") label.textContent = labels.subject;
    });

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

})();
