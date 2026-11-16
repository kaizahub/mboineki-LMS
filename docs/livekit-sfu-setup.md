# Mboineki LMS — LiveKit SFU setup

## What this change does

This integration replaces peer-to-peer mesh media with LiveKit's Selective Forwarding Unit for live audio and screen sharing. It retains the existing Live Studio, room-code URLs, Supabase classroom chat and whiteboard. Microphones start muted. Participants can unmute only when their LMS profile grants microphone permission; screen sharing is separately permission-controlled. Receivers can enable classroom audio and choose an output device where supported.

## Free plan and capacity

LiveKit Cloud's Build plan currently documents a maximum of 100 connected participants across all rooms in a project and 5,000 WebRTC participant-minutes per month. The allowance is a hard cap: new requests fail when it is exhausted. A 50-person class lasting 60 minutes consumes 3,000 participant-minutes. This is suitable for a small pilot, not unlimited ongoing use. Check the LiveKit dashboard for current quotas before scheduling classes.

The LiveKit server is open source and can be self-hosted, but the server, bandwidth, domain, TLS and operations are not free.

## Required one-time administrator setup

1. Create a LiveKit Cloud project on the free Build plan at https://cloud.livekit.io/
2. In project settings, copy the WebSocket server URL, API key and API secret.
3. Add them as Supabase Edge Function secrets. Never put the API secret in GitHub, browser configuration, Render static files or frontend JavaScript:

```bash
supabase secrets set --project-ref nexmtpbwgdnmbtdqpusb LIVEKIT_URL="wss://YOUR-PROJECT.livekit.cloud" LIVEKIT_API_KEY="YOUR_API_KEY" LIVEKIT_API_SECRET="YOUR_API_SECRET"
```

4. Deploy the token function after merging this change:

```bash
supabase functions deploy livekit-token --project-ref nexmtpbwgdnmbtdqpusb
```

The token endpoint validates the Supabase user and active school, creates a ten-minute join token, scopes it to the caller's school and classroom code, and restricts publish sources using the profile's microphone and screen permissions.

## Validation before production use

- Open the same classroom code in two separate signed-in accounts/devices.
- Confirm each account starts muted, then test microphone mute/unmute in both directions.
- Test screen sharing from a supported desktop browser and confirm it appears for the other participant.
- Test joining after a screen share has started.
- Test speaker output selection on supported browsers.
- Test a 50-participant load with the actual target media profile before advertising 50-seat capacity.
- Check LiveKit Cloud usage during the pilot. Participant-minutes are the sum of every participant's connected time.

## Platform limitations

Browser and operating-system screen-capture support varies, especially on iOS. Speaker output switching is not exposed by every browser. The free plan's concurrency limit is not a performance guarantee for every classroom workload.
