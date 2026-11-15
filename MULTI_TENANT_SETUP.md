# Mboineki LMS multi-tenant setup

This change introduces school tenants while retaining the existing LMS curriculum, lessons, live classroom, whiteboard and account data.

## Important deployment order

**Do not merge/deploy the frontend before applying the database migration and deploying the Edge Function.** The updated sign-in flow expects the tenant columns and school records to exist.

### 1. Back up Supabase

Take a database backup before changing production data. The migration is additive and preserves existing rows, but a backup is still required.

### 2. Apply the database migration

Open Supabase Dashboard → SQL Editor. Open and run:

`supabase/migrations/202611140003_multi_tenant_school_management.sql`, followed by the branding, self-registration and migration-reconciliation migrations. In particular, run `supabase/migrations/202611150019_reconcile_duplicate_initial_migrations_and_account_integrity.sql` after the tenant foundation is in place.

The migration:
- Creates the `schools` tenant table.
- Creates the initial tenant, **Mboineki LMS — Existing School**.
- Assigns existing profiles and lessons to that initial school.
- Marks `julius.kaiza@gmail.com` as the Master Super Admin.
- Adds school ownership to lessons, messages and lesson-hand records.
- Adds learner-specific lesson access and audit-log tables.
- Replaces tenant-sensitive RLS policies so school accounts cannot access another school's records.
- Keeps education levels, classes and subjects as shared central curriculum controlled by the Master Super Admin.

Verify the master account and school assignment:

```sql
SELECT p.email, p.role, p.platform_role, p.school_id, s.name AS school_name
FROM public.profiles p
LEFT JOIN public.schools s ON s.id = p.school_id
WHERE lower(p.email) = lower('julius.kaiza@gmail.com');

SELECT id, name, slug, status
FROM public.schools
ORDER BY created_at;
```

The first query must show `MASTER_SUPER_ADMIN` and a NULL school_id for the configured master email.


### Account integrity and migration reconciliation

After the tenant foundation and the earlier school-branding/self-registration migrations, apply:

`supabase/migrations/202611150019_reconcile_duplicate_initial_migrations_and_account_integrity.sql`

This migration is idempotent. It reapplies the school-logo storage policies and subject/topic/subtopic hierarchy because two earlier files accidentally shared the same migration version. The duplicate subject-hierarchy filename has been replaced by this uniquely versioned reconciliation migration. It also allows the four application account states (`ACTIVE`, `DISABLED`, `PENDING`, and `SUSPENDED`) and enforces that a `MASTER_SUPER_ADMIN` profile remains an active platform administrator outside any school tenant.

The Master Super Admin identity is read from `profiles.platform_role`; the browser no longer promotes accounts based on an email address or overrides database account status. Verify the existing Master Super Admin row before deploying the frontend:

```sql
SELECT email, role, platform_role, school_id, status
FROM public.profiles
WHERE platform_role = 'MASTER_SUPER_ADMIN';
```

Expected: one authorised platform master with `role = 'ADMIN'`, `status = 'ACTIVE'`, and `school_id IS NULL`.

### 3. Deploy the secure Edge Function

The function creates school invitations and privileged accounts. It uses the Supabase service-role key only on the server; never place that key in the website or Render environment variables exposed to the browser.

From the repository folder, run:

```bash
npx supabase login
npx supabase link --project-ref YOUR_SUPABASE_PROJECT_REF
npx supabase functions deploy tenant-admin
```

Supabase supplies `SUPABASE_URL`, `SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY` to hosted Edge Functions. If your project requires a custom invitation redirect, set:

```bash
npx supabase secrets set APP_SITE_URL=https://YOUR-LMS-DOMAIN
```

Make sure the LMS domain is listed in Supabase Authentication → URL Configuration → Redirect URLs. The function sends invitations using Supabase Auth email delivery, so configure SMTP/email delivery in Supabase if invitations are not arriving.

### 4. Merge and deploy the frontend

After the migration and Edge Function are ready:
1. Review and merge this pull request into `main`.
2. Allow Render to deploy the new commit.
3. Sign in using the Master Super Admin account.
4. Open **Master Management Portal**.
5. Create a school and invite its first school administrator.
6. Open **Permissions** beside that administrator and grant only the powers required.
7. Sign in using the school administrator invitation and admit learners/teachers.
8. Use **Content access** on a learner account to grant or revoke access to individual lessons.

## Role hierarchy

- **Master Super Admin:** all schools, all administrators, platform settings, shared curriculum, tenant status and administrator permissions.
- **School Administrator:** only their own school; powers are limited to the permissions granted by the Master Super Admin.
- **Teacher/Tutor:** school-scoped teaching and classroom capabilities.
- **Learner:** own school curriculum and lessons; paid/restricted lessons require a school-authorised lesson-access grant.

## Operational safeguards

- School administrators cannot appoint other school administrators.
- School administrators cannot grant themselves permissions.
- Profile role, school assignment and account-status changes go through the authenticated Edge Function.
- Disabling an account also bans its Supabase Auth account; enabling it removes that ban.
- Schools are paused rather than deleted, preserving their records.
- Existing records are retained in the initial legacy school; no curriculum or lesson rows are deleted.
- Global curriculum is shared across tenants and remains under central Master Super Admin control.

## 5. School logos and learning resources

After the original multi-tenant migration has been applied, run the additional migration:

`supabase/migrations/202611140004_school_branding_and_content_library.sql`

It adds:
- Per-school logo storage in the public `school-logos` bucket. Only the Master Super Admin can upload or replace logos.
- A private `school-content` bucket for school-scoped learning resources.
- A resource catalogue with uploader, file metadata, review status and audit logging.
- Storage and row-level security policies that isolate resources by school.
- Support for PDF, Word, Excel, PowerPoint, common video/audio formats (including MP3/podcasts), images and text/CSV files. The bucket limit is configured to 500 MB per file, subject to your Supabase project's global upload limit.

### Delegating teacher powers

1. Sign in as the Master Super Admin.
2. Open **Master Management Portal**.
3. Open **Permissions** for a school administrator.
4. Grant only the required powers, such as **Manage teachers and tutors**, **Upload learning resources**, **Approve or reject teacher uploads**, **Manage all school learning resources**, and **Publish own uploaded resources**.
5. The school administrator opens **School Management Portal** → **Teacher powers** beside a teacher account.
6. The administrator can grant only permissions that the Master Super Admin delegated to that school administrator. A school administrator cannot appoint other administrators or grant themselves new powers.
7. Teachers with **Upload learning resources** see the **Learning Resources** button. Their uploads are private to the school and start as pending approval unless they also have publishing permission.

School administrators can enable or disable learner and teacher accounts only when the Master Super Admin has granted the corresponding **Manage learner accounts** or **Manage teachers and tutors** authority. They cannot manage accounts in another school or manage another school administrator.

### Deploy the updated Edge Function

After applying both database migrations, redeploy the secure function:

```bash
npx supabase login
npx supabase link --project-ref ykeeqriqifuhzhjespro
npx supabase functions deploy tenant-admin
```

The updated `tenant-management.js` is already loaded by `index.html`. Once the code is committed to `main`, allow Render to finish its deployment before testing.
