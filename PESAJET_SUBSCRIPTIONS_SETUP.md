# Mboineki LMS Subscription Plans and PesaJet Setup

This feature supports **Individual** and **Business/Team** plans. Master Super Admin controls every plan, price, billing cycle, currency code, seat allowance, extra-seat price, limits, features and publication.

## Important: price configuration
- Plans are entered by the Master Super Admin in the LMS.
- Currency is a 3-character ISO-style code, e.g. UGX, USD, EUR. The gateway must support the selected currency/payment method before a live charge will succeed. The service forwards the plan currency to PesaJet and does not convert currencies. Confirm supported currency codes with PesaJet; the plan editor validates the three-letter format but cannot query the gateway's account-specific supported-currency list.
- Individual plans always have one seat. Business plans include a configurable number of seats and can charge for additional seats.
- Free plans can be created with price 0 and are activated without a payment request.
- Paid plans remain pending until a valid signed PesaJet webhook arrives or an authenticated server-side payment-status check confirms success.
- A successful settlement cancels the previous active subscription for that scope and activates the newly purchased plan. There is no prorated credit calculation yet.

## Supabase setup

1. Open Supabase SQL Editor.
2. Apply the subscription migrations in version order:
   - `supabase/migrations/202611210003_individual_business_subscription_billing.sql`
   - `supabase/migrations/202611210004_subscription_plan_audiences.sql`

   The second migration adds the `plan_audience` column used by the plan catalogue API. Ensure it is applied before opening **Plans & Billing**. The migration versions must remain unique across the entire `supabase/migrations` directory.
3. Deploy the Edge Functions:
   ```bash
   supabase functions deploy subscription-service
   supabase functions deploy subscription-webhook
   ```
4. Add these Edge Function secrets in Supabase (do not place them in frontend files or commit them):
   - `PESAJET_API_KEY` — PesaJet Pay merchant API key from your PesaJet Pay merchant dashboard. This is the only PesaJet setting required by the payment SDK for checkout; the official SDK supplies its API endpoint internally.
   - `PESAJET_WEBHOOK_SECRET` — webhook signing secret from the PesaJet dashboard, required by the separate webhook function.

   Do not configure a guessed API URL or add a `PESAJET_BASE_URL` secret. The LMS uses the official `@pesajet/sdk` default endpoint. Confirm with PesaJet that your merchant key is enabled for live mobile-money collections before accepting real payments.
5. Set up the webhook URL in PesaJet to:
   ```
   <YOUR_SUPABASE_URL>/functions/v1/subscription-webhook
   ```
   Replace `<YOUR_SUPABASE_URL>` with the Supabase project URL used by the LMS, e.g. `https://YOUR_PROJECT_REF.supabase.co`.
6. Configure PesaJet to send payment completion, failure, and expiration events to that webhook.
7. Log in as Master Super Admin in the LMS. Use **Subscription Pricing** to create plan rows for each plan type, currency, and billing period. Publish only plans ready for customers.
8. From an individual or business user account, open **Plans & Billing**, choose a plan, and initiate a mobile-money checkout.

## PesaJet integration notes

The integration uses the official `@pesajet/sdk` Node/TypeScript package through Deno's npm support. The SDK is initialized with `{ apiKey }` and supplies its own API endpoint; the LMS does not require a separately configured base URL. Payment initiation and status checks are server-side. The frontend never receives merchant API secrets.

The webhook endpoint verifies the `X-Webhook-Signature` HMAC-SHA256 before accepting the event. The settlement RPC validates payment reference, amount, currency and terminal success status, and is idempotent to avoid double activation from repeated callbacks.

## Current limitations before live launch

- PesaJet sandbox/live credentials are not available in this repository; integration cannot be exercised against a real gateway until merchant credentials are configured.
- Gateway support for a currency is not guaranteed by merely entering its 3-letter code. Confirm supported currency/payment-method combinations with PesaJet; unsupported combinations should fail safely.
- Seat invitations and management screens, automatic renewal charging, proration, PDF invoices/receipts, trial automation, and plan-based feature enforcement are future work. This PR establishes pricing, checkout, subscription records, payment ledger, and owner/member foundation.
- Run migration and deploy the functions before expecting subscription checkout to work. Google Pay has been removed; it can be reintroduced after its APIs are available.

## PesaJet references

- Merchant portal: https://pay.pesajet.com/
- Node SDK: https://www.npmjs.com/package/@pesajet/sdk
- Official integration demo: https://github.com/pesajet/pesajet-pay-demo

## Subscription service CORS configuration (domain-independent)

The subscription Edge Function does **not** hardcode the LMS frontend hostname. Configure the comma-separated allowlist as a Supabase Edge Function secret/environment variable instead:

```bash
supabase secrets set SUBSCRIPTION_ALLOWED_ORIGINS="https://your-production-domain.example,https://your-staging-domain.example,http://localhost:5173"
```

Use only the exact frontend origins that should call the function; omit local development origins in production if they are not needed. Include scheme and port where applicable, and do not include URL paths or trailing slashes. When the frontend domain changes, update this setting rather than modifying or redeploying application source. The function sends `Access-Control-Allow-Origin` only when the request origin matches this configured allowlist. Requests without an `Origin` header can still be used server-to-server; unlisted browser origins receive no CORS permission. Authentication and role authorization are still enforced independently inside the function.
