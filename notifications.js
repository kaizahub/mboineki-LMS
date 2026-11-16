/* Mboineki LMS — persistent in-app notifications.
   Delivery is independent of email and scoped to the signed-in recipient. */
(() => {
  "use strict";
  const app = () => window.MboinekiLMS;
  const state = () => app()?.state?.() || {};
  const sb = () => app()?.sb?.();
  const $ = id => document.getElementById(id);
  const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({
    "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
  }[c]));
  const profile = () => state().profile || {};
  const isMaster = () => String(profile().platform_role || "").toUpperCase() === "MASTER_SUPER_ADMIN";
  const isStaff = () => isMaster()
    || ["ADMIN","TUTOR"].includes(String(profile().role || "").toUpperCase())
    || String(profile().platform_role || "").toUpperCase() === "SCHOOL_ADMIN";
  const schoolId = () => isMaster()
    ? (state().activeSchoolId || profile().school_id || "")
    : (profile().school_id || "");
  let rows = [];
  let recipients = [];

  function button() {
    if ($("lmsNotificationsButton")) return;
    const bar = $("learningExperienceButton")?.parentElement;
    if (!bar) return;
    const b = document.createElement("button");
    b.id = "lmsNotificationsButton";
    b.type = "button";
    b.className = "btn";
    b.innerHTML = '🔔 Notifications <span id="lmsNotificationCount" class="status" style="margin-left:4px">0</span>';
    b.addEventListener("click", open);
    bar.insertBefore(b, $("learningExperienceButton"));
  }

  async function load() {
    if (!sb() || !profile().id) throw new Error("Sign in to view your notifications.");
    const {data,error} = await sb().from("lms_notifications")
      .select("id,title,body,category,read_at,created_at,sender_id")
      .order("created_at",{ascending:false}).limit(60);
    if (error) throw error;
    rows = data || [];
    const unread = rows.filter(x => !x.read_at).length;
    const count = $("lmsNotificationCount");
    if (count) count.textContent = unread > 99 ? "99+" : String(unread);
    return rows;
  }

  function render() {
    const list = rows.length ? rows.map(n => `
      <article class="card" style="margin:8px 0;padding:13px;border-left:3px solid ${n.read_at ? "var(--line)" : "var(--primary)"}">
        <div class="row wrap" style="justify-content:space-between">
          <strong>${esc(n.title)}</strong>
          <span class="status">${esc(n.category)}</span>
        </div>
        <p style="white-space:pre-wrap;margin:8px 0">${esc(n.body)}</p>
        <div class="row wrap" style="justify-content:space-between">
          <small class="muted">${new Date(n.created_at).toLocaleString()}</small>
          ${n.read_at ? '<small class="muted">Read</small>' : '<button class="btn" data-read="' + esc(n.id) + '">Mark as read</button>'}
        </div>
      </article>`).join("") : '<div class="empty">You have no notifications yet.</div>';
    const box = $("lmsNotificationsList");
    if (box) box.innerHTML = list;
    box?.querySelectorAll("[data-read]").forEach(b => b.addEventListener("click", async () => {
      b.disabled = true;
      const {error} = await sb().rpc("mark_lms_notification_read",{p_notification_id:b.dataset.read});
      if (error) { b.disabled = false; alert(error.message); return; }
      await load(); render();
    }));
    const unread = rows.filter(x => !x.read_at).length;
    if ($("lmsNotificationCount")) $("lmsNotificationCount").textContent = unread > 99 ? "99+" : String(unread);
  }

  async function loadRecipients() {
    const sid = schoolId();
    if (!sid) throw new Error("Select an active school before sending a notification.");
    const {data,error} = await sb().rpc("list_lms_notification_recipients",{p_school_id:sid});
    if (error) throw error;
    recipients = data || [];
  }

  function composer() {
    if (!isStaff()) return "";
    return `
      <section class="card">
        <h3>Send an in-app notification</h3>
        <p class="muted small">Send a persistent message to a user in your authorised school. The recipient will see it in their Notifications inbox.</p>
        <form id="lmsNotificationForm">
          <label>Recipient</label>
          <select id="lmsNotificationRecipient" required>
            <option value="">Loading recipients…</option>
            ${recipients.map(r => '<option value="' + esc(r.id) + '">' + esc(r.full_name) + ' · ' + esc(r.account_role) + '</option>').join("")}
          </select>
          <label>Category</label>
          <select id="lmsNotificationCategory">
            <option value="GENERAL">General</option><option value="ACADEMIC">Academic</option><option value="ACCOUNT">Account</option><option value="URGENT">Urgent</option>
          </select>
          <label>Title</label><input id="lmsNotificationTitle" maxlength="180" required>
          <label>Message</label><textarea id="lmsNotificationBody" maxlength="4000" rows="4" required></textarea>
          <button class="btn primary" type="submit">Send notification</button>
        </form>
      </section>`;
  }

  async function open() {
    try {
      button();
      await load();
      if (isStaff()) await loadRecipients();
      const modal = $("modal"), box = $("modalBox");
      if (!modal || !box) throw new Error("The LMS notification window is unavailable.");
      box.innerHTML = `
        <div class="row wrap" style="justify-content:space-between">
          <h2>🔔 Notifications</h2><button type="button" class="btn" id="lmsNotificationClose">Close</button>
        </div>
        ${composer()}
        <section><div class="row wrap" style="justify-content:space-between"><h3>Your inbox</h3><button type="button" class="btn" id="lmsNotificationRefresh">Refresh</button></div><div id="lmsNotificationsList"></div></section>`;
      modal.classList.add("open");
      $("lmsNotificationClose")?.addEventListener("click",()=>window.closeModal?.());
      $("lmsNotificationRefresh")?.addEventListener("click",async()=>{try{await load();render();}catch(e){alert(e.message);}});
      $("lmsNotificationForm")?.addEventListener("submit",send);
      render();
    } catch (error) {
      console.error("LMS notifications:",error);
      if (window.toast) window.toast("Notifications could not be loaded: " + (error.message || "Unknown error"),"err");
      else alert(error.message || "Notifications could not be loaded.");
    }
  }

  async function send(event) {
    event.preventDefault();
    const submit = event.currentTarget.querySelector('button[type="submit"]');
    submit.disabled = true;
    try {
      const {error} = await sb().rpc("send_lms_notification",{
        p_recipient_id:$("lmsNotificationRecipient").value,
        p_title:$("lmsNotificationTitle").value.trim(),
        p_body:$("lmsNotificationBody").value.trim(),
        p_category:$("lmsNotificationCategory").value
      });
      if (error) throw error;
      event.currentTarget.reset();
      if (window.toast) window.toast("In-app notification sent successfully.");
      await load();
      render();
    } catch(error) {
      console.error("Send LMS notification:",error);
      if (window.toast) window.toast("Notification was not sent: " + (error.message || "Unknown error"),"err");
      else alert(error.message || "Notification was not sent.");
    } finally {
      submit.disabled = false;
    }
  }

  document.addEventListener("DOMContentLoaded",button);
  const originalBoot = window.bootUI;
  if (typeof originalBoot === "function") {
    window.bootUI = function(...args) {
      const result = originalBoot.apply(this,args);
      button();
      return result;
    };
  }
  window.lmsOpenNotifications = open;
  window.lmsRefreshNotifications = async () => { await load(); render(); };
})();
