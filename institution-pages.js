/* Mboineki LMS — institution public website CMS.
   Public pages are tenant-scoped; database RLS and Storage policies enforce
   the same Master Super Admin / own-school School Admin boundary. */
(() => {
  "use strict";

  const BUCKET = "institution-public-media";
  const MAX_FILE = 100 * 1024 * 1024;
  const $ = id => document.getElementById(id);
  const api = () => window.MboinekiLMS;
  const context = () => api()?.state;
  const sb = () => api()?.sb;
  const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({
    "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"
  }[c]));
  const master = () => context()?.profile?.platform_role === "MASTER_SUPER_ADMIN";
  const schoolAdmin = () => context()?.profile?.platform_role === "SCHOOL_ADMIN"
    && String(context()?.profile?.role || "").toUpperCase() === "ADMIN";
  const canManage = () => master() || schoolAdmin();
  const slugify = value => String(value || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 80);
  const toast = (message, type) => window.toast?.(message, type || "ok");
  let selectedSchool = "";
  let editingPage = null;

  function schoolId() {
    return master() ? (selectedSchool || context()?.activeSchoolId || "") : (context()?.profile?.school_id || "");
  }

  async function schoolsForManager() {
    if (!master()) {
      const id = context()?.profile?.school_id;
      const { data, error } = await sb().from("schools")
        .select("id,name,slug,status").eq("id", id).maybeSingle();
      if (error) throw error;
      if (!data || data.status !== "ACTIVE") throw new Error("Your school is not active.");
      return [data];
    }
    const { data, error } = await sb().from("schools")
      .select("id,name,slug,status").order("name");
    if (error) throw error;
    return (data || []).filter(s => s.status === "ACTIVE");
  }

  function publicUrl(school, page = "home") {
    const url = new URL("public.html", window.location.href);
    url.searchParams.set("school", school.slug);
    if (page && page !== "home") url.searchParams.set("page", page);
    return url.toString();
  }

  async function uploadMedia(school, file) {
    if (!file) return "";
    if (file.size > MAX_FILE) throw new Error("Media files must not exceed 100 MB.");
    const allowed = /^(image\/(jpeg|png|webp|gif)|audio\/(mpeg|mp3|mp4|aac|ogg|wav|webm)|video\/(mp4|webm|ogg|quicktime))$/i;
    if (!allowed.test(file.type || "")) throw new Error("Unsupported media type. Use an image, MP3/audio or MP4/WebM video.");
    const path = school.id + "/" + context().profile.id + "/" + crypto.randomUUID() + "-" +
      file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
    const { error } = await sb().storage.from(BUCKET).upload(path, file, {
      upsert: false, contentType: file.type, cacheControl: "3600"
    });
    if (error) throw error;
    const { data } = sb().storage.from(BUCKET).getPublicUrl(path);
    return data?.publicUrl || "";
  }

  function installButton() {
    const tools = $("adminTools");
    if (!tools || !canManage()) return;
    let button = $("institutionPagesButton");
    if (!button) {
      button = document.createElement("button");
      button.id = "institutionPagesButton";
      button.type = "button";
      button.className = "btn primary";
      button.textContent = "🌐 Website Pages";
      button.addEventListener("click", () => window.openInstitutionPagesManager());
      tools.appendChild(button);
    }
    button.classList.remove("hidden");
  }

  async function openManager() {
    if (!canManage()) return toast("Only the Master Super Admin and School Admin can manage public website pages.", "err");
    try {
      const schools = await schoolsForManager();
      if (!schools.length) throw new Error("No active school is available. Select or activate a school first.");
      if (!selectedSchool || !schools.some(s => s.id === selectedSchool)) {
        selectedSchool = master()
          ? (context()?.activeSchoolId && schools.some(s => s.id === context().activeSchoolId) ? context().activeSchoolId : schools[0].id)
          : schools[0].id;
      }
      const school = schools.find(s => s.id === selectedSchool) || schools[0];
      if (master()) context().activeSchoolId = school.id;
      const { data: pages, error } = await sb().from("institution_pages")
        .select("id,school_id,slug,title,page_type,status,summary,updated_at,sort_order")
        .eq("school_id", school.id).order("sort_order").order("title");
      if (error) throw error;
      const schoolOptions = master() ? schools.map(s =>
        '<option value="' + esc(s.id) + '" ' + (s.id === school.id ? "selected" : "") + '>' + esc(s.name) + '</option>'
      ).join("") : '<option value="' + esc(s.id) + '">' + esc(s.name) + '</option>';
      const rows = (pages || []).map(page => `
        <article class="item" style="align-items:center;flex-wrap:wrap">
          <div style="min-width:180px;flex:1">
            <strong>${esc(page.title)}</strong>
            <small class="muted" style="display:block">${esc(page.slug)} · ${esc(page.page_type)} · Updated ${esc(new Date(page.updated_at).toLocaleString())}</small>
            <span class="status ${page.status === "PUBLISHED" ? "" : "disabled"}">${esc(page.status)}</span>
          </div>
          <div class="row wrap">
            <button class="btn" type="button" onclick="editInstitutionPage('${esc(page.id)}')">Edit</button>
            ${page.status === "PUBLISHED" ? '<button class="btn success" type="button" onclick="window.open(' + JSON.stringify(publicUrl(school, page.slug)) + ',\'_blank\',\'noopener\')">View</button>' : ""}
            <button class="btn danger" type="button" onclick="deleteInstitutionPage('${esc(page.id)}')">Delete</button>
          </div>
        </article>`).join("") || '<div class="empty">No pages yet. Create About, Contact, Admissions, News, Policies or any custom page.</div>';
      window.openModalContent(`
        <div class="row wrap" style="justify-content:space-between"><div><h2>🌐 Institution Website & Pages</h2><p class="muted">Manage this institution's public-facing website. Draft pages stay private until published.</p></div><button class="btn" type="button" onclick="closeModal()">Close</button></div>
        <section class="panel">
          ${master() ? '<label>Institution</label><select id="institutionPagesSchool" onchange="window.changeInstitutionPagesSchool(this.value)">' + schoolOptions + '</select>' : '<strong>' + esc(school.name) + '</strong>'}
          <div class="row wrap" style="justify-content:space-between;margin-top:12px">
            <div><strong>Public website</strong><small class="muted" style="display:block">Only published pages and approved media are visible to visitors.</small></div>
            <button class="btn" type="button" onclick="window.open(${JSON.stringify(publicUrl(school))},'_blank','noopener')">Open website</button>
          </div>
        </section>
        <div class="row wrap" style="justify-content:space-between"><h3>Website pages</h3><button class="btn primary" type="button" onclick="newInstitutionPage()">+ Create page</button></div>
        <div class="list" style="max-height:52vh;overflow:auto">${rows}</div>
      `);
    } catch (error) {
      console.error("Institution pages manager:", error);
      toast(error.message || "Could not open the website manager.", "err");
    }
  }

  window.openInstitutionPagesManager = openManager;
  window.changeInstitutionPagesSchool = async id => {
    if (!master()) return toast("Only the Master Super Admin can switch institution websites.", "err");
    selectedSchool = id;
    context().activeSchoolId = id;
    await openManager();
  };

  function blockCard(block = {}) {
    const type = ["heading","text","image","audio","video","link"].includes(block.type) ? block.type : "text";
    return `
      <article class="institution-page-block panel" style="margin:10px 0" data-block-type="${type}">
        <div class="row wrap" style="justify-content:space-between">
          <label style="flex:1;min-width:150px">Content block
            <select class="ip-block-type" onchange="this.closest('.institution-page-block').dataset.blockType=this.value">
              ${["heading","text","image","audio","video","link"].map(t => '<option value="' + t + '" ' + (type === t ? "selected" : "") + '>' + t[0].toUpperCase() + t.slice(1) + '</option>').join("")}
            </select>
          </label>
          <button class="btn danger" type="button" onclick="this.closest('.institution-page-block').remove()">Remove block</button>
        </div>
        <label>Block heading / caption</label><input class="ip-block-title" maxlength="180" value="${esc(block.title || "")}" placeholder="Optional heading">
        <label>Text content</label><textarea class="ip-block-body" rows="4" maxlength="12000" placeholder="Write your content here">${esc(block.body || "")}</textarea>
        <label>Media URL (filled automatically after upload; can also paste a public URL)</label><input class="ip-block-url" type="url" value="${esc(block.url || "")}" placeholder="https://…">
        <label>Upload image, MP3 or video</label><input class="ip-block-file" type="file" accept="image/jpeg,image/png,image/webp,image/gif,audio/mpeg,audio/mp3,audio/ogg,audio/wav,audio/mp4,video/mp4,video/webm,video/quicktime">
        <small class="muted">Image blocks display images; Audio blocks play MP3/audio; Video blocks play supported video formats. Link blocks use the URL above.</small>
      </article>`;
  }

  function renderEditor(page, school) {
    editingPage = page || null;
    const blocks = Array.isArray(page?.content) ? page.content : [
      { type:"heading", title: page?.title || "About our institution", body:"" },
      { type:"text", title:"", body:"Write your institution's story, mission, vision and values." }
    ];
    window.openModalContent(`
      <div class="row wrap" style="justify-content:space-between"><div><h2>${page ? "Edit page" : "Create a page"}</h2><p class="muted">${esc(school.name)} · Changes are saved as drafts until published.</p></div><button class="btn" type="button" onclick="window.openInstitutionPagesManager()">Back to pages</button></div>
      <form id="institutionPageForm" onsubmit="saveInstitutionPage(event,'${esc(school.id)}','${esc(page?.id || "")}')">
        <div class="grid">
          <div><label>Page title</label><input id="ipTitle" maxlength="160" required value="${esc(page?.title || "")}" placeholder="About Us"></div>
          <div><label>URL slug</label><input id="ipSlug" maxlength="80" pattern="[a-z0-9]+([-/][a-z0-9]+)*" required value="${esc(page?.slug || "")}" placeholder="about-us"><small class="muted">Example: about, contact, admissions, policies</small></div>
          <div><label>Page category</label><select id="ipType">${["ABOUT","CONTACT","ADMISSIONS","NEWS","POLICIES","GALLERY","CUSTOM"].map(t => '<option value="' + t + '" ' + ((page?.page_type || "CUSTOM") === t ? "selected" : "") + '>' + t + '</option>').join("")}</select></div>
          <div><label>Publication status</label><select id="ipStatus"><option value="DRAFT" ${!page || page.status === "DRAFT" ? "selected" : ""}>Draft — private</option><option value="PUBLISHED" ${page?.status === "PUBLISHED" ? "selected" : ""}>Published — public</option><option value="ARCHIVED" ${page?.status === "ARCHIVED" ? "selected" : ""}>Archived — hidden</option></select></div>
        </div>
        <label>Short page introduction</label><textarea id="ipSummary" rows="2" maxlength="500" placeholder="A short description for visitors">${esc(page?.summary || "")}</textarea>
        <section class="panel">
          <h3>Page background image</h3>
          <input id="ipBackgroundUrl" type="url" value="${esc(page?.background_url || "")}" placeholder="Background image URL (optional)">
          <label>Upload background image</label><input id="ipBackgroundFile" type="file" accept="image/jpeg,image/png,image/webp,image/gif">
          <small class="muted">A background image is shown in the page hero with a readable overlay. Maximum upload size: 100 MB.</small>
        </section>
        <div class="row wrap" style="justify-content:space-between"><h3>Page content blocks</h3><div class="row wrap"><button class="btn" type="button" onclick="addInstitutionPageBlock('text')">+ Text</button><button class="btn" type="button" onclick="addInstitutionPageBlock('image')">+ Image</button><button class="btn" type="button" onclick="addInstitutionPageBlock('audio')">+ MP3 / Audio</button><button class="btn" type="button" onclick="addInstitutionPageBlock('video')">+ Video</button><button class="btn" type="button" onclick="addInstitutionPageBlock('link')">+ Link</button></div></div>
        <div id="institutionPageBlocks">${blocks.map(blockCard).join("")}</div>
        <section class="panel">
          <h3>Search engine information</h3>
          <label>SEO title</label><input id="ipSeoTitle" maxlength="160" value="${esc(page?.seo_title || "")}">
          <label>SEO description</label><textarea id="ipSeoDescription" rows="2" maxlength="320">${esc(page?.seo_description || "")}</textarea>
        </section>
        <div class="row wrap" style="justify-content:flex-end"><button type="button" class="btn" onclick="window.openInstitutionPagesManager()">Cancel</button><button type="submit" class="btn primary">Save page</button></div>
      </form>
    `);
    $("ipTitle")?.addEventListener("input", () => {
      const slug = $("ipSlug");
      if (slug && !slug.dataset.touched) slug.value = slugify($("ipTitle").value);
    });
    $("ipSlug")?.addEventListener("input", e => { e.target.dataset.touched = "1"; });
  }

  window.newInstitutionPage = async () => {
    if (!canManage()) return toast("You are not authorised to create pages.", "err");
    try {
      const schools = await schoolsForManager();
      const school = schools.find(s => s.id === schoolId()) || schools[0];
      if (!school) throw new Error("Select an active school first.");
      if (master()) selectedSchool = school.id;
      renderEditor(null, school);
    } catch (error) { toast(error.message, "err"); }
  };

  window.editInstitutionPage = async id => {
    if (!canManage()) return toast("You are not authorised to edit pages.", "err");
    try {
      const { data, error } = await sb().from("institution_pages").select("*").eq("id", id).single();
      if (error) throw error;
      if (master()) selectedSchool = data.school_id;
      const school = (await schoolsForManager()).find(s => s.id === data.school_id);
      if (!school) throw new Error("This institution is unavailable.");
      renderEditor(data, school);
    } catch (error) { toast(error.message || "Could not open the page.", "err"); }
  };

  window.addInstitutionPageBlock = type => {
    const container = $("institutionPageBlocks");
    if (!container) return;
    container.insertAdjacentHTML("beforeend", blockCard({ type }));
  };

  window.saveInstitutionPage = async (event, id, pageId) => {
    event.preventDefault();
    if (!canManage()) return toast("Only authorised institution administrators can save pages.", "err");
    const school = (await schoolsForManager()).find(s => s.id === id);
    if (!school) return toast("The selected institution is unavailable.", "err");
    const title = $("ipTitle")?.value.trim();
    const slug = slugify($("ipSlug")?.value);
    if (!title || title.length < 2 || !slug) return toast("Enter a valid page title and URL slug.", "err");
    const submit = event.submitter;
    if (submit) { submit.disabled = true; submit.textContent = "Saving…"; }
    try {
      let backgroundUrl = $("ipBackgroundUrl")?.value.trim() || null;
      const backgroundFile = $("ipBackgroundFile")?.files?.[0];
      if (backgroundFile) { if (!String(backgroundFile.type || "").startsWith("image/")) throw new Error("The page background must be an image."); backgroundUrl = await uploadMedia(school, backgroundFile); }
      const blocks = [];
      for (const card of document.querySelectorAll("#institutionPageBlocks .institution-page-block")) {
        const type = card.querySelector(".ip-block-type")?.value || "text";
        const title = card.querySelector(".ip-block-title")?.value.trim() || "";
        const body = card.querySelector(".ip-block-body")?.value || "";
        let url = card.querySelector(".ip-block-url")?.value.trim() || "";
        const file = card.querySelector(".ip-block-file")?.files?.[0];
        if (file) { const expected = type === "image" ? "image/" : type === "audio" ? "audio/" : type === "video" ? "video/" : ""; if (expected && !String(file.type || "").startsWith(expected)) throw new Error("Choose a " + type + " file for this content block."); url = await uploadMedia(school, file); }
        blocks.push({ type, title, body, url });
      }
      const payload = {
        school_id: school.id, slug, title,
        page_type: $("ipType")?.value || "CUSTOM",
        status: $("ipStatus")?.value || "DRAFT",
        summary: $("ipSummary")?.value || "",
        content: blocks,
        background_url: backgroundUrl,
        seo_title: $("ipSeoTitle")?.value.trim() || null,
        seo_description: $("ipSeoDescription")?.value.trim() || null,
        sort_order: pageId ? (editingPage?.sort_order || 100) : 100,
        updated_by: context().profile.id
      };
      let result;
      if (pageId) {
        result = await sb().from("institution_pages").update(payload).eq("id", pageId).eq("school_id", school.id);
      } else {
        result = await sb().from("institution_pages").insert({ ...payload, created_by: context().profile.id });
      }
      if (result.error) throw result.error;
      toast(payload.status === "PUBLISHED" ? "Page saved and published." : "Page saved as a draft.");
      await openManager();
    } catch (error) {
      console.error("Saving institution page:", error);
      toast(error.message || "Could not save this page.", "err");
    } finally {
      if (submit) { submit.disabled = false; submit.textContent = "Save page"; }
    }
  };

  window.deleteInstitutionPage = async id => {
    if (!canManage() || !window.confirm("Delete this page permanently? Uploaded media files are not automatically removed.")) return;
    try {
      const { error } = await sb().from("institution_pages").delete().eq("id", id);
      if (error) throw error;
      toast("Page deleted.");
      await openManager();
    } catch (error) { toast(error.message || "Could not delete this page.", "err"); }
  };

  const oldApply = window.applyPermissionsToUI;
  window.applyPermissionsToUI = function(...args) {
    if (typeof oldApply === "function") oldApply.apply(this, args);
    installButton();
    $("institutionPagesButton")?.classList.toggle("hidden", !canManage());
  };
  const oldBoot = window.bootUI;
  if (typeof oldBoot === "function") {
    window.bootUI = function(...args) {
      const result = oldBoot.apply(this, args);
      installButton();
      return result;
    };
  }
  document.addEventListener("DOMContentLoaded", installButton, { once:true });
})();