# Academic Centre — deployment and operating guide

The Academic Centre adds global academic calendars, school adoption, nested weekly learning, online assessments, automatic grading, assignment submissions, institution grading scales, digital signatures and printable academic records.

## Deployment

1. Merge the Academic Centre pull request into `main`.
2. Wait for the Render deployment to finish.
3. In the linked Supabase project, open **SQL Editor → New query**.
4. Confirm that migrations `202611150006_academic_terms_assessments_records.sql` and `202611150007_academic_centre_school_grants_and_resources.sql` have already been applied successfully. Do not rerun migrations that have already succeeded.
5. Run the complete new migration:
   `supabase/migrations/202611150008_assessment_documents_google_forms_and_rubrics.sql`
6. Reload the LMS with **Ctrl + Shift + R**.

The migrations are additive. They preserve existing schools, accounts, lessons, question records, attempts, grades and classroom data. Migration 0008 creates the private `academic-assessment-resources` Storage bucket and adds document and Google Forms metadata to the assessment records.

## Weekly outline recovery

If a school has adopted a term but its weekly page reports that no week divisions exist, an authorised user with `manage_weekly_content` can use **Repair this school weekly outline**. The repair copies the adopted global term's week divisions into the school's term. If the global outline is also empty, it generates weekly divisions from the adopted term's dates. Existing week rows and learning activities are not overwritten or deleted.

The Master Super Admin can select among global academic terms in the Weekly learning view. School users can select among the terms adopted by their school. If a query fails, the Weekly learning page displays the underlying error instead of silently returning an empty page.

## Permissions

The Master Super Admin remains the only account that can create and publish global academic terms and global assessment templates. The Master Super Admin may delegate these school-level permissions to school administrators and teachers:

- `manage_academic_terms` — receive and manage the school's academic terms.
- `manage_weekly_content` — create and publish school weekly content and review assignment submissions.
- `manage_assessments` — receive and schedule assigned examinations and configure school rubrics.
- `view_academic_results` — view learner results.
- `manage_results` — grade written responses, configure grade scales and issue academic documents.
- `manage_signatures` — register authorised signatories and upload signature images.

Teacher permissions are separately delegated by the Master Super Admin through the existing account-permissions workflow. Learners can view published weekly content, submit assignments, take scheduled assessments and view their own results and documents.

## Recommended workflow

### Master Super Admin

1. Open **Platform Management → Academic calendar, teaching & examinations**.
2. Create a global term, select the academic year and dates, and generate the teaching weeks.
3. Add weekly sections and child learning activities. Use HTML for structured lessons; choose the appropriate activity type and add a secure resource URL for direct media or documents.
4. Publish the term.
5. Create a global assessment, upload or write the question paper, add structured questions if needed, optionally connect a Google Form, and select the schools that may receive it.
6. Publish the assessment after assigning at least one school.

### Question authoring and source documents

The assessment builder no longer requires teachers or the Master Super Admin to enter a JSON array.

- Upload one or more PDF, Word, Excel, PowerPoint, text or CSV question documents. Files are stored privately and made available only to the schools assigned to that assessment.
- Write or paste the question paper directly into the rich-text editor. The editor supports copied text and formatted material from Word or a browser.
- Add structured questions one at a time using the question builder. It supports single choice, multiple choice, true/false, short answer and essay questions. Choice options are entered one per line; correct multiple-choice options are separated with a vertical bar.
- A document-only or written-paper assessment automatically receives a teacher-marked written-response item. The Master Super Admin sets its maximum marks.
- Add a Google Forms URL to embed a Google Form for learners. Google Forms can provide additional question formats, including its own quiz options. Google collects and stores those responses; Google Forms scores are not automatically synchronised with the LMS gradebook. Teachers should review Google Forms responses and enter the appropriate LMS result through the authorised grading workflow.
- Teachers can upload a preferred rubric document (PDF, Word, Excel, PowerPoint, text or CSV), write or paste rubric guidance, and optionally configure structured per-question scoring criteria. Rubric files are private to authorised staff in the relevant school.

The existing structured grading engine remains available for the five LMS question types. Essays and other written responses require teacher review.

### School administrator

