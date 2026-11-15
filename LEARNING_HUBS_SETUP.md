# Mboineki LMS — School Learning Hubs Setup

This enhancement adds Master Super Admin governance for school dashboards and learning spaces. It is additive: existing schools, profiles, lessons, school logos, classroom data and uploaded learning resources are retained.

## What is included

- Per-school dashboard enable/disable, heading, welcome message and visibility controls.
- Global departments and laboratories managed by the Master Super Admin.
- Per-school authorisation of each global department or laboratory.
- Three core workspaces automatically enabled for existing and newly-created schools: Digital Library, Digital Science Laboratory and Geography Laboratory.
- Optional school-specific departments/labs, creatable only by school administrators who receive the `manage_learning_spaces` permission.
- Private school resource uploads for PDF, Word, Excel, PowerPoint, text, images, video, audio and podcast files (up to the configured 500 MB bucket limit).
- HTTPS links for virtual experiments, virtual laboratories, interactive maps, videos, podcasts and reference resources.
- Pending/approved/rejected review workflow for uploads and external links.
- Master-only global control, plus school-scoped RLS policies for administrators, teachers and learners.

## Deployment

1. Before deploying the new application code, open the migration file in this pull request and execute its complete SQL in the Supabase SQL Editor:

   `supabase/migrations/202611150002_master_controlled_learning_departments.sql`.
2. Merge this pull request into `main` after the migration succeeds.
3. Deploy the updated `tenant-admin` Edge Function from the repository:
   `supabase functions deploy tenant-admin --project-ref YOUR_PROJECT_REF`.
4. Deploy the updated web application and clear the browser cache / perform a hard refresh.

The migration assumes the earlier multi-tenant and school-content migrations have already been applied. It uses the existing private `school-content` Storage bucket and does not make school files public.

## Master Super Admin workflow

1. Open **Master Management Portal**.
2. Use **School Dashboard & Learning Space Management** to select a school.
3. Configure the school's dashboard and save.
4. Enable or disable the global departments/labs available to that school.
5. Delegate only the required school-administrator permissions.
6. Use **Manage global departments & laboratories** to add or disable global spaces. New global spaces are disabled for all schools until individually authorised.

## School administrator workflow

- Open **Digital Learning Spaces**.
- Open an authorised library, laboratory or department.
- Upload files or add HTTPS resources.
- Uploads remain pending unless the Master has delegated publishing authority.
- A school administrator can create local departments/labs only when `manage_learning_spaces` is granted.

## Important security properties

- The Master Super Admin remains the only role that can change global departments, authorise global spaces for schools, configure school dashboards, and grant/revoke school administrator permissions.
- School administrators and teachers are restricted to their own school and delegated permissions.
- Learners can browse enabled spaces and access approved resources.
- School content remains in a private Storage bucket and is opened through short-lived signed URLs.
- Disabling a dashboard or space does not delete its school data or uploaded files.
