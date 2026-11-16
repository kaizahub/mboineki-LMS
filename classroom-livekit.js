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
    remoteAudio: new Set(), remoteVideo: new Map(), sessionId: null,
    permissions: { microphone: false, screen: false }
  };
  const notify = (message, error = false) => {
    if (typeof toast === "function") toast(message, error ? "err" : "ok");
    else console[error ? "error" : "log"](message);
  };
  function currentRoomCode() {
    const value = String(state.liveRoomId || "global-classroom").trim().toLowerCase();
    return /^[a-z0-9-]{3,48}$/.test(value) ? value : "global-classroom";
  }
  function selectedSchoolId() {
    return String(state.profile?.school_id || state.activeSchoolId || "").trim();
  }
  function ensureStyles() {
    if (byId("classroomLiveKitStyles")) return;
    const style = document.createElement("style");
    style.id = "classroomLiveKitStyles";
    style.textContent = ".classroom-livekit-controls{margin:12px 0;padding:12px;border:1px solid var(--line,#49345f);border-radius:12px;background:var(--surface3,#1b1028)}.classroom-livekit-actions{display:flex;gap:8px;flex-wrap:wrap;align-items:center}.classroom-livekit-controls select{max-width:230px;min-width:150px}.classroom-livekit-remote-audio{position:fixed;width:1px;height:1px;opacity:0;pointer-events:none}.classroom-livekit-tile{position:relative;min-width:0;background:#000;border-radius:10px;overflow:hidden;min-height:160px}.classroom-livekit-tile video{display:block;width:100%;height:auto;min-height:160px;max-height:70vh;object-fit:contain;background:#000}.classroom-livekit-label{position:absolute;left:8px;bottom:8px;background:#000b;color:#fff;padding:4px 7px;border-radius:6px;font-size:11px}@media(max-width:600px){.classroom-livekit-actions{display:grid;grid-template-columns:1fr}.classroom-livekit-actions button,.classroom-livekit-actions select{width:100%;max-width:none}}";
    document.head.appendChild(style);
  }
  function ensureControls() {
    ensureStyles();
    const localTile = byId("localVideo")?.closest(".peer-video");
    if (!localTile) return;
    if (!byId("classroomLiveKitControls")) {
      const panel = document.createElement("section");
      panel.id = "classroomLiveKitControls";
      panel.className = "classroom-livekit-controls";
      panel.innerHTML = '<div class="classroom-livekit-actions"><button type="button" class="btn" id="livekitMicToggle" aria-pressed="false">Unmute microphone</button><button type="button" class="btn" id="livekitAudioToggle">Enable classroom audio</button><label class="small">Speaker output <select id="livekitAudioOutput" aria-label="Choose speaker output"><option value="default">System default</option></select></label></div><p id="livekitMediaStatus" class="muted small" role="status">Connecting to classroom media…</p>';
      localTile.appendChild(panel);
      byId("livekitMicToggle").addEventListener("click", toggleMicrophone);
      byId("livekitAudioToggle").addEventListener("click", enableRemoteAudio);
      byId("livekitAudioOutput").addEventListener("change", chooseAudioOutput);
    }
    byId("classroomLiveKitControls")?.classList.remove("hidden");
    updateControls();
    populateAudioOutputs();
  }
  function updateControls(message) {
    const button = byId("livekitMicToggle");
    const status = byId("livekitMediaStatus");
    const enabled = !!live.room?.localParticipant?.isMicrophoneEnabled;
    if (button) {
      button.textContent = enabled ? "Mute microphone" : "Unmute microphone";
      button.setAttribute("aria-pressed", String(enabled));
      button.classList.toggle("primary", enabled);
      button.disabled = !live.room || !live.permissions.microphone;
    }
    if (status) status.textContent = message || (live.room
      ? (enabled ? "Connected. Your microphone is live." : "Connected. Your microphone is muted; you can listen and unmute when ready.")
      : "Not connected to classroom media.");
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
    if (button) button.textContent = blocked ? "Tap to enable classroom audio" : "Classroom audio enabled";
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
      element.play().catch(() => { const button = byId("livekitAudioToggle"); if (button) button.textContent = "Tap to enable classroom audio"; });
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
    elements.forEach(element => { live.remoteAudio.delete(element); element.remove(); });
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
    if (!response.ok) { const error = new Error(payload.error || "LiveKit token request failed (" + response.status + ")."); error.status = response.status; throw error; }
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
      if (error.status === 503 && typeof legacyInit === "function") {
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
  window.addEventListener("devicechange", populateAudioOutputs);
})();
