# Mboineki LMS — Learning Platform Capability Benchmark & Upgrade

This internal engineering benchmark is used to expand Mboineki LMS without changing its identity or removing existing functionality.

## Capability baseline
- Course and curriculum structure: programmes, levels, classes, subjects, lessons, topics and subtopics.
- Learning delivery: pages, files, links, video, audio, assignments, quizzes, forums, choices, glossaries, databases, wikis, workshops, SCORM and external learning tools.
- Assessment: question banks, multiple question formats, timed assessments, automatic marking, manual marking, rubrics, moderation, feedback and gradebook.
- Learning pathways: outcomes, competencies, prerequisites, activity completion, course completion and learner plans.
- Collaboration: discussions, group work, peer review, messaging, announcements and live classrooms.
- Administration: multi-school tenancy, role and permission delegation, bulk enrolment, course import/export, backup/restore and audit trails.
- Learner experience: responsive/mobile-first interface, accessibility, calendar, notifications, progress, badges and certificates.
- Insight and integration: analytics, configurable reports, standards-based content, external tools, APIs and AI-assisted support with transparent controls.

## Existing Mboineki foundations to preserve
- Supabase authentication, school-scoped profiles and Master Super Admin authority.
- Existing curriculum and subject hierarchy.
- Academic Centre, weekly learning, assessments, grading and academic records.
- School dashboards, digital libraries, science/geography laboratories and configurable learning spaces.
- Live Studio, LiveKit SFU, audio moderation, screen sharing, chat, whiteboard and teacher-managed room rosters.
- Existing school permissions, audit logging, content approval and platform settings.

## Additive upgrade delivered in this phase
- School-scoped learning activity catalogue with multiple activity types.
- Activity publishing/draft control and deadlines.
- Learner activity submissions and completion tracking.
- School discussion threads and replies.
- School academic calendar events.
- Row-level security for school isolation and role-appropriate access.

## Next engineering layers
1. Expand activity types into full implementations (question bank, quizzes, glossary, wiki, database, peer workshop, SCORM runtime and standards-based external tools).
2. Add gradebook aggregation, grading scales, rubrics, multi-marker workflows and outcome alignment.
3. Add course sections, groups, prerequisites, conditional release and completion rules.
4. Add notification centre, calendar subscriptions, messaging, announcements and scheduled reminders.
5. Add competency frameworks, learning plans, badges, certificates and portfolio.
6. Add configurable analytics, report builder, exports, backup/restore and import tools.
7. Add accessibility audits, offline/PWA synchronisation, mobile workflows and secure integration APIs.

All new work must be additive, school-scoped, permission-checked, migration-backed and tested. Do not replace existing tables or silently change current permission semantics.
