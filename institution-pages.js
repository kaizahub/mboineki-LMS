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
    const base = new URL("/i/" + encodeURIComponent(school.slug), window.location.origin);
    if (page && page !== "home") base.pathname += "/" + encodeURIComponent(page);
    return base.toString();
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
      const { data: domainRows, error: domainError } = await sb().from("school_domains")
        .select("id,domain,verification_token,verified_at,created_at")
        .eq("school_id", school.id).order("created_at", { ascending: false });
      if (domainError && domainError.code !== "42P01") throw domainError;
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
            ${page.status === "PUBLISHED" ? `<a class="btn success" href="${esc(publicUrl(school, page.slug))}" target="_blank" rel="noopener">View</a>` : ""}
            <button class="btn danger" type="button" onclick="deleteInstitutionPage('${esc(page.id)}')">Delete</button>
          </div>
        </article>`).join("") || '<div class="empty">No pages yet. Create About, Contact, Admissions, News, Policies or any custom page.</div>';
      window.openModalContent(`
        <div class="row wrap" style="justify-content:space-between"><div><h2>🌐 Institution Website & Pages</h2><p class="muted">Manage this institution's public-facing website. Draft pages stay private until published.</p></div><button class="btn" type="button" onclick="closeModal()">Close</button></div>
        <section class="panel">
          ${master() ? '<label>Institution</label><select id="institutionPagesSchool" onchange="window.changeInstitutionPagesSchool(this.value)">' + schoolOptions + '</select>' : '<strong>' + esc(school.name) + '</strong>'}
          <div class="row wrap" style="justify-content:space-between;margin-top:12px">
            <div><strong>Public website</strong><small class="muted" style="display:block">Only published pages and approved media are visible to visitors.</small></div>
            <a class="btn" href="${esc(publicUrl(school))}" target="_blank" rel="noopener">Open website</a>
          </div>
          <div class="row wrap" style="justify-content:space-between;margin-top:14px">
            <div><strong>Custom school domain</strong><small class="muted" style="display:block">Connect a domain you own to this school's public website.</small></div>
            <button class="btn" type="button" onclick="window.addInstitutionDomain('${esc(school.id)}')">+ Add domain</button>
          </div>
          ${domainRows.length ? '<div class="list" style="margin-top:10px">' + domainRows.map(d => '<article class="item" style="display:block"><div class="row wrap" style="justify-content:space-between"><strong>' + esc(d.domain) + '</strong><span class="status ' + (d.verified_at ? '' : 'disabled') + '">' + (d.verified_at ? 'VERIFIED' : 'PENDING DNS') + '</span></div><p class="small muted">TXT host: <code>_mboineki-verify.' + esc(d.domain) + '</code></p><p class="small muted">TXT value: <code>mboineki-verification=' + esc(d.verification_token) + '</code></p><p class="small muted">After adding the TXT record, attach this hostname to the eSchool Worker in Cloudflare. The first request after DNS propagation completes verification automatically.</p><button class="btn danger" type="button" onclick="window.deleteInstitutionDomain(\'' + esc(d.id) + '\')">Remove domain</button></article>').join('') + '</div>' : '<p class="small muted" style="margin-top:10px">No custom domains connected yet. You can continue using the free /i/ school website address.</p>'}
        </section>
        <div class="row wrap" style="justify-content:space-between"><h3>Website pages</h3><button class="btn primary" type="button" onclick="newInstitutionPage()">+ Create page</button></div>
        <div class="list" style="max-height:52vh;overflow:auto">${rows}</div>
      `);
    } catch (error) {
      console.error("Institution pages manager:", error);
      toast(error.message || "Could not open the website manager.", "err");
    }
  }


  window.addInstitutionDomain = async schoolIdValue => {
    if (!canManage()) return toast("You are not authorised to connect school domains.", "err");
    const school = (await schoolsForManager()).find(item => item.id === schoolIdValue);
    if (!school) return toast("The selected school is unavailable.", "err");
    const entered = window.prompt("Enter the domain you own, for example www.example.com. Do not include https:// or a page path.");
    if (!entered) return;
    const domain = entered.trim().toLowerCase().replace(/\\.$/, "");
    if (domain.length > 253 || !/^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\\.)+[a-z]{2,63}$/.test(domain)) {
      return toast("Enter a valid public domain name without a protocol, port or path.", "err");
    }
    const bytes = new Uint8Array(32);
    crypto.getRandomValues(bytes);
    const token = Array.from(bytes, value => value.toString(16).padStart(2, "0")).join("");
    try {
      const { error } = await sb().from("school_domains").insert({
        school_id: school.id,
        domain,
        verification_token: token,
        created_by: context().profile.id
      });
      if (error) throw error;
      toast("Domain added. Publish the DNS TXT record shown in the website manager.");
      await openManager();
    } catch (error) {
      toast(error.message || "Could not add this domain. It may already belong to another school.", "err");
    }
  };

  window.deleteInstitutionDomain = async id => {
    if (!canManage() || !window.confirm("Remove this custom domain from the school website?")) return;
    try {
      const { error } = await sb().from("school_domains").delete().eq("id", id);
      if (error) throw error;
      toast("Custom domain removed.");
      await openManager();
    } catch (error) {
      toast(error.message || "Could not remove the domain.", "err");
    }
  };

  window.openInstitutionPagesManager = openManager;
  window.changeInstitutionPagesSchool = async id => {
    if (!master()) return toast("Only the Master Super Admin can switch institution websites.", "err");
    selectedSchool = id;
    context().activeSchoolId = id;
    await openManager();
  };

  function installRichEditorStyles() {
    if ($("institutionRichEditorStyles")) return;
    const style=document.createElement("style"); style.id="institutionRichEditorStyles";
    style.textContent=".ip-rich-toolbar{gap:5px;padding:8px;background:var(--surface3,#1b1028);border:1px solid var(--line);border-radius:9px;margin:5px 0 8px;align-items:center}" +
      ".ip-rich-toolbar select{width:auto;min-width:100px;padding:7px;font-size:12px}" +
      ".ip-rich-toolbar .btn{padding:7px 10px;min-width:32px}" +
      ".ip-color-picker{display:flex!important;align-items:center;gap:5px;margin:0!important;font-size:11px!important}" +
      ".ip-color-picker input{width:34px;height:30px;padding:2px}" +
      ".ip-rich-editor{min-height:150px;max-height:45vh;overflow:auto;border:1px solid var(--line);border-radius:10px;background:#fff;color:#263445;padding:14px;line-height:1.65;text-align:left;outline:none;white-space:normal}" +
      ".ip-rich-editor:focus{border-color:var(--primary);box-shadow:0 0 0 2px #8b5cf633}" +
      ".ip-rich-editor:empty:before{content:attr(data-placeholder);color:#94a3b8;pointer-events:none}" +
      ".ip-rich-editor p,.ip-rich-editor div{text-align:left;margin:0 0 .65em}" +
      ".ip-rich-editor h2,.ip-rich-editor h3,.ip-rich-editor h4{text-align:center;margin:.65em 0}" +
      ".ip-rich-editor ul,.ip-rich-editor ol{padding-left:2em}" + ".ip-rich-editor img{max-width:100%;height:auto;cursor:pointer;border-radius:6px}" + ".ip-rich-editor img.selected-image{outline:2px solid var(--primary);outline-offset:2}";
    document.head.appendChild(style);
  }
  window.insertInstitutionImage = button => {const card=button.closest(".institution-page-block"),editor=card?.querySelector(".ip-rich-editor");if(!editor)return;const sel=window.getSelection(),saved=sel&&sel.rangeCount?sel.getRangeAt(0).cloneRange():null;const url=prompt("Paste a public image URL (http or https):");if(!url)return;try{const u=new URL(url);if(!["http:","https:"].includes(u.protocol))throw new Error();editor.focus();const img=document.createElement("img");img.src=u.href;img.alt="Institution image";img.style.display="inline-block";img.style.width="35%";img.style.maxWidth="100%";img.style.height="auto";img.style.margin="0 6px";if(saved&&editor.contains(saved.commonAncestorContainer)){saved.insertNode(img);saved.setStartAfter(img);saved.collapse(true);const selection=window.getSelection();selection.removeAllRanges();selection.addRange(saved);}else editor.appendChild(img);card._selectedRichImage=img;}catch{toast("Please enter a valid image URL.","err");}};
  window.formatInstitutionText = (button, command) => {
    const editor=button.closest(".institution-page-block")?.querySelector(".ip-rich-editor");
    if(!editor) return;
    editor.focus();
    document.execCommand(command,false,null);
  };
  function bindRichEditorControls(card) {
    const editor=card.querySelector(".ip-rich-editor"),toolbar=card.querySelector(".ip-rich-toolbar");
    const font=toolbar?.querySelector(".ip-font-family"),size=toolbar?.querySelector(".ip-font-size");
    const color=toolbar?.querySelector(".ip-text-color"),highlight=toolbar?.querySelector(".ip-highlight-color");
    font?.addEventListener("change",()=>{editor?.focus();document.execCommand("fontName",false,font.value)});
    editor?.addEventListener("click",e=>{const img=e.target?.closest("img");card._selectedRichImage=img||null;editor.querySelectorAll("img.selected-image").forEach(n=>n.classList.remove("selected-image"));if(img)img.classList.add("selected-image");});
    toolbar?.querySelector(".ip-image-position")?.addEventListener("change",e=>{const img=card._selectedRichImage;if(!img){toast("Click an image inside the text first.","err");e.target.value="";return;}const v=e.target.value;img.style.float="";img.style.display="";img.style.margin="";img.style.width="";img.style.maxWidth="100%";if(v==="left"){img.style.float="left";img.style.width="35%";img.style.margin="0 16px 12px 0"}else if(v==="right"){img.style.float="right";img.style.width="35%";img.style.margin="0 0 12px 16px"}else if(v==="center"){img.style.display="block";img.style.float="none";img.style.width="45%";img.style.margin="12px auto"}else if(v==="inline"){img.style.display="inline-block";img.style.float="none";img.style.width="auto";img.style.margin="0 6px"}else if(v==="full"){img.style.display="block";img.style.float="none";img.style.width="100%";img.style.margin="12px 0"}e.target.value="";});
    toolbar?.querySelector(".ip-image-width")?.addEventListener("change",e=>{const img=card._selectedRichImage;if(!img){toast("Click an image inside the text first.","err");e.target.value="";return;}if(e.target.value)img.style.width=e.target.value;img.style.maxWidth="100%";e.target.value="";});
    size?.addEventListener("change",()=>{editor?.focus();document.execCommand("fontSize",false,"7");editor?.querySelectorAll("font[size='7']").forEach(n=>{n.removeAttribute("size");n.style.fontSize=size.value})});
    color?.addEventListener("input",()=>{editor?.focus();document.execCommand("foreColor",false,color.value)});
    highlight?.addEventListener("input",()=>{editor?.focus();document.execCommand("hiliteColor",false,highlight.value)});
  }
  function sanitizeRichHtml(html) {
    const doc=new DOMParser().parseFromString(String(html||""),"text/html");
    const allowed=new Set(["P","BR","B","STRONG","I","EM","U","S","UL","OL","LI","BLOCKQUOTE","H2","H3","H4","SPAN","FONT","IMG"]);
    const safeStyles=new Set(["font-family","font-size","color","text-align","float","width","max-width","display","margin","margin-left","margin-right","vertical-align"]);
    const walk=node=>{
      if(node.nodeType===Node.TEXT_NODE) return document.createTextNode(node.nodeValue||"");
      if(node.nodeType!==Node.ELEMENT_NODE) return document.createDocumentFragment();
      if(!allowed.has(node.tagName)){const frag=document.createDocumentFragment();Array.from(node.childNodes).forEach(n=>frag.appendChild(walk(n)));return frag;}
      const el=document.createElement(node.tagName==="FONT"?"span":node.tagName.toLowerCase());
      if(node.tagName==="IMG"){const src=node.getAttribute("src")||"";try{const u=new URL(src,location.href);if(!["http:","https:"].includes(u.protocol))return document.createDocumentFragment();el.setAttribute("src",u.href);el.setAttribute("alt",String(node.getAttribute("alt")||"").slice(0,300));}catch{return document.createDocumentFragment();}}
      let rawStyle=node.getAttribute("style")||"";
      if(node.tagName==="FONT"){if(node.getAttribute("face"))rawStyle+=";font-family:"+node.getAttribute("face");if(node.getAttribute("color"))rawStyle+=";color:"+node.getAttribute("color");if(node.getAttribute("size"))rawStyle+=";font-size:"+({"1":"10px","2":"12px","3":"14px","4":"16px","5":"18px","6":"24px","7":"32px"}[node.getAttribute("size")]||"");}
      if(rawStyle) rawStyle.split(";").forEach(pair=>{
        const i=pair.indexOf(":");if(i<1)return;
        const k=pair.slice(0,i).trim().toLowerCase(),v=pair.slice(i+1).trim();
        if(!safeStyles.has(k)||/url\s*\(|expression|[<>]/i.test(v))return;
        if(k==="font-size"&&!/^\d{1,2}(px|pt|rem|em)$/.test(v))return;
        if(k==="color"&&!/^(#[0-9a-f]{3,8}|[a-z]{3,20}|rgb\(\s*\d+\s*,\s*\d+\s*,\s*\d+\s*\))$/i.test(v))return;
        if(k==="font-family"&&!/^[a-z0-9 ,"'_-]+$/i.test(v))return;
        if(k==="text-align"&&!/^(left|center|right|justify)$/.test(v))return;
        if(k==="float"&&!/^(left|right|none)$/.test(v))return;
        if((k==="width"||k==="max-width")&&!/^(auto|\d{1,3}%|\d{1,3}px|\d{1,3}rem)$/.test(v))return;
        if(k==="display"&&!/^(inline|inline-block|block)$/.test(v))return;
        if(k==="margin"&&!/^(0 16px 12px 0|0 0 12px 16px|12px auto|12px 0|0 6px)$/.test(v))return;
        if(k.startsWith("margin-")&&!/^(0|6px|12px|16px|auto)$/.test(v))return;
        el.style.setProperty(k,v);
      });
      if(node.tagName!=="IMG")Array.from(node.childNodes).forEach(n=>el.appendChild(walk(n)));
      return el;
    };
    const out=document.createElement("div");Array.from(doc.body.childNodes).forEach(n=>out.appendChild(walk(n)));return out.innerHTML;
  }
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
        <label>Rich text content</label>
        <div class="ip-rich-toolbar row wrap">
          <select class="ip-font-family" title="Font family"><option value="Arial">Arial</option><option value="Georgia">Georgia</option><option value="Verdana">Verdana</option><option value="Tahoma">Tahoma</option><option value="Trebuchet MS">Trebuchet MS</option><option value="Times New Roman">Times New Roman</option><option value="Courier New">Courier New</option><option value="Inter">Inter</option></select>
          <select class="ip-font-size" title="Font size"><option value="12px">12</option><option value="14px">14</option><option value="16px" selected>16</option><option value="18px">18</option><option value="20px">20</option><option value="24px">24</option><option value="28px">28</option><option value="32px">32</option><option value="40px">40</option></select>
          <button class="btn" type="button" onclick="formatInstitutionText(this,'bold')" title="Bold"><strong>B</strong></button><button class="btn" type="button" onclick="formatInstitutionText(this,'italic')" title="Italic"><em>I</em></button><button class="btn" type="button" onclick="formatInstitutionText(this,'underline')" title="Underline"><u>U</u></button>
          <button class="btn" type="button" onclick="formatInstitutionText(this,'justifyLeft')" title="Align left">↤</button><button class="btn" type="button" onclick="formatInstitutionText(this,'justifyCenter')" title="Center">↔</button><button class="btn" type="button" onclick="formatInstitutionText(this,'justifyRight')" title="Align right">↦</button><button class="btn" type="button" onclick="formatInstitutionText(this,'insertUnorderedList')" title="Bulleted list">• List</button><button class="btn" type="button" onclick="insertInstitutionImage(this)" title="Insert image at cursor">Insert image</button><select class="ip-image-position" title="Position selected image"><option value="">Image position</option><option value="left">Float left (wrap text)</option><option value="right">Float right (wrap text)</option><option value="center">Centered</option><option value="inline">Inline</option><option value="full">Full width</option></select><select class="ip-image-width" title="Image width"><option value="">Image width</option><option value="20%">20%</option><option value="30%">30%</option><option value="40%">40%</option><option value="50%">50%</option><option value="60%">60%</option><option value="75%">75%</option><option value="100%">100%</option></select>
          <label class="ip-color-picker">Text <input class="ip-text-color" type="color" value="#334155" title="Text color"></label><label class="ip-color-picker">Highlight <input class="ip-highlight-color" type="color" value="#fff3b0" title="Highlight color"></label>
        </div>
        <div class="ip-rich-editor" contenteditable="true" role="textbox" aria-multiline="true" data-placeholder="Write your content here…">\${esc(block.body_html || block.body || "")}</div>
        <small class="muted">Click an image to select it, then choose image position and width. Float left/right wraps text around images.</small>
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
          <div><label>Publication status</label><select id="ipStatus"><option value="PUBLISHED" ${!page || page.status === "PUBLISHED" ? "selected" : ""}>Published — public</option><option value="DRAFT" ${page?.status === "DRAFT" ? "selected" : ""}>Draft — private</option><option value="ARCHIVED" ${page?.status === "ARCHIVED" ? "selected" : ""}>Archived — hidden</option></select></div>
        </div>
        <label>Short page introduction</label><textarea id="ipSummary" rows="2" maxlength="500" placeholder="A short description for visitors">${esc(page?.summary || "")}</textarea>
        <section class="panel">
          <h3>Page hero background</h3>
          <input id="ipBackgroundUrl" type="url" value="${esc(page?.background_url || "")}" placeholder="Background image or MP4/WebM video URL (optional)">
          <label>Upload background image or video</label><input id="ipBackgroundFile" type="file" accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm,video/ogg">
          <small class="muted">Use a high-quality image or a short muted video. The hero automatically adds a dark readability overlay. Maximum upload size: 100 MB.</small>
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
    installRichEditorStyles();
    document.querySelectorAll("#institutionPageBlocks .institution-page-block").forEach(bindRichEditorControls);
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
    const card=container.lastElementChild;
    if(card) bindRichEditorControls(card);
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
      if (backgroundFile) {
        const kind = String(backgroundFile.type || "");
        if (!kind.startsWith("image/") && !kind.startsWith("video/")) throw new Error("Choose an image or supported video for the page background.");
        backgroundUrl = await uploadMedia(school, backgroundFile);
      }
      const blocks = [];
      for (const card of document.querySelectorAll("#institutionPageBlocks .institution-page-block")) {
        const type = card.querySelector(".ip-block-type")?.value || "text";
        const title = card.querySelector(".ip-block-title")?.value.trim() || "";
        const editor = card.querySelector(".ip-rich-editor");
        const bodyHtml = sanitizeRichHtml(editor?.innerHTML || "");
        const body = editor?.innerText || "";
        let url = card.querySelector(".ip-block-url")?.value.trim() || "";
        const file = card.querySelector(".ip-block-file")?.files?.[0];
        if (file) { const expected = type === "image" ? "image/" : type === "audio" ? "audio/" : type === "video" ? "video/" : ""; if (expected && !String(file.type || "").startsWith(expected)) throw new Error("Choose a " + type + " file for this content block."); url = await uploadMedia(school, file); }
        blocks.push({ type, title, body, body_html: bodyHtml, url });
      }
      const payload = {
        school_id: school.id, slug, title,
        page_type: $("ipType")?.value || "CUSTOM",
        status: $("ipStatus")?.value || "PUBLISHED",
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
    installInstitutionWebsiteNav();
    refreshInstitutionWebsiteNav(true);
    $("institutionPagesButton")?.classList.toggle("hidden", !canManage());
  };
  const oldBoot = window.bootUI;
  if (typeof oldBoot === "function") {
    window.bootUI = function(...args) {
      const result = oldBoot.apply(this, args);
      installButton();
      installInstitutionWebsiteNav();
      refreshInstitutionWebsiteNav(true);
      return result;
    };
  }

  /* Persistent institution website navigation in the LMS curriculum sidebar. */
  let institutionMenuSchoolId = "";
  let institutionMenuObserver = null;
  let institutionMenuRequest = 0;

  function installInstitutionWebsiteStyles() {
    if (document.getElementById("institutionWebsiteNavStyles")) return;
    const style = document.createElement("style");
    style.id = "institutionWebsiteNavStyles";
    style.textContent = ".institution-website-nav{margin:16px 2px 8px;padding:12px 9px;border:1px solid var(--line);border-radius:12px;background:var(--surface)}" +
      ".institution-website-heading{display:flex;align-items:center;gap:8px;padding:2px 4px 10px;font-size:12px;color:var(--text)}" +
      ".institution-website-links{display:grid;gap:3px}" +
      ".institution-website-link{display:flex;align-items:center;gap:8px;width:100%;padding:8px 9px;border:0;border-radius:7px;background:transparent;color:var(--text);text-align:left;font-size:12px;cursor:pointer}" +
      ".institution-website-link:hover,.institution-website-link.active{background:var(--surface2);color:var(--primary)}" +
      ".institution-website-link small{margin-left:auto;font-size:9px;opacity:.7}" +
      ".institution-website-manage{width:100%;margin-top:8px;text-align:left}" +
      ".institution-website-picker{width:100%;margin:0 0 8px;padding:7px;border:1px solid var(--line);border-radius:7px;background:var(--surface);color:var(--text);font:inherit;font-size:11px}" +
      ".institution-website-link{transition:background .18s ease,color .18s ease}";
    document.head.appendChild(style);
  }

  function showInstitutionWebsitePage(school, slug) {
    if (!school || !school.slug || !slug) return;
    // Public sites are standalone pages. Never embed them in an iframe:
    // the production host may correctly send X-Frame-Options: DENY.
    const url = publicUrl(school, slug);
    const opened = window.open(url, "_blank");
    if (opened) opened.opener = null;
    else toast("Allow pop-ups to open the institution website in a new tab.", "err");
    document.querySelectorAll(".institution-website-link").forEach(node =>
      node.classList.toggle("active", node.dataset.pageSlug === slug)
    );
    $("schoolDashboardButton")?.classList.remove("active");
  }

  async function refreshInstitutionWebsiteNav(force) {
    if (!context()?.profile || !sb()) return;
    const tree = $("tree");
    const nav = $("institutionWebsiteNav");
    if (!tree || !nav) return;
    const links = $("institutionWebsitePageLinks");
    if (!links) return;

    const requestId = ++institutionMenuRequest;
    try {
      let school;

      if (master()) {
        // The sidebar is always scoped to the institution currently active
        // in the LMS. It must never expose a tenant selector or retain a
        // previously selected institution after the platform context changes.
        const result = await sb().from("schools").select("id,name,slug,status")
          .eq("status", "ACTIVE").order("name");
        if (result.error) throw result.error;
        const schools = result.data || [];
        if (!schools.length) {
          links.innerHTML = '<span class="muted">No active institution website is available.</span>';
          return;
        }

        const activeId = context()?.activeSchoolId;
        const targetId = activeId && schools.some(item => item.id === activeId)
          ? activeId
          : (institutionMenuSchoolId && schools.some(item => item.id === institutionMenuSchoolId)
            ? institutionMenuSchoolId : schools[0].id);

        institutionMenuSchoolId = targetId;
        school = schools.find(item => item.id === targetId);
      } else {
        // A school-level account can only ever resolve its own school.
        const id = context()?.profile?.school_id;
        if (!id) throw new Error("Your account is not assigned to an institution.");
        const result = await sb().from("schools").select("id,name,slug,status")
          .eq("id", id).eq("status", "ACTIVE").maybeSingle();
        if (result.error) throw result.error;
        school = result.data;
        if (!school) throw new Error("Your institution website is unavailable.");
        institutionMenuSchoolId = school.id;
      }

      if (!school || requestId !== institutionMenuRequest) return;
      const result = await sb().from("institution_pages")
        .select("id,slug,title,status,sort_order")
        .eq("school_id", school.id)
        .order("sort_order").order("title");
      if (result.error) throw result.error;
      if (requestId !== institutionMenuRequest) return;

      let pages = result.data || [];
      if (!canManage()) pages = pages.filter(page => page.status === "PUBLISHED");

      links.innerHTML = pages.map(page =>
        '<button type="button" class="institution-website-link" data-page-slug="' + esc(page.slug) + '">' +
        '<span aria-hidden="true">›</span><span>' + esc(page.title) + '</span>' +
        (canManage() && page.status !== "PUBLISHED" ? '<small>Draft</small>' : '') + '</button>'
      ).join("") || '<span class="muted">No pages available yet.</span>';

      links.querySelectorAll("[data-page-slug]").forEach(button => {
        button.addEventListener("click", () => showInstitutionWebsitePage(school, button.dataset.pageSlug));
      });

      const manage = $("institutionWebsiteManage");
      if (manage) manage.style.display = canManage() ? "" : "none";
      // Keep the sidebar identity explicit without exposing other tenants.
      const heading = nav.querySelector(".institution-website-heading strong");
      if (heading) heading.textContent = school.name + " Website";
    } catch (error) {
      if (requestId === institutionMenuRequest) {
        console.warn("Institution website navigation:", error);
        links.innerHTML = '<span class="muted">Website pages are temporarily unavailable.</span>';
      }
    }
  }

  function installInstitutionWebsiteNav() {
    const tree = $("tree");
    if (!tree || !context()?.profile) return;
    installInstitutionWebsiteStyles();
    if (!$("institutionWebsiteNav")) {
      const nav = document.createElement("section");
      nav.id = "institutionWebsiteNav";
      nav.className = "institution-website-nav";
      nav.innerHTML = '<div class="institution-website-heading"><span>🌐</span><strong>Institution Website</strong></div>' +
        '<div id="institutionWebsitePageLinks" class="institution-website-links"><span class="muted">Loading pages…</span></div>' +
        (canManage() ? '<button type="button" class="tree-item institution-website-manage" id="institutionWebsiteManage">⚙ Manage website</button>' : '');
      tree.appendChild(nav);
      $("institutionWebsiteManage")?.addEventListener("click", openManager);
      refreshInstitutionWebsiteNav(true);
    }
  }

  function observeInstitutionWebsiteNav() {
    const tree = $("tree");
    if (!tree || typeof MutationObserver === "undefined" || institutionMenuObserver) return;
    institutionMenuObserver = new MutationObserver(() => {
      if (!$("institutionWebsiteNav") && context()?.profile) installInstitutionWebsiteNav();
    });
    institutionMenuObserver.observe(tree, { childList:true });
  }

  window.refreshInstitutionWebsiteNav = () => refreshInstitutionWebsiteNav(true);


  document.addEventListener("DOMContentLoaded", () => { installButton(); installInstitutionWebsiteNav(); observeInstitutionWebsiteNav(); }, { once:true });
})();