1. Open **Academic Centre → Academic terms** and receive the published term.
2. Activate or complete the local term when appropriate.
3. Receive assigned examinations, set the school's opening and closing dates, choose its pass mark, and publish the schedule.
4. Configure the institution's grade scale, document formats and authorised signatories.
5. Upload each signatory's PNG, JPG or WebP signature image (maximum 2 MB).

### Teachers

1. Add school-specific weekly content where authorised.
2. Upload a rubric in the document format you prefer, write or paste rubric guidance, and optionally configure per-question scoring criteria. Keyword criteria are evaluated by the grading function.
3. Review written responses that cannot be reliably auto-marked, enter the written-response score and feedback, and submit the final grade.
4. Review and provide feedback on weekly assignment submissions.

### Learners

1. Open the Academic Centre and follow the term week by week.
2. Study HTML lessons and linked resources; play supported direct video and audio files in the learning sequence.
3. Submit assignment text or attachments.
4. Complete examinations during their published windows.
5. View grades, pass/fail outcomes and issued academic documents.

## Grading behaviour

- Single-choice and true/false questions are marked against the stored answer key.
- Multiple-choice answers are compared without depending on the order selected.
- Short answers are checked using a normalised exact answer and any configured keyword rubric.
- Essay responses are held for teacher review. The teacher enters the written-response score; the system combines it with the objective score and applies the school's grade scale and pass mark.
- The answer key is returned only by a server-side assessment function; it is not included in the learner question payload.
- In-progress attempts resume if a learner refreshes the page. The server enforces the assessment time limit and attempt count.

## Official records and signatures

Each school can configure Report, Pass-slip and Certificate headings, certificate threshold and signatories. Issued records save an immutable data snapshot and a document number. Signature images are stored in a private bucket and served with short-lived signed URLs when a document is printed.

The document view uses the browser's **Print / Save as PDF** function. Uploaded or typed signatures are visual signatory marks; they are not cryptographic digital signatures or identity verification.

## Verification checklist

Use test accounts from at least two different schools.

- Master creates and publishes a term with multiple weeks and nested learning activities.
- School A receives the term; School B does not see School A's local activities.
- Master creates an assessment and assigns it to School A only.
- School A receives and schedules it; School B cannot receive it.
- Test objective, multiple-choice, short-answer, and essay questions.
- Refresh an in-progress attempt and confirm it resumes rather than consuming another attempt.
- Confirm a learner cannot read answer keys or another learner's attempt.
- Submit a weekly assignment with text and with a file; confirm another school cannot access the file.
- Review a written response and confirm objective plus written marks produce the final grade and pass/fail result.
- Configure a grade scale, upload two signatory images, issue a report and certificate, and print/save each as PDF.
- Confirm school administrators and teachers can perform only actions explicitly delegated by the Master Super Admin.


## School-by-school Academic Centre authorisation (migration 0007)

The Academic Centre is **disabled for every school by default**. After deployment, run the complete migration:

`supabase/migrations/202611150007_academic_centre_school_grants_and_resources.sql`

Then:

1. Sign in as the Master Super Admin.
2. Open **Platform Management** and select the intended school.
3. In **Academic Centre access for selected school**, choose **Grant Academic Centre**.
4. Repeat only for schools that should use it. Use **Revoke Academic Centre** to remove access.
5. Delegate only the individual Academic Centre permissions each school user needs.

The Academic Centre button and its tabs are permission-aware. Learners receive learning, assessment and personal results views; teachers and school administrators see only the sections enabled by their delegated permissions; only the Master Super Admin manages the global academic catalogue and school grants. Revoking a school's grant also blocks its Academic Centre data and resource access through row-level security. Existing academic data is retained.

## Weekly learning content and optional resources

Each week is displayed as an expandable learning division. Add top-level sections and nest lessons or activities under a section to create a clear hierarchy. A title is required; the following are optional:

- Rich text / HTML content, including pasted content from Word or a web page.
- PDF, Word, Excel, PowerPoint, text, image, MP3/audio and video file uploads.
- External HTTPS resource links.
- Lesson, reading, discussion, assignment, quiz, video, audio and live-session activity types.

Uploaded weekly resources are stored in a private school-scoped bucket. Learners see only published school content and their own school's authorised global content. Supported audio and video files can play in the browser; other files open or download using short-lived signed links.


