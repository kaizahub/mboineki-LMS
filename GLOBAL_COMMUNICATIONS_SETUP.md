# Mboineki LMS Global Communications setup

This additive feature provides:
- A Master Super Admin-only Global Communications Center for individual or selected recipients (up to 100 per send).
- Email delivery through Resend and SMS delivery through Twilio.
- A profile phone field and a database welcome queue for self-registered accounts.
- Delivery logs for audit/support.

## Deploy migration and function
Apply `supabase/migrations/202611220005_global_communications.sql` then deploy the `communications` Supabase Edge Function. The function validates the caller session and Master Super Admin role for all browser actions. The welcome dispatcher uses a separate cron header secret.

## Secrets
Set Edge Function secrets:
- `RESEND_API_KEY`
- `EMAIL_FROM` (verified sender address/domain)
- `TWILIO_ACCOUNT_SID`
- `TWILIO_AUTH_TOKEN`
- `TWILIO_FROM_NUMBER` (Twilio-authorized sender)
- `COMMUNICATIONS_CRON_SECRET` (random long secret, used by scheduler)
- `LMS_PUBLIC_URL` (public LMS URL, optional; defaults to Supabase URL)

## Welcome-email dispatcher
The signup trigger inserts one pending welcome per self-registration. Configure a trusted scheduler (Supabase Cron/pg_cron or external scheduler) to POST to the deployed function URL with JSON `{"action":"dispatch_welcome"}` and header `x-communications-cron: <COMMUNICATIONS_CRON_SECRET>`. Use the Supabase function URL as the destination. No cron secret is exposed to browsers.

## Important scope
The initial welcome queue is automatically populated at account creation, but delivery is pending until the dispatcher schedule is configured. The communications center sends direct email/SMS. Submission acknowledgements and achievement emails require wiring each activity event to the queue/dispatcher and are deliberately not represented as enabled until those event integrations are added. Existing LMS modules and data remain untouched.
