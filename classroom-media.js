/*
 * Mboineki LMS — Global classroom media layer
 *
 * Full-duplex participant audio and screen delivery over the existing
 * room-scoped Supabase Realtime signaling channel. Every participant can
 * publish their own microphone; each receiver can mute locally and choose
 * an output device where the browser exposes setSinkId().
 *
 * For production networks, configure APP_CONFIG.RTC_ICE_SERVERS with TURN
 * credentials supplied by a trusted backend. STUN-only connectivity cannot
 * guarantee delivery through restrictive NATs/firewalls.
 */
(() => {
  "use strict";

  const legacyStartCameraStream = window.startCameraStream;
  const mediaState = {
    audioMuted: true,
    microphoneStream: null,
    remoteAudio: new Map(),
    peerMeta: new Map(),
    outputDeviceId: "default",
    channelGeneration: 0,
    connecting: false
  };

  const byId = id => document.getElementById(id);
  const notify = (message, error = false) => {
    if (typeof toast === "function") toast(message, error ? "err" : "ok");
    else console[error ? "error" : "log"](message);
  };
  const localAudioTrack = () =>
    mediaState.microphoneStream?.getAudioTracks?.()[0] ||
    state.activeStream?.getAudioTracks?.()[0] ||
    null;

  function rtcConfiguration() {
    const configured = window.APP_CONFIG?.RTC_ICE_SERVERS;
    const iceServers = Array.isArray(configured) && configured.length
      ? configured
      : [
          { urls: "stun:stun.l.google.com:19302" },
          { urls: "stun:stun1.l.google.com:19302" },
          { urls: "stun:stun.cloudflare.com:3478" }
        ];
    return { iceServers, iceCandidatePoolSize: 8, bundlePolicy: "max-bundle" };
  }

  function roomChannelName() {
    return "lms-media-" +
      (state.profile?.school_id || state.activeSchoolId || "platform") +
      "-" + (state.liveRoomId || "global-classroom");
  }

  async function sendSignal(to, type, extra = {}) {
    if (!state.mediaChannel || !state.mediaReady || !to) return;
    try {
      await state.mediaChannel.send({
        type: "broadcast",
        event: "rtc-signal",
        payload: { from: state.mediaSessionId, to, type, ...extra }
      });
    } catch (error) {
      console.error("Classroom media signaling failed:", error);
    }
  }

  function ensureAudioControlStyles() {
    if (document.getElementById("classroomMediaControlStyles")) return;
    const style = document.createElement("style");
    style.id = "classroomMediaControlStyles";
    style.textContent = `
      .classroom-media-controls{margin-top:12px;padding:12px;border:1px solid var(--border-color,#d7dce2);border-radius:12px;background:var(--card-bg,rgba(127,127,127,.06));}
      .classroom-audio-actions{align-items:center;gap:8px}
      .classroom-device-picker{display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:.9rem}
      .classroom-device-picker select{max-width:220px;min-width:145px;padding:8px;border-radius:8px}
      .classroom-remote-audio{position:absolute;width:1px;height:1px;opacity:0;pointer-events:none}
      @media(max-width:600px){.classroom-audio-actions{display:flex;flex-direction:column;align-items:stretch}.classroom-audio-actions .btn,.classroom-device-picker select{width:100%;max-width:none}.classroom-device-picker{align-items:stretch;flex-direction:column}}
    `;
    document.head.appendChild(style);
  }

  function ensureAudioControls() {
    ensureAudioControlStyles();
    const localTile = byId("localVideo")?.closest(".peer-video");
    if (!localTile) return;
    let panel = byId("classroomMediaControls");
    if (!panel) {
      panel = document.createElement("div");
      panel.id = "classroomMediaControls";
      panel.className = "classroom-media-controls";
      panel.innerHTML =
        '<div class="row wrap classroom-audio-actions">' +
          '<button type="button" class="btn" id="classroomMicToggle" aria-pressed="false">Unmute microphone</button>' +
          '<button type="button" class="btn" id="classroomAudioEnable">Enable classroom audio</button>' +
          '<label class="classroom-device-picker">Speaker output ' +
            '<select id="classroomAudioOutput" aria-label="Choose speaker output"><option value="default">System default</option></select>' +
          '</label>' +
        '</div>' +
        '<p id="classroomAudioStatus" class="muted small" role="status">Microphone is muted. You can listen and unmute when ready.</p>';
      localTile.appendChild(panel);
      byId("classroomMicToggle").addEventListener("click", toggleMicrophone);
      byId("classroomAudioEnable").addEventListener("click", enableRemoteAudio);
      byId("classroomAudioOutput").addEventListener("change", chooseAudioOutput);
      populateAudioOutputs();
    }
  }

  function updateAudioControls() {
    const button = byId("classroomMicToggle");
    const status = byId("classroomAudioStatus");
    if (button) {
      button.textContent = mediaState.audioMuted ? "Unmute microphone" : "Mute microphone";
      button.setAttribute("aria-pressed", String(!mediaState.audioMuted));
      button.classList.toggle("primary", !mediaState.audioMuted);
    }
    if (status) {
      status.textContent = mediaState.audioMuted
        ? "Microphone muted — you can still hear everyone."
        : "Microphone live — everyone in this classroom can hear you.";
    }
  }

  async function populateAudioOutputs() {
    const select = byId("classroomAudioOutput");
    if (!select || !navigator.mediaDevices?.enumerateDevices) return;
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const outputs = devices.filter(device => device.kind === "audiooutput");
      const current = select.value || "default";
      select.replaceChildren(new Option("System default", "default"));
      outputs.forEach((device, index) => {
        if (!device.deviceId || device.deviceId === "default") return;
        select.add(new Option(device.label || "Speaker " + (index + 1), device.deviceId));
      });
      select.value = [...select.options].some(option => option.value === current) ? current : "default";
      select.disabled = outputs.length < 2 || !("setSinkId" in HTMLMediaElement.prototype);
    } catch (error) {
      console.warn("Could not enumerate audio outputs:", error);
    }
  }

  async function chooseAudioOutput() {
    const select = byId("classroomAudioOutput");
    if (!select) return;
    mediaState.outputDeviceId = select.value || "default";
    const audioElements = document.querySelectorAll(".classroom-remote-audio");
    for (const audio of audioElements) {
      if (typeof audio.setSinkId === "function") {
        try { await audio.setSinkId(mediaState.outputDeviceId); }
        catch (error) { console.warn("Speaker selection failed:", error); }
      }
    }
  }

  async function enableRemoteAudio() {
    const button = byId("classroomAudioEnable");
    try {
      for (const audio of mediaState.remoteAudio.values()) {
        audio.muted = false;
        await audio.play();
      }
      if (button) {
        button.textContent = "Classroom audio enabled";
        button.disabled = true;
      }
      notify("Classroom audio is enabled.");
    } catch (error) {
      notify("Tap Enable classroom audio again and check your device volume.", true);
    }
  }

  async function toggleMicrophone() {
    const permissionAllowed = isAdmin() || hasPermission("microphone");
    if (!permissionAllowed) {
      notify("Microphone access has not been authorised for your account. Ask your school administrator.", true);
      return;
    }
    try {
      let track = localAudioTrack();
      if (!track) {
        if (!navigator.mediaDevices?.getUserMedia) {
          notify("This browser does not support microphone access.", true);
          return;
        }
        mediaState.microphoneStream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
          video: false
        });
        track = localAudioTrack();
      }
      if (!track) throw new Error("No microphone track was returned by the device.");
      mediaState.audioMuted = !mediaState.audioMuted;
      track.enabled = !mediaState.audioMuted;
      for (const pc of state.mediaPeers.values()) {
        const sender = pc.getSenders().find(item => item.track?.kind === "audio" || item.track === null && item._classroomKind === "audio");
        if (sender && sender.track !== track) {
          await sender.replaceTrack(mediaState.audioMuted ? null : track);
        }
      }
      await updateMediaPresence(!!state.screenStream);
      updateAudioControls();
      notify(mediaState.audioMuted ? "Microphone muted." : "Microphone unmuted. You are live.");
    } catch (error) {
      console.error("Microphone control failed:", error);
      notify(error.name === "NotAllowedError"
        ? "Microphone permission was denied. Allow microphone access in your browser settings."
        : "Could not activate the microphone: " + (error.message || error), true);
    }
  }

  function attachRemoteAudio(sessionId, track) {
    let audio = mediaState.remoteAudio.get(sessionId);
    if (!audio) {
      audio = document.createElement("audio");
      audio.id = "classroom-audio-" + sessionId;
      audio.className = "classroom-remote-audio";
      audio.autoplay = true;
      audio.playsInline = true;
      audio.controls = false;
      audio.muted = false;
      document.body.appendChild(audio);
      mediaState.remoteAudio.set(sessionId, audio);
      if (typeof audio.setSinkId === "function" && mediaState.outputDeviceId !== "default") {
        audio.setSinkId(mediaState.outputDeviceId).catch(error => console.warn("Audio output:", error));
      }
    }
    const stream = audio.srcObject instanceof MediaStream ? audio.srcObject : new MediaStream();
    if (!stream.getTracks().some(item => item.id === track.id)) stream.addTrack(track);
    audio.srcObject = stream;
    audio.play().catch(() => {
      const enable = byId("classroomAudioEnable");
      if (enable) {
        enable.disabled = false;
        enable.textContent = "Tap to enable classroom audio";
      }
    });
    track.onended = () => {
      stream.removeTrack(track);
      if (!stream.getAudioTracks().length) {
        audio.remove();
        mediaState.remoteAudio.delete(sessionId);
      }
    };
  }

  function renderRemoteScreen(sessionId, stream, meta = {}) {
    if (typeof window.renderRemoteScreen === "function" &&
        window.renderRemoteScreen !== renderRemoteScreen) {
      window.renderRemoteScreen(sessionId, stream, meta);
      return;
    }
    const grid = byId("remoteVideoGrid");
    if (!grid) return;
    let tile = byId("remote-screen-" + sessionId);
    if (!tile) {
      tile = document.createElement("div");
      tile.id = "remote-screen-" + sessionId;
      tile.className = "peer-video remote-screen-tile";
      const video = document.createElement("video");
      video.autoplay = true;
      video.playsInline = true;
      video.controls = true;
      tile.appendChild(video);
      const label = document.createElement("div");
      label.className = "peer-label";
      tile.appendChild(label);
      grid.appendChild(tile);
    }
    tile.querySelector(".peer-label").textContent = (meta.name || "Participant") + " — shared screen";
    const video = tile.querySelector("video");
    if (video.srcObject !== stream) {
      video.srcObject = stream;
      video.play().catch(error => console.warn("Remote screen playback:", error));
    }
    byId("remoteScreenHeading")?.classList.remove("hidden");
  }

  function removeRemoteMedia(sessionId) {
    byId("remote-screen-" + sessionId)?.remove();
    const audio = mediaState.remoteAudio.get(sessionId);
    if (audio) {
      audio.pause();
      audio.srcObject = null;
      audio.remove();
      mediaState.remoteAudio.delete(sessionId);
    }
    if (!byId("remoteVideoGrid")?.children.length) {
      byId("remoteScreenHeading")?.classList.add("hidden");
    }
  }

  function createMediaPeer(sessionId, meta = {}) {
    let pc = state.mediaPeers.get(sessionId);
    if (pc && pc.connectionState !== "closed") return pc;
    pc = new RTCPeerConnection(rtcConfiguration());
    state.mediaPeers.set(sessionId, pc);
    mediaState.peerMeta.set(sessionId, meta);

    const audioTransceiver = pc.addTransceiver("audio", { direction: "sendrecv" });
    audioTransceiver.sender._classroomKind = "audio";
    const screenTransceiver = pc.addTransceiver("video", { direction: "sendrecv" });
    screenTransceiver.sender._classroomKind = "video";

    const microphone = localAudioTrack();
    if (microphone && !mediaState.audioMuted) {
      audioTransceiver.sender.replaceTrack(microphone).catch(error => console.warn("Attach microphone:", error));
    }
    const screenTrack = state.screenStream?.getVideoTracks?.()[0];
    if (screenTrack) {
      screenTransceiver.sender.replaceTrack(screenTrack).catch(error => console.warn("Attach screen:", error));
    }

    pc.onicecandidate = event => {
      if (event.candidate) sendSignal(sessionId, "ice", { candidate: event.candidate });
    };
    pc.ontrack = event => {
      const track = event.track;
      if (track.kind === "audio") attachRemoteAudio(sessionId, track);
      if (track.kind === "video") {
        const stream = event.streams?.[0] || new MediaStream([track]);
        renderRemoteScreen(sessionId, stream, mediaState.peerMeta.get(sessionId) || meta);
      }
    };
    pc.onconnectionstatechange = () => {
      if (["failed", "closed"].includes(pc.connectionState)) closeMediaPeer(sessionId);
    };
    pc.oniceconnectionstatechange = () => {
      if (pc.iceConnectionState === "failed") {
        pc.restartIce?.();
        negotiatePeer(sessionId, pc).catch(error => console.warn("ICE restart:", error));
      }
    };
    return pc;
  }

  function closeMediaPeer(sessionId) {
    const pc = state.mediaPeers.get(sessionId);
    if (pc) {
      pc.ontrack = null;
      pc.onicecandidate = null;
      try { pc.close(); } catch (error) { console.warn("Peer close:", error); }
    }
    state.mediaPeers.delete(sessionId);
    state.mediaIceQueue?.delete(sessionId);
    mediaState.peerMeta.delete(sessionId);
    removeRemoteMedia(sessionId);
  }

  async function flushIce(sessionId, pc) {
    const pending = state.mediaIceQueue.get(sessionId) || [];
    state.mediaIceQueue.delete(sessionId);
    for (const candidate of pending) {
      try { await pc.addIceCandidate(candidate); }
      catch (error) { console.warn("Queued ICE candidate rejected:", error); }
    }
  }

  async function negotiatePeer(sessionId, pc) {
    if (!state.mediaReady || pc.signalingState !== "stable") return;
    const offer = await pc.createOffer({ iceRestart: pc.iceConnectionState === "failed" });
    await pc.setLocalDescription(offer);
    await sendSignal(sessionId, "offer", { description: pc.localDescription });
  }

  async function ensureParticipantPeer(meta) {
    if (!meta?.sessionId || meta.sessionId === state.mediaSessionId || !state.mediaReady) return;
    const pc = createMediaPeer(meta.sessionId, meta);
    // A deterministic offerer prevents simultaneous-offer glare for every pair.
    if (String(state.mediaSessionId) < String(meta.sessionId) && pc.signalingState === "stable") {
      try { await negotiatePeer(meta.sessionId, pc); }
      catch (error) { console.error("Could not establish participant connection:", error); }
    }
  }

  async function updateMediaPresence(sharing) {
    if (!state.mediaChannel || !state.mediaReady) return;
    try {
      await state.mediaChannel.track({
        sessionId: state.mediaSessionId,
        userId: currentUserId(),
        name: mediaDisplayName(),
        role: currentRole(),
        sharing: !!sharing,
        audioMuted: !!mediaState.audioMuted,
        location: state.classroomLocation || null
      });
    } catch (error) {
      console.warn("Could not update classroom presence:", error);
    }
  }

  async function startScreenShare() {
    if (!isAdmin() && !hasPermission("screen")) {
      notify("Screen sharing has been disabled by the administrator.", true);
      return;
    }
    if (!window.isSecureContext) {
      notify("Screen sharing requires HTTPS. Open the secure LMS address.", true);
      return;
    }
    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getDisplayMedia !== "function") {
      notify("This browser or operating system does not expose screen capture. Try an updated desktop browser or a supported Android browser; iOS browsers may restrict screen capture.", true);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: { ideal: 15, max: 30 } },
        audio: false
      });
      const track = stream.getVideoTracks()[0];
      if (!track) throw new Error("The browser did not provide a screen video track.");
      if (state.screenStream) state.screenStream.getTracks().forEach(item => item.stop());
      state.screenStream = stream;
      for (const [sessionId, pc] of state.mediaPeers) {
        const sender = pc.getSenders().find(item => item._classroomKind === "video");
        if (sender) await sender.replaceTrack(track);
        else await ensureParticipantPeer(state.mediaPresence.get(sessionId));
      }
      await updateMediaPresence(true);
      const localVideo = byId("localVideo");
      if (localVideo) {
        localVideo.pause();
        localVideo.srcObject = null;
        localVideo.hidden = true;
      }
      const status = byId("localShareStatus");
      if (status) {
        status.classList.remove("hidden");
        status.textContent = "Screen sharing is live for everyone in this classroom.";
      }
      track.onended = () => stopScreenShare();
      notify("Screen sharing started.");
    } catch (error) {
      console.error("Screen-share error:", error);
      const message = error.name === "NotAllowedError"
        ? "Screen sharing was cancelled or permission was denied."
        : error.name === "NotReadableError"
          ? "The selected screen or window could not be captured. Close other capture sessions and try again."
          : "Could not start screen sharing: " + (error.message || error);
      notify(message, true);
    }
  }

  async function stopScreenShare() {
    const stream = state.screenStream;
    state.screenStream = null;
    if (stream) stream.getTracks().forEach(track => { track.onended = null; track.stop(); });
    for (const pc of state.mediaPeers.values()) {
      const sender = pc.getSenders().find(item => item._classroomKind === "video");
      if (sender) {
        try { await sender.replaceTrack(null); } catch (error) { console.warn("Stop screen sender:", error); }
      }
    }
    const localVideo = byId("localVideo");
    if (localVideo) localVideo.hidden = false;
    byId("localShareStatus")?.classList.add("hidden");
    await updateMediaPresence(false);
    notify("Screen sharing stopped.");
  }

  async function initRealtimeMedia() {
    if (!window.RTCPeerConnection) {
      notify("This browser does not support WebRTC classroom media.", true);
      return;
    }
    if (state.mediaChannel) {
      try { await sb.removeChannel(state.mediaChannel); } catch (error) { console.warn("Old media channel:", error); }
      state.mediaChannel = null;
    }
    for (const id of Array.from(state.mediaPeers.keys())) closeMediaPeer(id);
    state.mediaSessionId = crypto.randomUUID();
    state.mediaReady = false;
    state.mediaPresence = new Map();
    state.mediaIceQueue = new Map();
    ensureAudioControls();
    updateAudioControls();
    await populateAudioOutputs();

    const generation = ++mediaState.channelGeneration;
    const channel = sb.channel(roomChannelName(), {
      config: {
        private: true,
        broadcast: { self: false, ack: true },
        presence: { key: state.mediaSessionId }
      }
    });
    state.mediaChannel = channel;

    channel
      .on("broadcast", { event: "rtc-signal" }, async message => {
        const signal = message?.payload;
        if (!signal || signal.to !== state.mediaSessionId || !signal.from) return;
        const meta = state.mediaPresence.get(signal.from) || { name: "Participant" };
        if (signal.type === "stop") {
          closeMediaPeer(signal.from);
          return;
        }
        const pc = createMediaPeer(signal.from, meta);
        try {
          if (signal.type === "offer") {
            await pc.setRemoteDescription(signal.description);
            await flushIce(signal.from, pc);
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            await sendSignal(signal.from, "answer", { description: pc.localDescription });
          } else if (signal.type === "answer") {
            if (pc.signalingState === "have-local-offer") {
              await pc.setRemoteDescription(signal.description);
              await flushIce(signal.from, pc);
            }
          } else if (signal.type === "ice" && signal.candidate) {
            if (pc.remoteDescription) await pc.addIceCandidate(signal.candidate);
            else {
              const queue = state.mediaIceQueue.get(signal.from) || [];
              queue.push(signal.candidate);
              state.mediaIceQueue.set(signal.from, queue);
            }
          }
        } catch (error) {
          console.error("Classroom media negotiation failed:", error);
          closeMediaPeer(signal.from);
        }
      })
      .on("presence", { event: "sync" }, () => {
        if (generation !== mediaState.channelGeneration) return;
        const next = new Map();
        Object.values(channel.presenceState()).flat().forEach(meta => {
          if (meta?.sessionId && meta.sessionId !== state.mediaSessionId) next.set(meta.sessionId, meta);
        });
        for (const id of state.mediaPresence.keys()) {
          if (!next.has(id)) closeMediaPeer(id);
        }
        state.mediaPresence = next;
        next.forEach(meta => ensureParticipantPeer(meta));
      })
      .on("presence", { event: "join" }, payload => {
        (payload?.newPresences || []).forEach(meta => {
          if (!meta?.sessionId || meta.sessionId === state.mediaSessionId) return;
          state.mediaPresence.set(meta.sessionId, meta);
          ensureParticipantPeer(meta);
        });
      })
      .on("presence", { event: "leave" }, payload => {
        (payload?.leftPresences || []).forEach(meta => {
          if (!meta?.sessionId) return;
          state.mediaPresence.delete(meta.sessionId);
          closeMediaPeer(meta.sessionId);
        });
      })
      .subscribe(async status => {
        if (generation !== mediaState.channelGeneration) return;
        if (status === "SUBSCRIBED") {
          state.mediaReady = true;
          await updateMediaPresence(!!state.screenStream);
          for (const meta of state.mediaPresence.values()) await ensureParticipantPeer(meta);
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          state.mediaReady = false;
          notify("Classroom media signaling failed (" + status + "). Check Supabase Realtime private-channel authorisation.", true);
        }
      });
  }

  async function stopLiveStudioResources() {
    if (state.screenStream) await stopScreenShare();
    if (mediaState.microphoneStream) {
      mediaState.microphoneStream.getTracks().forEach(track => track.stop());
      mediaState.microphoneStream = null;
    }
    if (state.activeStream) {
      state.activeStream.getTracks().forEach(track => track.stop());
      state.activeStream = null;
    }
    mediaState.audioMuted = true;
    for (const id of Array.from(state.mediaPeers.keys())) {
      await sendSignal(id, "stop");
      closeMediaPeer(id);
    }
    if (state.mediaChannel) {
      const channel = state.mediaChannel;
      state.mediaChannel = null;
      state.mediaReady = false;
      mediaState.channelGeneration++;
      try { await sb.removeChannel(channel); } catch (error) { console.warn("Media channel cleanup:", error); }
    }
    // Preserve the original Live Studio chat cleanup as part of disconnect.
    if (state.liveChannel) {
      const chatChannel = state.liveChannel;
      state.liveChannel = null;
      try { await sb.removeChannel(chatChannel); } catch (error) { console.warn("Chat channel cleanup:", error); }
    }
    for (const audio of mediaState.remoteAudio.values()) {
      audio.pause();
      audio.srcObject = null;
      audio.remove();
    }
    mediaState.remoteAudio.clear();
    const localVideo = byId("localVideo");
    if (localVideo) {
      localVideo.pause();
      localVideo.srcObject = null;
      localVideo.hidden = false;
    }
    byId("localShareStatus")?.classList.add("hidden");
    updateAudioControls();
  }

  // Publish controls as global handlers for existing inline LMS controls.
  window.startScreenShare = startScreenShare;
  if (typeof legacyStartCameraStream === "function") {
    window.startCameraStream = async function() {
      await legacyStartCameraStream();
      const track = state.activeStream?.getAudioTracks?.()[0];
      if (track) track.enabled = false;
      mediaState.audioMuted = true;
      updateAudioControls();
      for (const [id, pc] of state.mediaPeers) {
        const sender = pc.getSenders().find(item => item._classroomKind === "audio");
        if (sender) await sender.replaceTrack(null);
      }
      await updateMediaPresence(!!state.screenStream);
    };
  }
  window.stopScreenShare = stopScreenShare;
  window.initRealtimeMedia = initRealtimeMedia;
  window.stopLiveStudioResources = stopLiveStudioResources;
  window.toggleClassroomMicrophone = toggleMicrophone;
  window.enableClassroomAudio = enableRemoteAudio;
  window.chooseClassroomAudioOutput = chooseAudioOutput;

  // Existing inline handler calls resolve these window properties.
  window.addEventListener("devicechange", populateAudioOutputs);
})();
