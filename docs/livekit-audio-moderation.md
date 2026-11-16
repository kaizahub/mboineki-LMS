# LiveKit classroom audio controls

The classroom now provides participant playback volume controls and server-side learner microphone moderation.

## Behaviour

- Every participant can mute or unmute their own microphone when their LMS permissions allow it.
- Every participant can adjust their own overall classroom playback volume and the local playback volume for each participant.
- Tutors, authorised school administrators and the Master Super Admin can mute an individual learner or mute all connected learners.
- Tutors, authorised school administrators and the Master Super Admin can allow an individual learner or all learners to speak again.
- Moderation is limited to participants whose LiveKit metadata role is `STUDENT`; it cannot mute tutors or administrators.
- Muting does not remove a learner from the classroom. Screen sharing, chat, whiteboard and other classroom functions remain separate.

## Deployment

The existing GitHub Actions workflow deploys both `livekit-token` and `livekit-moderation`. It requires the repository Actions secret `SUPABASE_ACCESS_TOKEN`. Supabase must also have `LIVEKIT_URL`, `LIVEKIT_API_KEY`, and `LIVEKIT_API_SECRET` configured as Edge Function secrets.

## Allow tutor/admin remote unmute

LiveKit Cloud disables remote unmute by default for privacy. To use the LMS's tutor/admin **Allow microphone** and **Allow all learners to speak** controls, open the LiveKit Cloud project settings and enable **Admins can remotely unmute tracks**. This is a LiveKit project-level privacy setting. If it remains disabled, remote mute works but remote unmute is rejected by LiveKit; learners can still unmute themselves where their permissions allow.

## Volume limitation

Playback volume sliders change audio only in the browser where the slider is used. A tutor cannot change the physical speaker volume on another learner's device. Tutors/admins can control whether a learner's microphone is transmitted using the moderation controls.
