/*
 * Mboineki LMS — LiveKit SFU classroom transport.
 * Replaces the peer-to-peer mesh for audio and screen sharing while retaining
 * the existing Live Studio, Supabase chat, room codes and whiteboard.
 */
(() => {
  "use strict";
  const legacyStop = window.stopLiveStudioResources;
  const legacyInit = window.initRealtimeMedia;
  const legacyStartScreenShare = window.startScreenShare;
  const legacyStopScreenShare = window.stopScreenShare;
  const legacyToggleMicrophone = window.toggleClassroomMicrophone;
  const legacyEnableAudio = window.enableClassroomAudio;
  const legacyChooseAudioOutput = window.chooseClassroomAudioOutput;
  const byId = id => document.getElementById(id);
  const live = {
    room: null, connecting: false, disconnecting: false, audioEnabled: false, usingLegacy: false,
    remoteAudio: new Set(), remoteAudioByParticipant: new Map(), participantVolumes: new Map(), masterVolume: 1,
    remoteVideo: new Map(), sessionId: null, moderationBusy: false,
    rosterBusy: false, rosterMembers: [], assignedMemberIds: new Set(),
    permissions: { microphone: false, screen: false }
  };
  const notify = (message, error = false) => {
    if (typeof toast === "function") toast(message, error ? "err" : "ok");
    else console[error ? "error" : "log"](message);
  };
  function currentRoomCode() {
    const inputValue = byId("classroomRoomCode")?.value;
    const value = String(inputValue || state.liveRoomId || "global-classroom").trim().toLowerCase();
    return /^[a-z0-9-]{3,48}$/.test(value) ? value : "global-classroom";
  }
  function selectedSchoolId() {
    const platformRole = String(state.profile?.platform_role || "").toUpperCase();
    return String(platformRole === "MASTER_SUPER_ADMIN"
      ? (state.activeSchoolId || state.profile?.school_id || "")
      : (state.profile?.school_id || state.activeSchoolId || "")).trim();
  }
  function ensureStyles() {
    if (byId("classroomLiveKitStyles")) return;
    const style = document.createElement("style");
    style.id = "classroomLiveKitStyles";
    style.textContent = ".classroom-livekit-controls{grid-column:1/-1;width:100%;box-sizing:border-box;margin:14px 0;padding:16px;border:1px solid var(--line,#49345f);border-radius:14px;background:var(--surface3,#1b1028);display:block;position:relative;z-index:2}.classroom-livekit-controls h3{margin:0 0 12px;font-size:16px}.classroom-livekit-controls .audio-control-icon{width:19px;height:19px;display:inline-block;vertical-align:middle;flex:0 0 auto}.classroom-livekit-controls button{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:40px}.classroom-livekit-controls .classroom-livekit-master-volume{display:flex;align-items:center;gap:12px;max-width:520px;margin:14px 0;padding:12px;border:1px solid #49345f88;border-radius:10px}.classroom-livekit-controls .classroom-livekit-master-volume input{flex:1;min-width:100px;padding:0}.classroom-livekit-controls .classroom-livekit-volume-value{min-width:42px;text-align:right;font-variant-numeric:tabular-nums}.classroom-livekit-controls .classroom-livekit-audio-heading{display:flex;align-items:center;gap:9px;margin-bottom:12px}.classroom-livekit-controls .classroom-livekit-participants{margin-top:14px;border-top:1px solid var(--line,#49345f);padding-top:12px}.classroom-livekit-controls .classroom-livekit-participants-heading{display:flex;align-items:center;gap:8px;margin-bottom:8px}.classroom-livekit-controls .classroom-livekit-participant{display:grid;grid-template-columns:minmax(130px,1fr) minmax(160px,240px) auto;gap:10px;align-items:center;padding:10px 0;border-bottom:1px solid #49345f88}.classroom-livekit-controls .classroom-livekit-participant input[type=range]{width:100%;padding:0}.classroom-livekit-controls .classroom-livekit-participant-name{min-width:0;overflow-wrap:anywhere}.classroom-livekit-controls .classroom-livekit-participant-actions{display:flex;gap:5px;flex-wrap:wrap}.classroom-livekit-controls .classroom-livekit-participant-actions button{padding:6px 9px;font-size:12px;min-height:34px}.classroom-livekit-room-roster{margin-top:16px;padding-top:14px;border-top:1px solid #49345f88}.classroom-livekit-room-roster select[multiple]{display:block;width:100%;min-height:150px;margin:8px 0;padding:8px}.classroom-livekit-room-roster .roster-assigned-list{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}.classroom-livekit-room-roster .roster-assigned-item{display:flex;align-items:center;gap:8px;padding:6px 9px;border:1px solid #49345f88;border-radius:9px}.classroom-livekit-room-roster .roster-assigned-item button{min-height:30px;padding:3px 8px}.classroom-livekit-controls .classroom-livekit-remote-audio{position:fixed;width:1px;height:1px;opacity:0;pointer-events:none}.classroom-livekit-controls .classroom-livekit-tile{position:relative;min-width:0;background:#000;border-radius:10px;overflow:hidden;min-height:160px}.classroom-livekit-controls .classroom-livekit-tile video{display:block;width:100%;height:auto;min-height:160px;max-height:70vh;object-fit:contain;background:#000}.classroom-livekit-controls .classroom-livekit-label{position:absolute;left:8px;bottom:8px;background:#000b;color:#fff;padding:4px 7px;border-radius:6px;font-size:11px}@media(max-width:700px){.classroom-livekit-actions{display:flex;flex-wrap:wrap}.classroom-livekit-controls .classroom-livekit-actions button,.classroom-livekit-controls .classroom-livekit-actions select{width:auto;max-width:100%}.classroom-livekit-controls .classroom-livekit-participant{grid-template-columns:1fr}.classroom-livekit-controls .classroom-livekit-master-volume{max-width:100%}}.classroom-livekit-remote-audio{position:fixed;width:1px;height:1px;opacity:0;pointer-events:none}.classroom-livekit-tile{position:relative;min-width:0;background:#000;border-radius:10px;overflow:hidden;min-height:160px}.classroom-livekit-tile video{display:block;width:100%;height:auto;min-height:160px;max-height:70vh;object-fit:contain;background:#000}.classroom-livekit-label{position:absolute;left:8px;bottom:8px;background:#000b;color:#fff;padding:4px 7px;border-radius:6px;font-size:11px}";
    document.head.appendChild(style);
  }
  function ensureControls() {
    ensureStyles();
    // The audio panel belongs to the Live Studio surface, not to the video grid.
    // This keeps controls visible immediately below the room selector, even before
    // local camera tiles or remote participants are available.
    const mount = byId("livekitControlsMount");
    if (!mount) return;
    let panel = byId("classroomLiveKitControls");
    if (!panel) {
      panel = document.createElement("section");
      panel.id = "classroomLiveKitControls";
      panel.className = "classroom-livekit-controls";
      panel.setAttribute("aria-label", "Classroom audio and microphone controls");
      panel.innerHTML = '<div class="classroom-livekit-audio-heading"><svg class="audio-control-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4V5Z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M19 5a10 10 0 0 1 0 14"/></svg><h3>Classroom audio controls</h3></div><div class="classroom-livekit-actions"><button type="button" class="btn primary" id="livekitMicToggle" aria-pressed="false"><svg class="audio-control-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10a7 7 0 0 0 14 0M12 19v3m-4 0h8"/></svg><span>Unmute microphone</span></button><button type="button" class="btn" id="livekitAudioToggle"><svg class="audio-control-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4V5Z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/></svg><span>Enable classroom audio</span></button><label class="small">Speaker device <select id="livekitAudioOutput" aria-label="Choose speaker output"><option value="default">System default</option></select></label></div><p id="livekitMediaStatus" class="muted small" role="status">Connecting to classroom media…</p><label class="classroom-livekit-master-volume"><svg class="audio-control-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4V5Z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M19 5a10 10 0 0 1 0 14"/></svg><strong>My classroom volume</strong><input id="livekitMasterVolume" type="range" min="0" max="100" value="100" aria-label="My classroom playback volume"><span class="classroom-livekit-volume-value" id="livekitMasterVolumeValue">100%</span></label><section class="classroom-livekit-participants"><div class="classroom-livekit-participants-heading"><svg class="audio-control-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="10" cy="7" r="4"/><path d="M20 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></svg><strong>Participants and microphone controls</strong></div><div class="classroom-livekit-actions"><button type="button" class="btn warn hidden" id="livekitMuteAll"><svg class="audio-control-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10a7 7 0 0 0 14 0M4 4l16 16"/></svg><span>Mute all learners</span></button><button type="button" class="btn success hidden" id="livekitUnmuteAll"><svg class="audio-control-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10a7 7 0 0 0 14 0M12 19v3m-4 0h8"/></svg><span>Allow all learners to speak</span></button></div><div id="livekitParticipantList" aria-live="polite"><p class="muted small">Participant volume sliders and microphone buttons appear when learners join.</p></div></section><section class="classroom-livekit-room-roster" id="livekitRoomRoster"><h3>Assign learners to this room</h3><p class="muted small">Choose active learners from your school and assign them to the current room. Assigned learners will be the only students allowed into this room.</p><div class="classroom-livekit-actions"><input id="livekitRosterSearch" type="search" placeholder="Search learners by name" aria-label="Search learners"><button type="button" class="btn" id="livekitRosterRefresh">Refresh learners</button></div><label class="small" for="livekitRosterMembers">Available learners (select one or more)</label><select id="livekitRosterMembers" multiple size="7" aria-label="Select learners to assign"></select><div class="classroom-livekit-actions"><button type="button" class="btn primary" id="livekitRosterAssign">Assign selected learners</button><span id="livekitRosterStatus" class="muted small" role="status">Loading room roster…</span></div><strong class="small">Assigned to this room</strong><div id="livekitRosterAssigned" class="roster-assigned-list" aria-live="polite"></div></section>';
      mount.appendChild(panel);
      byId("livekitMicToggle").addEventListener("click", toggleMicrophone);
      byId("livekitAudioToggle").addEventListener("click", enableRemoteAudio);
      byId("livekitAudioOutput").addEventListener("change", chooseAudioOutput);
      byId("livekitMasterVolume").addEventListener("input", event => {
        live.masterVolume = Number(event.target.value) / 100;
        const value = byId("livekitMasterVolumeValue");
        if (value) value.textContent = event.target.value + "%";
        applyAllAudioVolumes();
      });
      byId("livekitMuteAll").addEventListener("click", () => moderateParticipants("mute_all"));
      byId("livekitUnmuteAll").addEventListener("click", () => moderateParticipants("unmute_all"));
      byId("livekitRosterRefresh").addEventListener("click", loadRoomRoster);
      byId("livekitRosterSearch").addEventListener("input", renderRoomRoster);
      byId("livekitRosterMembers").addEventListener("change", () => {
        const button = byId("livekitRosterAssign");
        if (button) button.disabled = live.rosterBusy || ![...byId("livekitRosterMembers").selectedOptions].some(option => option.value);
      });
      byId("livekitRosterAssign").addEventListener("click", assignSelectedLearners);
      byId("classroomRoomCode")?.addEventListener("change", loadRoomRoster);
    } else if (panel.parentElement !== mount) {
      mount.appendChild(panel);
    }
    panel.classList.remove("hidden");
    updateControls();
    renderParticipantPanel();
    populateAudioOutputs();
    renderRoomRoster();
    if (canModerateClass()) loadRoomRoster();
    else byId("livekitRoomRoster")?.classList.add("hidden");
  }

  function roomRosterEndpoint() {
    const config = window.APP_CONFIG || {};
    return String(config.SUPABASE_URL || "").replace(/\/$/, "") + "/functions/v1/classroom-room-members";
  }
  async function callRoomRoster(action, extra = {}) {
    const sessionResult = await sb.auth.getSession();
    const accessToken = sessionResult.data?.session?.access_token;
    if (sessionResult.error || !accessToken) throw new Error("Your sign-in session expired. Sign in again.");
    const response = await fetch(roomRosterEndpoint(), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": "Bearer " + accessToken,
        "apikey": (window.APP_CONFIG || {}).SUPABASE_ANON_KEY || ""
      },
      body: JSON.stringify({
        action, room_id: currentRoomCode(), school_id: selectedSchoolId(), ...extra
      })
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || "Classroom roster request failed (" + response.status + ").");
    return payload;
  }
  function renderRoomRoster() {
    const panel = byId("livekitRoomRoster");
    if (!panel) return;
    const allowed = canModerateClass();
    panel.classList.toggle("hidden", !allowed);
    if (!allowed) return;
    const search = String(byId("livekitRosterSearch")?.value || "").trim().toLowerCase();
    const select = byId("livekitRosterMembers");
    if (select) {
      const available = live.rosterMembers.filter(member =>
        !live.assignedMemberIds.has(member.id) &&
        String(member.name || "Unnamed learner").toLowerCase().includes(search)
      );
      select.replaceChildren();
      available.forEach(member => select.add(new Option(member.name || "Unnamed learner", member.id)));
      if (!available.length) select.add(new Option(search ? "No matching unassigned learners" : "No unassigned learners available", ""));
    }
    const assigned = byId("livekitRosterAssigned");
    if (assigned) {
      assigned.replaceChildren();
      const membersById = new Map(live.rosterMembers.map(member => [member.id, member]));
      [...live.assignedMemberIds].forEach(memberId => {
        const member = membersById.get(memberId);
        const item = document.createElement("div");
        item.className = "roster-assigned-item";
        const name = document.createElement("span");
        name.textContent = member?.name || "Assigned learner";
        const remove = document.createElement("button");
        remove.type = "button"; remove.className = "btn danger";
        remove.textContent = "Remove";
        remove.disabled = live.rosterBusy;
        remove.addEventListener("click", () => removeRoomLearner(memberId));
        item.append(name, remove);
        assigned.appendChild(item);
      });
      if (!live.assignedMemberIds.size) {
        const empty = document.createElement("span");
        empty.className = "muted small";
        empty.textContent = "No learners assigned yet. This room remains open to learners until you assign someone.";
        assigned.appendChild(empty);
      }
    }
    const assign = byId("livekitRosterAssign");
    if (assign) assign.disabled = live.rosterBusy || !select || ![...select.selectedOptions].some(option => option.value);
  }
  async function loadRoomRoster(force = false) {
    if (!canModerateClass() || (live.rosterBusy && !force)) return;
    const status = byId("livekitRosterStatus");
    if (status) status.textContent = "Loading learners for " + currentRoomCode() + "…";
    try {
      const payload = await callRoomRoster("list");
      live.rosterMembers = Array.isArray(payload.members) ? payload.members : [];
      live.assignedMemberIds = new Set(Array.isArray(payload.assigned_member_ids) ? payload.assigned_member_ids : []);
      renderRoomRoster();
      if (status) status.textContent = live.rosterMembers.length + " active learners available · " + live.assignedMemberIds.size + " assigned";
    } catch (error) {
      console.error("Classroom roster loading failed:", error);
      if (status) status.textContent = error.message || "Could not load classroom roster.";
      notify(error.message || "Could not load classroom roster.", true);
    }
  }
  async function assignSelectedLearners() {
    const select = byId("livekitRosterMembers");
    const memberIds = select ? [...select.selectedOptions].map(option => option.value).filter(Boolean) : [];
    if (!memberIds.length) return notify("Select at least one learner to assign.", true);
    if (live.rosterBusy) return;
    live.rosterBusy = true;
    renderRoomRoster();
    try {
      const result = await callRoomRoster("assign", { member_ids: memberIds });
      notify(result.message || "Learners assigned to this room.");
      await loadRoomRoster(true);
    } catch (error) {
      console.error("Assign classroom learners failed:", error);
      notify(error.message || "Could not assign learners.", true);
    } finally {
      live.rosterBusy = false;
      renderRoomRoster();
    }
  }
  async function removeRoomLearner(memberId) {
    if (live.rosterBusy) return;
    live.rosterBusy = true;
    renderRoomRoster();
    try {
      const result = await callRoomRoster("remove", { member_id: memberId });
      notify(result.message || "Learner removed from this room.");
      await loadRoomRoster(true);
    } catch (error) {
      console.error("Remove classroom learner failed:", error);
      notify(error.message || "Could not remove learner.", true);
    } finally {
      live.rosterBusy = false;
      renderRoomRoster();
    }
  }

  function updateControls(message) {
    const button = byId("livekitMicToggle");
    const status = byId("livekitMediaStatus");
    const enabled = !!live.room?.localParticipant?.isMicrophoneEnabled;
    if (button) {
      button.querySelector("span").textContent = enabled ? "Mute microphone" : "Unmute microphone";
      const micIcon = button.querySelector("svg");
      if (micIcon) micIcon.innerHTML = enabled ? '<rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10a7 7 0 0 0 14 0M12 19v3m-4 0h8"/>' : '<rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10a7 7 0 0 0 14 0M4 4l16 16"/>';
      button.setAttribute("aria-pressed", String(enabled));
      button.classList.toggle("primary", enabled);
      button.disabled = !live.room || !live.permissions.microphone;
    }
    if (status) status.textContent = message || (live.room
      ? (enabled ? "Connected. Your microphone is live." : "Connected. Your microphone is muted; you can listen and unmute when ready.")
      : "Not connected to classroom media.");
    renderParticipantPanel();
  }
  function canModerateClass() {
    const role = String(state.profile?.role || "").toUpperCase();
    const platformRole = String(state.profile?.platform_role || "").toUpperCase();
    return role === "TUTOR" || (role === "ADMIN" && platformRole === "SCHOOL_ADMIN") || platformRole === "MASTER_SUPER_ADMIN";
  }
  function participantRole(participant) {
    try { return String(JSON.parse(participant.metadata || "{}").role || "PARTICIPANT").toUpperCase(); }
    catch { return "PARTICIPANT"; }
  }
  function applyAudioVolume(identity) {
    const volume = live.masterVolume * (live.participantVolumes.get(identity) ?? 1);
    (live.remoteAudioByParticipant.get(identity) || []).forEach(element => { element.volume = Math.max(0, Math.min(1, volume)); });
  }
  function applyAllAudioVolumes() {
    for (const identity of live.remoteAudioByParticipant.keys()) applyAudioVolume(identity);
  }
  function renderParticipantPanel() {
    const list = byId("livekitParticipantList");
    if (!list) return;
    const participants = live.room ? [...live.room.remoteParticipants.values()] : [];
    const moderator = canModerateClass();
    const muteAll = byId("livekitMuteAll");
    const unmuteAll = byId("livekitUnmuteAll");
    if (muteAll) muteAll.classList.toggle("hidden", !moderator || !participants.some(p => participantRole(p) === "STUDENT"));
    if (unmuteAll) unmuteAll.classList.toggle("hidden", !moderator || !participants.some(p => participantRole(p) === "STUDENT"));
    list.replaceChildren();
    if (!participants.length) {
      const empty = document.createElement("p");
      empty.className = "muted small";
      empty.textContent = live.room ? "You are the first participant in this classroom." : "Participant controls appear when you join a LiveKit classroom.";
      list.appendChild(empty);
      return;
    }
    participants.sort((a, b) => participantLabel(a).localeCompare(participantLabel(b)));
    participants.forEach(participant => {
      const identity = String(participant.identity || "");
      const role = participantRole(participant);
      const publication = [...(participant.trackPublications?.values?.() || [])]
        .find(item => item.source === window.LivekitClient?.Track?.Source?.Microphone);
      const isMuted = !publication || publication.isMuted;
      const row = document.createElement("div");
      row.className = "classroom-livekit-participant";
      const name = document.createElement("div");
      name.className = "classroom-livekit-participant-name";
      name.textContent = participantLabel(participant) + " · " + role.replaceAll("_", " ") + " · " + (isMuted ? "Mic muted" : "Mic live");
      const volumeWrap = document.createElement("label");
      volumeWrap.className = "small";
      volumeWrap.innerHTML = '<span><svg class="audio-control-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4V5Z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/></svg> Your playback</span>';
      const volume = document.createElement("input");
      volume.type = "range"; volume.min = "0"; volume.max = "100";
      volume.value = String(Math.round((live.participantVolumes.get(identity) ?? 1) * 100));
      volume.setAttribute("aria-label", "Your playback volume for " + participantLabel(participant));
      volume.addEventListener("input", () => {
        live.participantVolumes.set(identity, Number(volume.value) / 100);
        applyAudioVolume(identity);
      });
      volumeWrap.appendChild(volume);
      const actions = document.createElement("div");
      actions.className = "classroom-livekit-participant-actions";
      if (moderator && role === "STUDENT") {
        const button = document.createElement("button");
        button.type = "button"; button.className = "btn " + (isMuted ? "success" : "warn");
        button.innerHTML = isMuted ? '<svg class="audio-control-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 2v12m-7-4a7 7 0 0 0 14 0m-7 9v3m-4 0h8"/></svg><span>Allow microphone</span>' : '<svg class="audio-control-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 2v12m-7-4a7 7 0 0 0 14 0m-7 9v3m-4 0h8M4 4l16 16"/></svg><span>Mute learner</span>';
        button.disabled = live.moderationBusy;
        button.addEventListener("click", () => moderateParticipants(isMuted ? "unmute" : "mute", identity));
        actions.appendChild(button);
      }
      row.append(name, volumeWrap, actions);
      list.appendChild(row);
    });
  }
  async function moderateParticipants(action, identity) {
    if (!canModerateClass()) return notify("Only tutors, authorised school administrators and the Master Super Admin can moderate learner microphones.", true);
    if (live.moderationBusy) return;
    if (!live.room) return notify("Join the LiveKit classroom before moderating microphones.", true);
    const sessionResult = await sb.auth.getSession();
    const accessToken = sessionResult.data?.session?.access_token;
    if (sessionResult.error || !accessToken) return notify("Your sign-in session expired. Sign in again.", true);
    live.moderationBusy = true;
    renderParticipantPanel();
    try {
      const config = window.APP_CONFIG || {};
      const endpoint = String(config.SUPABASE_URL || "").replace(/\/$/, "") + "/functions/v1/livekit-moderation";
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": "Bearer " + accessToken, "apikey": config.SUPABASE_ANON_KEY || "" },
        body: JSON.stringify({ action, identity, room_id: currentRoomCode(), school_id: selectedSchoolId() })
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || "Microphone moderation failed (" + response.status + ").");
      notify(payload.message || "Classroom microphone settings updated.");
    } catch (error) {
      console.error("LiveKit microphone moderation failed:", error);
      notify(error.message || "Could not update the learner microphone.", true);
    } finally {
      live.moderationBusy = false;
      renderParticipantPanel();
    }
  }
  async function populateAudioOutputs() {
    const select = byId("livekitAudioOutput");
    if (!select || !navigator.mediaDevices?.enumerateDevices) return;
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const outputs = devices.filter(device => device.kind === "audiooutput");
      const selected = select.value || "default";
      select.replaceChildren(new Option("System default", "default"));
      outputs.forEach((device, index) => {
        if (device.deviceId && device.deviceId !== "default") select.add(new Option(device.label || "Speaker " + (index + 1), device.deviceId));
      });
      select.value = [...select.options].some(option => option.value === selected) ? selected : "default";
      select.disabled = outputs.length < 2 || !("setSinkId" in HTMLMediaElement.prototype);
    } catch (error) { console.warn("LiveKit audio output enumeration failed:", error); }
  }
  async function chooseAudioOutput() {
    if (live.usingLegacy && typeof legacyChooseAudioOutput === "function") return legacyChooseAudioOutput();
    const deviceId = byId("livekitAudioOutput")?.value || "default";
    for (const audio of live.remoteAudio) {
      if (typeof audio.setSinkId === "function") {
        try { await audio.setSinkId(deviceId); } catch (error) { console.warn("Speaker switch failed:", error); }
      }
    }
    if (live.room && deviceId !== "default") {
      try { await live.room.switchActiveDevice("audiooutput", deviceId); } catch (error) { console.warn("LiveKit speaker selection unavailable:", error); }
    }
  }
  async function enableRemoteAudio() {
    if (live.usingLegacy && typeof legacyEnableAudio === "function") return legacyEnableAudio();
    live.audioEnabled = true;
    let blocked = 0;
    for (const audio of live.remoteAudio) {
      audio.muted = false;
      try { await audio.play(); } catch { blocked++; }
    }
    const button = byId("livekitAudioToggle");
    if (button) button.querySelector("span").textContent = blocked ? "Tap to enable classroom audio" : "Classroom audio enabled";
    notify(blocked ? "Your browser blocked audio playback. Tap again and check device volume." : "Classroom audio is enabled.", !!blocked);
  }
  async function toggleMicrophone() {
    if (live.usingLegacy && typeof legacyToggleMicrophone === "function") return legacyToggleMicrophone();
    if (!live.room) return notify("Connect to the classroom before enabling your microphone.", true);
    if (!live.permissions.microphone) return notify("Your school administrator has not authorised microphone access.", true);
    try {
      const enabled = !live.room.localParticipant.isMicrophoneEnabled;
      await live.room.localParticipant.setMicrophoneEnabled(enabled, { echoCancellation: true, noiseSuppression: true, autoGainControl: true });
      updateControls();
      notify(enabled ? "Microphone unmuted. You are live." : "Microphone muted.");
    } catch (error) {
      console.error("LiveKit microphone toggle failed:", error);
      notify(error.name === "NotAllowedError" ? "Microphone permission was denied. Allow it in browser settings." : "Could not change microphone state: " + (error.message || error), true);
    }
  }
  function participantLabel(participant) {
    return String(participant?.name || participant?.identity || "Classroom participant").slice(0, 80);
  }
  function attachRemoteTrack(track, publication, participant) {
    if (track.kind === "audio") {
      const element = track.attach();
      element.className = "classroom-livekit-remote-audio";
      element.autoplay = true;
      element.muted = !live.audioEnabled;
      document.body.appendChild(element);
      live.remoteAudio.add(element);
      const identity = String(participant?.identity || "");
      if (!live.remoteAudioByParticipant.has(identity)) live.remoteAudioByParticipant.set(identity, new Set());
      live.remoteAudioByParticipant.get(identity).add(element);
      applyAudioVolume(identity);
      element.play().catch(() => { const button = byId("livekitAudioToggle"); if (button) button.querySelector("span").textContent = "Tap to enable classroom audio"; });
      return;
    }
    if (track.kind === "video") {
      const grid = byId("remoteVideoGrid");
      if (!grid) return;
      const key = String(participant.identity);
      let tile = live.remoteVideo.get(key);
      if (!tile) {
        tile = document.createElement("div");
        tile.className = "classroom-livekit-tile";
        tile.dataset.participant = key;
        const label = document.createElement("div");
        label.className = "classroom-livekit-label";
        tile.appendChild(label);
        grid.appendChild(tile);
        live.remoteVideo.set(key, tile);
      }
      tile.querySelector(".classroom-livekit-label").textContent = participantLabel(participant) + " — shared screen";
      const element = track.attach();
      element.playsInline = true;
      element.controls = true;
      tile.insertBefore(element, tile.firstChild);
      byId("remoteScreenHeading")?.classList.remove("hidden");
    }
  }
  function detachRemoteTrack(track, publication, participant) {
    const tile = track.kind === "video" ? live.remoteVideo.get(String(participant?.identity || "")) : null;
    const elements = track.detach();
    elements.forEach(element => {
      live.remoteAudio.delete(element);
      const identity = String(participant?.identity || "");
      live.remoteAudioByParticipant.get(identity)?.delete(element);
      if (!live.remoteAudioByParticipant.get(identity)?.size) live.remoteAudioByParticipant.delete(identity);
      element.remove();
    });
    renderParticipantPanel();
    if (track.kind === "video") {
      tile?.remove();
      if (participant?.identity) live.remoteVideo.delete(String(participant.identity));
      if (!byId("remoteVideoGrid")?.children.length) byId("remoteScreenHeading")?.classList.add("hidden");
    }
  }
  async function requestToken() {
    const result = await sb.auth.getSession();
    if (result.error || !result.data?.session?.access_token) throw new Error("Your LMS sign-in session could not be verified. Sign in again.");
    const config = window.APP_CONFIG || {};
    const endpoint = String(config.SUPABASE_URL || "").replace(/\/$/, "") + "/functions/v1/livekit-token";
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Authorization": "Bearer " + result.data.session.access_token, "apikey": config.SUPABASE_ANON_KEY || "" },
      body: JSON.stringify({ room_id: currentRoomCode(), school_id: selectedSchoolId(), session_id: live.sessionId })
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      const detail = Array.isArray(payload.missing) && payload.missing.length
        ? " Missing configuration: " + payload.missing.join(", ") + "."
        : "";
      const error = new Error((payload.error || "LiveKit token request failed (" + response.status + ").") + detail);
      error.status = response.status;
      error.code = payload.code || "";
      throw error;
    }
    if (!payload.url || !payload.token) throw new Error("The classroom media service returned an incomplete token.");
    return payload;
  }
  async function initRealtimeMedia() {
    if (live.connecting) return;
    if (live.room) await disconnectLiveKit(false);
    if (!window.isSecureContext) return notify("Classroom media requires the secure HTTPS address.", true);
    if (!window.LivekitClient?.Room || !window.LivekitClient?.RoomEvent) return notify("The LiveKit browser library did not load. Refresh the page or check the CDN connection.", true);
    live.connecting = true;
    live.disconnecting = false;
    live.sessionId = crypto.randomUUID();
    ensureControls();
    updateControls("Requesting secure classroom access…");
    try {
      const credentials = await requestToken();
      live.permissions = credentials.permissions || { microphone: false, screen: false };
      const room = new window.LivekitClient.Room({ adaptiveStream: true, dynacast: true });
      live.room = room;
      room
        .on(window.LivekitClient.RoomEvent.TrackSubscribed, attachRemoteTrack)
        .on(window.LivekitClient.RoomEvent.TrackUnsubscribed, detachRemoteTrack)
        .on(window.LivekitClient.RoomEvent.ParticipantConnected, () => updateControls("Connected. Participants can speak and share screens according to their permissions."))
        .on(window.LivekitClient.RoomEvent.ParticipantDisconnected, participant => { live.remoteAudioByParticipant.delete(String(participant.identity)); live.participantVolumes.delete(String(participant.identity)); renderParticipantPanel(); })
        .on(window.LivekitClient.RoomEvent.TrackMuted, renderParticipantPanel)
        .on(window.LivekitClient.RoomEvent.TrackUnmuted, renderParticipantPanel)
        .on(window.LivekitClient.RoomEvent.TrackPublished, renderParticipantPanel)
        .on(window.LivekitClient.RoomEvent.TrackUnpublished, renderParticipantPanel)
        .on(window.LivekitClient.RoomEvent.LocalTrackPublished, () => updateControls())
        .on(window.LivekitClient.RoomEvent.LocalTrackUnpublished, publication => {
          if (publication.source === window.LivekitClient.Track.Source.ScreenShare) {
            if (byId("localVideo")) byId("localVideo").hidden = false;
            byId("localShareStatus")?.classList.add("hidden");
          }
          updateControls();
        })
        .on(window.LivekitClient.RoomEvent.Disconnected, () => {
          live.room = null;
          if (!live.disconnecting) notify("You have been disconnected from classroom media.", true);
          updateControls("Disconnected from classroom media.");
        });
      await room.connect(credentials.url, credentials.token, { autoSubscribe: true });
      await room.localParticipant.setMicrophoneEnabled(false);
      state.mediaReady = true;
      updateControls("Connected to LiveKit. Your microphone is muted.");
      notify("Classroom audio and screen-sharing connection established.");
    } catch (error) {
      if (error.code === "LIVEKIT_CONFIGURATION_MISSING" && typeof legacyInit === "function") {
        // Keep the existing classroom media working until the owner adds LiveKit secrets and deploys the token function.
        live.usingLegacy = true;
        byId("classroomLiveKitControls")?.classList.add("hidden");
        updateControls("LiveKit is not configured yet. Using the existing classroom media transport temporarily.");
        try { await legacyInit(); notify("LiveKit setup is pending. The existing classroom media transport is active temporarily."); }
        catch (fallbackError) { console.error("Legacy classroom media fallback failed:", fallbackError); notify("Neither LiveKit nor the temporary classroom fallback could connect.", true); }
      } else {
        console.error("LiveKit classroom connection failed:", error);
        live.room = null;
        state.mediaReady = false;
        updateControls("Classroom media connection failed.");
        notify(error.message || "Could not connect to classroom media.", true);
      }
    } finally { live.connecting = false; }
  }
  async function startScreenShare() {
    if (live.usingLegacy && typeof legacyStartScreenShare === "function") return legacyStartScreenShare();
    if (!live.room) return notify("Connect to the classroom before sharing your screen.", true);
    if (!live.permissions.screen) return notify("Screen sharing has been disabled by your school administrator.", true);
    if (!navigator.mediaDevices?.getDisplayMedia) return notify("This browser or operating system does not support screen capture. Use a supported desktop or Android browser.", true);
    try {
      await live.room.localParticipant.setScreenShareEnabled(true, { audio: false, video: { frameRate: 15, resolution: { width: 1920, height: 1080 } } });
      if (byId("localVideo")) byId("localVideo").hidden = true;
      const status = byId("localShareStatus");
      if (status) { status.classList.remove("hidden"); status.textContent = "Your screen is being shared with everyone in this classroom."; }
      notify("Screen sharing started.");
    } catch (error) {
      console.error("LiveKit screen sharing failed:", error);
      notify(error.name === "NotAllowedError" ? "Screen sharing was cancelled or permission was denied." : "Could not start screen sharing: " + (error.message || error), true);
    }
  }
  async function stopScreenShare() {
    if (live.usingLegacy && typeof legacyStopScreenShare === "function") return legacyStopScreenShare();
    if (!live.room) return;
    try { await live.room.localParticipant.setScreenShareEnabled(false); } catch (error) { console.warn("Stop screen share failed:", error); }
    if (byId("localVideo")) byId("localVideo").hidden = false;
    byId("localShareStatus")?.classList.add("hidden");
  }
  async function disconnectLiveKit(cleanLegacy = true) {
    if (live.usingLegacy) {
      live.usingLegacy = false;
      if (cleanLegacy && typeof legacyStop === "function") await legacyStop();
      return;
    }
    if (live.disconnecting) return;
    live.disconnecting = true;
    const room = live.room;
    live.room = null;
    state.mediaReady = false;
    if (room) { try { await room.disconnect(); } catch (error) { console.warn("LiveKit disconnect:", error); } }
    for (const audio of live.remoteAudio) { try { audio.pause(); audio.srcObject = null; audio.remove(); } catch {} }
    live.remoteAudio.clear();
    live.remoteAudioByParticipant.clear();
    live.participantVolumes.clear();
    live.remoteVideo.clear();
    byId("remoteVideoGrid")?.replaceChildren();
    byId("remoteScreenHeading")?.classList.add("hidden");
    if (byId("localVideo")) byId("localVideo").hidden = false;
    byId("localShareStatus")?.classList.add("hidden");
    if (cleanLegacy && typeof legacyStop === "function") { try { await legacyStop(); } catch (error) { console.warn("Legacy classroom cleanup:", error); } }
    live.audioEnabled = false;
    live.permissions = { microphone: false, screen: false };
    live.disconnecting = false;
    updateControls("Disconnected from classroom media.");
  }
  async function stopLiveStudioResources() { await disconnectLiveKit(true); }

  window.initRealtimeMedia = initRealtimeMedia;
  window.startScreenShare = startScreenShare;
  window.stopScreenShare = stopScreenShare;
  window.toggleClassroomMicrophone = toggleMicrophone;
  window.enableClassroomAudio = enableRemoteAudio;
  window.chooseClassroomAudioOutput = chooseAudioOutput;
  window.stopLiveStudioResources = stopLiveStudioResources;

  // Render the global audio panel as soon as Live Studio is available. Do not
  // wait for a room join: users must see the controls before starting class.
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", ensureControls, { once: true });
  } else {
    ensureControls();
  }
  window.addEventListener("devicechange", populateAudioOutputs);
})();
