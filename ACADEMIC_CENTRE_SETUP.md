# Academic Centre — deployment and operating guide

The Academic Centre adds global academic calendars, school adoption, nested weekly learning, online assessments, automatic grading, assignment submissions, institution grading scales, digital signatures and printable academic records.

## Deployment

1. Merge the Academic Centre pull request into `main`.
2. Wait for the Render deployment to finish.
3. In the linked Supabase project, open **SQL Editor → New query**.
4. Copy and run the complete migration:
   `supabase/migrations/202611150006_academic_terms_assessments_records.sql`
5. Reload the LMS with **Ctrl + Shift + R**.

The migration is additive. It does not remove or rewrite existing schools, accounts, lessons, learning resources or classroom data. It creates the private `academic-signatures` and `academic-submissions` Storage buckets and their tenant-scoped policies.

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
5. Create a global assessment, add its question array and select the schools that may receive it.
6. Publish the assessment after assigning at least one school.

### Question format

The global examination builder accepts a JSON array. For example:

```json
[
  {
    "question_type": "SINGLE_CHOICE",
    "prompt_html": "<p>Which particle has a negative charge?</p>",
    "options": [
      {"value": "proton", "label": "Proton"},
      {"value": "electron", "label": "Electron"},
      {"value": "neutron", "label": "Neutron"}
    ],
    "correct_answer": "electron",
    "marks": 1
  },
  {
    "question_type": "SHORT_ANSWER",
    "prompt_html": "<p>Define diffusion.</p>",
    "correct_answer": {"text": "movement of particles from high to low concentration"},
    "rubric": {
      "criteria": [
        {"points": 2, "keywords": ["high to low concentration"]}
      ]
    },
    "marks": 2
  },
  {
    "question_type": "ESSAY",
    "prompt_html": "<p>Explain two applications of diffusion.</p>",
    "marks": 5
  }
]
```

Supported question types are `SINGLE_CHOICE`, `MULTIPLE_CHOICE`, `TRUE_FALSE`, `SHORT_ANSWER` and `ESSAY`. For a multiple-choice answer, `correct_answer` is an array of option values. A school teacher may override marks and short-answer rubric criteria for that school's received examination.

### School administrator

1. Open **Academic Centre → Academic terms** and receive the published term.
2. Activate or complete the local term when appropriate.
3. Receive assigned examinations, set the school's opening and closing dates, choose its pass mark, and publish the schedule.
4. Configure the institution's grade scale, document formats and authorised signatories.
5. Upload each signatory's PNG, JPG or WebP signature image (maximum 2 MB).

### Teachers

1. Add school-specific weekly content where authorised.
2. Set a school rubric for short-answer questions. Keyword criteria are evaluated by the grading function.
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