## Optional assessment authoring, scoring guides and weekly repair (migration 0009)

Apply `supabase/migrations/202611150009_optional_assessment_marking_and_weekly_repair.sql` after migrations 0006, 0007 and 0008.

### Assessment authoring

The Root Master Super Admin creates and controls the global assessment. Each learner-facing delivery method is optional; choose at least one method before saving a usable assessment:

- Write or paste a formatted question paper.
- Upload one or more PDF, Word, Excel, PowerPoint, text or CSV question documents.
- Embed a Google Form.
- Build individual questions in the LMS.
- Combine methods where required.

Individual question types are optional and may be mixed: single-choice, multiple-choice, true/false, short-answer/fill-in-the-blank and essay/extended response. Each question has its own marking method:

- **Automatic exact marking:** answer-key comparison for objective questions and short answers.
- **Automatic keyword marking:** awards configured partial marks for matching accepted keywords.
- **Automatic numerical tolerance:** compares a numerical answer with the expected value and configured tolerance.
- **Automatic rubric marking:** awards criterion points for essay or written answers using configured rubric keywords.
- **Teacher marking:** holds the response for an authorised teacher to review.

Multiple-choice questions may optionally award partial credit. The Root Master Super Admin controls global questions, scoring methods and the global marking guide. The guide may be uploaded as a document or written/pasted when creating the assessment. It is stored separately under restricted access and is not exposed to learners. Authorised school assessment staff may view the guide but cannot change the global guide or scoring overrides.

Automatic essay marking is criteria/keyword based, not AI semantic assessment. A free-form uploaded rubric document is guidance for staff; it is not automatically interpreted by the grading engine. For nuanced or open-ended answers, use teacher marking or configure explicit rubric keywords and points. Google Forms stores its own responses and scores; those scores do not automatically synchronise into the LMS gradebook.

A draft cannot be published until at least one learner-facing delivery method is configured and at least one school is assigned.

### Weekly learning repair

The Weekly learning button now displays a loading state, explicit empty states and a retry path. The global and school repair buttons call server-side, permission-checked repair functions rather than relying on browser-side table upserts. They fill missing week numbers from the term dates and copy available global week divisions into the adopted school term. Existing week rows and learning activities are preserved.

Only the Root Master Super Admin can repair the global outline. School repair requires the delegated weekly-learning permission. The functions do not delete existing content.


## Consolidated subject reports, pass-slips and certificates (migration 0010)

After migrations 0006–0009 have been applied successfully, run:

`supabase/migrations/202611150010_consolidated_learner_subject_records.sql`

This additive migration:
- Adds optional subject linkage to school assessments so graded online attempts can be associated with a curriculum subject.
- Creates learner subject registrations scoped to a school and academic term.
- Supports normal subjects, special courses, projects and school-designated programmes.
- Stores individual subject assessment results with the submitting teacher's profile, allowing multiple teachers to contribute independently.
- Applies school-scoped row-level security and preserves existing issued-document snapshots.

### School results workflow

1. Give the authorised school administrator/teacher the `manage_results` permission.
2. Open **Academic Centre → Results & records**.
3. Register every subject the learner is taking for the relevant term. For a special course or project, select its programme type and enter the exact school-approved programme name.
4. Each subject teacher can independently enter and publish that learner's assessment result. Draft results are excluded from official documents until published.
5. Generate a report or pass-slip once the learner has more than one registered subject and at least one subject has a published result. Every registered subject is printed; a subject without a published result is labelled **MISSED ASSESSMENT**.
6. A learner registered for one subject in a special course, project or school-designated programme can receive a **Certificate of Merit** for that named programme, subject to the school's configured certificate threshold.
7. The overall average is calculated from subjects with published results only. Missing subjects are never converted to zero or counted as failures.

The generated document is an immutable snapshot. Later result corrections do not silently rewrite a previously issued report, pass-slip or certificate; issue a new document after an authorised correction.

### Important distinction

The Academic Centre's subject registration records define the subjects expected on that learner's document. Register all of the learner's subjects before issuing the document. Online assessment attempts are included in the relevant subject when the school assessment has a subject association; teachers can also submit independent subject results through the Results & records workflow.
