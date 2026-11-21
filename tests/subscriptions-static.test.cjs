const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const root=path.resolve(__dirname,"..");
const read=p=>fs.readFileSync(path.join(root,p),"utf8");
test("Subscription service CORS is configurable and not tied to a deployment domain",()=>{
 const edge=read("supabase/functions/subscription-service/index.ts"),config=read("supabase/config.toml"),setup=read("PESAJET_SUBSCRIPTIONS_SETUP.md");
 assert.match(edge,/SUBSCRIPTION_ALLOWED_ORIGINS/);
 assert.match(edge,/allowedOrigins\(\)\.includes\(origin\)/);
 assert.match(edge,/Access-Control-Max-Age/);
 assert.match(edge,/x-supabase-api-version/);
 assert.match(edge,/status:200/);
 assert.doesNotMatch(edge,/Access-Control-Allow-Origin.*\*|eschool-lild\.onrender\.com/);
 assert.match(config,/\[functions\.subscription-service\]/);
 assert.match(setup,/SUBSCRIPTION_ALLOWED_ORIGINS/);
});
test("subscription billing UI is wired and Google Pay stub is removed",()=>{
 const html=read("index.html"),ui=read("subscription-center.js");
 assert.match(html,/subscription-center\.js/);
 assert.doesNotMatch(html,/GOOGLE_PAY|GooglePay|initGooglePay/);
 assert.match(ui,/Plans & Billing/);
 assert.match(ui,/Subscription Pricing/);
 assert.match(ui,/plan_type/);
 assert.match(ui,/extra_seat_price/);
 assert.match(ui,/billSeatPreview/);
});
test("Master Super Admin is required for plan management",()=>{
 const edge=read("supabase/functions/subscription-service/index.ts");
 assert.match(edge,/MASTER_SUPER_ADMIN/);
 assert.match(edge,/admin_list_plans/);
 assert.match(edge,/save_plan/);
 assert.match(edge,/toggle_plan/);
});
test("PesaJet checkout and payment status checks are server side",()=>{
 const edge=read("supabase/functions/subscription-service/index.ts");
 assert.match(edge,/@pesajet\/sdk/);
 assert.match(edge,/PESAJET_API_KEY/);
 assert.doesNotMatch(read("PESAJET_SUBSCRIPTIONS_SETUP.md"),/`PESAJET_BASE_URL` —/);
 assert.doesNotMatch(edge,/PESAJET_BASE_URL/);
 assert.match(edge,/new PesaJet\(\{apiKey:key\}\)/);
 assert.match(edge,/PesaJet API key is not configured/);
 assert.match(edge,/poll_payment/);
 assert.match(edge,/payments\.create/);
 assert.match(edge,/payments\.get/);
});
test("Webhook verifies HMAC and settlement is idempotent",()=>{
 const webhook=read("supabase/functions/subscription-webhook/index.ts");
 const migration=read("supabase/migrations/202611210003_individual_business_subscription_billing.sql");
 assert.match(webhook,/verifyHmac/);
 assert.match(webhook,/x-webhook-signature/);
 assert.match(webhook,/expectedHex/);
 assert.match(webhook,/actualHex/);
 assert.match(webhook,/complete_pesajet_subscription_payment/);
 assert.match(migration,/reference text not null unique/);
 assert.match(migration,/for update/);
 assert.match(migration,/complete_pesajet_subscription_payment/);
});
test("Subscription schema separates individuals, businesses, and currencies",()=>{
 const migration=read("supabase/migrations/202611210003_individual_business_subscription_billing.sql");
 assert.match(migration,/subscriber_type in \('individual','business'\)/);
 assert.match(migration,/organization_id/);
 assert.match(migration,/currency text not null/);
 assert.match(migration,/included_seats/);
 assert.match(migration,/extra_seat_price/);
 assert.match(migration,/enable row level security/);
});

test("Master Super Admin selects subscription features using LMS checkboxes",()=>{
 const ui=read("subscription-center.js");
 assert.match(ui,/PLAN_FEATURE_GROUPS/);
 assert.match(ui,/billPlanFeatureSelector/);
 assert.match(ui,/type="checkbox" name="planFeature"/);
 assert.match(ui,/selectedPlanFeatures\(\)/);
 assert.match(ui,/feature_keys:selectedPlanFeatures\(\)/);
 assert.match(ui,/renderPlanFeatureSelector\(p\.feature_keys\|\|\[\]\)/);
 assert.doesNotMatch(ui,/Features \(comma-separated\)|name='features'|field\("features"\)/);
 assert.match(ui,/Other saved features \(legacy\)/);
});


test("Supabase read requests retry transient transport failures without replaying writes",()=>{
 const html=read("index.html");
 assert.match(html,/async function supabaseReadFetch/);
 assert.match(html,/\["GET",\s*"HEAD",\s*"OPTIONS"\]/);
 assert.match(html,/\[502, 503, 504\]/);
 assert.match(html,/global:\s*\{\s*fetch:\s*supabaseReadFetch\s*\}/);
 assert.match(html,/never automatically replay writes/i);
});

test("A transient profile lookup failure preserves the authenticated session and offers retry",()=>{
 const html=read("index.html");
 assert.match(html,/Profile lookup failed; keeping the authenticated session/);
 assert.match(html,/showProfileRetryGate/);
 assert.match(html,/async function retryProfileLoad/);
 assert.match(html,/id="profileRetryButton"/);
 assert.match(html,/profileError\.cause = error/);
 assert.match(html,/if\(!profile\)\s*\{\s*await sb\.auth\.signOut\(\)/);
});

test("Subscription UI surfaces the Edge Function HTTP response body",()=>{
 const ui=read("subscription-center.js");
 assert.match(ui,/context\.clone\(\)/);
 assert.match(ui,/response\.text\(\)/);
 assert.match(ui,/Subscription service rejected the request/);
 assert.match(ui,/HTTP /);
});


test("Subscription audience migration has a unique version after the billing schema migration",()=>{
 const migrations=fs.readdirSync(path.join(root,"supabase/migrations")).filter(name=>name.endsWith(".sql"));
 const versions=migrations.map(name=>name.split("_")[0]);
 assert.equal(new Set(versions).size,versions.length,"Supabase migration versions must be unique");
 const billing="202611210003_individual_business_subscription_billing.sql";
 const audience="202611210004_subscription_plan_audiences.sql";
 assert.ok(migrations.includes(billing));
 assert.ok(migrations.includes(audience));
 assert.ok(audience.split("_")[0]>billing.split("_")[0]);
 const audienceSql=read("supabase/migrations/"+audience);
 assert.match(audienceSql,/ADD COLUMN IF NOT EXISTS plan_audience/);
});


test("Saving a plan with an existing unique identity rejects duplicates without overwriting the existing plan",()=>{
 const edge=read("supabase/functions/subscription-service/index.ts");
 assert.match(edge,/admin\.from\("subscription_plans"\)\.insert\(row\)\.select\(fields\)\.single\(\)/);
 assert.match(edge,/error\.code==="23505"/);
 assert.match(edge,/already uses this plan type, plan key, billing cycle and currency/);
});
