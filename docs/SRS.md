
# Software Requirements Specification (SRS)

- **Project:** AI-Assisted Child Development Platform
- **Team name:** GrowSync
- **Version:** Final Evaluation Review – Revision 2.2
- **Last updated:** 2026-12-21
- **Historical reviewed implementation commit:** [`392b3ba708e823ae1b7687fc96d7c46a1aa17e55`][BASELINE] (`origin/main`, fetched on 2026-12-21)
- **Historical M2 E2E evidence:** [PR #47][PR47], head `738707b67804cf2c8977b615260273c40aa843b4`; open at historical review time; test file now present in current main.
- **Subsequent integration evidence:** [PR #52][PR52] (M5 Observations), open with two successful checks and no merge conflicts in the supplied GitHub screenshot.
- **Prepared by:** Adeviye Ayata
- **Student ID:** 202328008
- **Course:** SENG 383 – Software Project III, Fall 2026

**Team members:**
- Adeviye Ayata
- Nasser Mahamat Adoum
- Hussein Thakwan Zuhair AL-SAFFAR
- Kerime Zişan Gök

---

## 1. Introduction

### 1.1 Purpose of the System

The AI-Assisted Child Development Platform is a web-based application that allows parents and specialists to manage children's schedules, tasks, observations, documents, and development statistics in one shared system. It uses role-based access control to protect child records and integrates the Gemini API to generate weekly summaries based on authorized information. AI-generated content supports human decisions but does not provide diagnoses, treatment recommendations, or automatic decisions.

This description defines the required system. It does not assert that the complete system has been delivered. At the historical reviewed implementation commit, account registration and parent-created child accounts are missing, M5 is not implemented, and M8 source components are not integrated into the supported application runtime. Section 6 distinguishes required behavior, implemented functionality, and available verification evidence. The historical baseline is supplemented by the Revision 2.2 integration update.

### 1.2 Users of the System

| User type | Description |
|---|---|
| Parent | Owns their child's records, creates child accounts, links specialists, manages schedules and tasks, and views progress and observations. |
| Specialist | A registered teacher, psychologist, doctor, special education teacher, or coach who accesses records of children they are currently linked to. |
| Child | Uses an account associated with a parent to view their own tasks and weekly schedule and mark tasks as completed. |

### 1.3 Scope

The required system scope includes eight mandatory modules:

- M1: Login and Roles
- M2: Linking Specialists
- M3: Weekly Schedule
- M4: Tasks
- M5: Specialist Entries
- M6: Documents
- M7: Weekly Statistics
- M8: Role-Based AI Summary

The application will use React with Vite, Node.js with Express, SQLite, and JWT authentication. Gemini API requests will be handled by a backend module with a mock mode for automated testing.

The application will run locally and use only synthetic data.

### 1.4 Out of Scope

The following features are excluded from the required implementation:

- Mobile applications and cloud deployment
- Email invitations and notification services
- Administrator dashboard
- Field-level and per-document permissions
- Recurring tasks and monthly calendar views
- Full observation edit history
- AI-generated diagnoses, treatments, or automatic decisions
- Docker and microservices

### 1.5 Assumptions and Design Decisions

The following decisions clarify implementation details that are not fully specified in the project assignment.

1. Parent and specialist accounts will be created through a registration form. A parent will create a child account associated with their own account.
2. A child account will belong to one parent account in the first release. The system will not support transferring ownership.
3. Development areas will be Cognitive, Language, Social-Emotional, and Motor.
4. A calendar week shall begin on Monday at 00:00 and end at the following Monday at 00:00 (exclusive), using the Europe/Istanbul timezone.
5. Tasks will be counted in weekly statistics according to their due dates. If the assigning parent or currently linked specialist changes a task's due date, the statistics for the affected weeks will be recalculated.
6. AI summaries will use authorized calendar events, tasks, task completion statuses, and specialist observations from the selected week.
7. Uploaded documents will remain accessible through M6, but their file contents will not be sent to the Gemini API.
8. The system will support PDF, PNG, and JPEG uploads with a maximum size of 10 MB per file.
9. Specialist observations shall be included in the selected week's AI summary according to their observation dates.
10. Calendar events that cross a week boundary shall be assigned to the week containing their start date and time.
11. Specialist observations will be included in both parent and specialist AI summaries because both roles are authorized to view these records. This decision requires team confirmation.

These are proposed design decisions for GrowSync and should be approved by the team before implementation.

**Confirmation status at the final review:** The eleven decisions above are retained without assuming team approval. Decision 11 explicitly requires confirmation of observation inclusion in both roles' summaries; FR-M8-12 remains a mandatory requirement while that confirmation is pending. No approval record for these decisions was verified during this review. Source code and merged pull requests do not establish team approval.

The additional OpenRouter/DeepSeek provider option in [PR #46][PR46] and the prototype's use of aggregate facts ranked by the model, with summary wording rendered locally, require an explicit team decision before they can be treated as approved changes to the Gemini and summary-input expectations. These questions do not remove the existing requirements, the M5 observation dependency, or the 15-second timeout criterion.

### 1.6 Glossary

| Term | Definition |
|---|---|
| Parent | Account holder who owns and manages a child's records. |
| Specialist | Registered professional linked to a child by a parent. |
| Child account | Account associated with a parent and restricted to the child's own tasks and schedule. |
| Development area | Category used to classify tasks and calculate statistics: Cognitive, Language, Social-Emotional, or Motor. |
| Calendar week | Monday 00:00 to the following Monday 00:00 (exclusive), Europe/Istanbul timezone. |
| Weekly completion rate | Percentage of tasks due in a selected week that are marked completed. |
| JWT | JSON Web Token used for authenticated API requests. |
| AI-generated summary | Weekly summary generated through Gemini API using authorized records. |
| Mock AI | Test mode returning controlled responses without calling Gemini API. |
| Source records | Original tasks, events, and observations used to generate an AI summary. |

---

## 2. Functional Requirements

### M1 – Login, Registration and Roles

| ID | Requirement | Priority |
|---|---|---|
| FR-M1-01 | The system shall allow registered parents and specialists to log in using an email address and password. | Must |
| FR-M1-02 | The system shall verify credentials and issue a signed JWT after successful authentication. | Must |
| FR-M1-03 | The system shall determine the user's role from the registered account rather than allowing role selection during login. | Must |
| FR-M1-04 | The system shall display role-specific screens for parents, specialists, and children. | Must |
| FR-M1-05 | The system shall reject unauthenticated requests to protected API endpoints. | Must |
| FR-M1-06 | The system shall allow new parents and specialists to register using a unique email address and password. | Must |
| FR-M1-07 | The system shall allow an authenticated parent to create a child account with a unique username and password. | Must |
| FR-M1-08 | The system shall associate each newly created child account with the parent who created it. | Must |
| FR-M1-09 | The system shall allow children to log in using their registered username and password. | Must |
| FR-M1-10 | The system shall reject registration attempts using an already registered email address or username. | Must |
| FR-M1-11 | The system shall verify child ownership before allowing a parent to read or modify child records through the API. | Must |
| FR-M1-12 | The system shall prevent children from accessing another child's records or parent- and specialist-only functions. | Must |

### M2 – Linking Specialists

| ID | Requirement | Priority |
|---|---|---|
| FR-M2-01 | The system shall allow a parent to link a registered specialist to their own child using the specialist's email address and specialist type. | Must |
| FR-M2-02 | The system shall display the specialists linked to the selected child. | Must |
| FR-M2-03 | The system shall allow a parent to unlink a specialist after confirmation. | Must |
| FR-M2-04 | The system shall reject a linking request if the email address does not belong to a registered specialist. | Must |
| FR-M2-05 | The system shall verify the current specialist-child relationship before allowing access to the child's protected records. | Must |
| FR-M2-06 | The system shall immediately reject further access to a child's records from an unlinked specialist, even when the specialist has a valid JWT. | Must |
| FR-M2-07 | The system shall prevent a parent from linking or unlinking specialists for a child they do not own. | Must |
| FR-M2-08 | The system shall prevent duplicate active links between the same specialist and child. | Should |

### M3 – Weekly Schedule

| ID | Requirement | Priority |
|---|---|---|
| FR-M3-01 | The system shall allow parents to create calendar events for their own children. | Must |
| FR-M3-02 | The system shall allow linked specialists to create calendar events for their linked children. | Must |
| FR-M3-03 | The system shall display events in a Monday-to-Sunday weekly view. | Must |
| FR-M3-04 | The system shall allow children to view only their own weekly schedule. | Must |
| FR-M3-05 | The system shall store calendar events persistently in SQLite. | Must |
| FR-M3-06 | The system shall store each event's title, start date and time, end date and time, creator, and associated child. | Must |
| FR-M3-07 | The system shall reject an event whose end time is not later than its start time. | Must |
| FR-M3-08 | The system shall allow the event creator to edit or delete an event while they remain authorized to access the child. | Should |
| FR-M3-09 | The system shall prevent unauthorized users from creating, editing, deleting, or viewing a child's events. | Must |

### M4 – Tasks

| ID | Requirement | Priority |
|---|---|---|
| FR-M4-01 | The system shall allow parents and linked specialists to assign tasks to authorized children. | Must |
| FR-M4-02 | The system shall store each task's title, description, development area, due date, assigning user, assigned child, and completion status. | Must |
| FR-M4-03 | The system shall allow children to view their own assigned tasks. | Must |
| FR-M4-04 | The system shall allow a child to mark their own task as completed. | Must |
| FR-M4-05 | The system shall display the updated task status to the assigning parent or specialist. | Must |
| FR-M4-06 | The system shall reject task creation requests from specialists who are not linked to the selected child. | Must |
| FR-M4-07 | The system shall restrict the development area field to Cognitive, Language, Social-Emotional, or Motor. | Must |
| FR-M4-08 | The system shall initially save newly assigned tasks with a pending status. | Must |
| FR-M4-09 | The system shall prevent a child from modifying another child's task or changing task assignment details. | Must |
| FR-M4-10 | The system shall allow authorized assigners to view tasks they created and their completion statuses. | Must |
| FR-M4-11 | The system shall allow the assigning parent or currently linked specialist to update the due date of a task they created. | Should |

### M5 – Specialist Entries

| ID | Requirement | Priority |
|---|---|---|
| FR-M5-01 | The system shall allow linked specialists to create dated observations for their linked children. | Must |
| FR-M5-02 | The system shall store each observation's date, content, author, and associated child. | Must |
| FR-M5-03 | The system shall allow the authoring specialist to edit their observation while the specialist remains linked to the child. | Must |
| FR-M5-04 | The system shall display an "edited" label when an observation has been modified. | Must |
| FR-M5-05 | The system shall prevent children from viewing specialist observations. | Must |
| FR-M5-06 | The system shall allow the owning parent and currently linked specialists to view the child's observations. | Must |
| FR-M5-07 | The system shall prevent an unlinked specialist from viewing or modifying the child's observations. | Must |

### M6 – Documents

| ID | Requirement | Priority |
|---|---|---|
| FR-M6-01 | The system shall allow the owning parent and linked specialists to upload PDF, PNG, or JPEG documents associated with a child. | Must |
| FR-M6-02 | The system shall store document metadata including file name, type, uploader, upload date, and associated child. | Must |
| FR-M6-03 | The system shall display a list of documents to the owning parent and currently linked specialists. | Must |
| FR-M6-04 | The system shall allow authorized users to view and download uploaded documents. | Must |
| FR-M6-05 | The system shall reject unsupported file types and files larger than 10 MB. | Must |
| FR-M6-06 | The system shall prevent children and unlinked specialists from uploading, viewing, listing, or downloading documents. | Must |
| FR-M6-07 | The system shall validate uploaded file content and type on the backend rather than trusting the file extension alone. | Must |

### M7 – Weekly Statistics

| ID | Requirement | Priority |
|---|---|---|
| FR-M7-01 | The system shall calculate the total task completion rate for a selected calendar week. | Must |
| FR-M7-02 | The system shall calculate completion rates separately for Cognitive, Language, Social-Emotional, and Motor tasks. | Must |
| FR-M7-03 | The system shall calculate each completion rate as completed tasks divided by total tasks due in the selected week, multiplied by 100. | Must |
| FR-M7-04 | The system shall display weekly statistics to the owning parent and currently linked specialists. | Must |
| FR-M7-05 | The system shall use the task due date to determine which week includes the task. | Must |
| FR-M7-06 | The system shall use Monday 00:00 through the following Monday 00:00, excluding the end boundary, in the Europe/Istanbul timezone to identify a calendar week. | Must |
| FR-M7-07 | The system shall display "No tasks" instead of a percentage when no tasks exist for the selected week or development area. | Must |
| FR-M7-08 | The system shall update completion statistics after a task's completion status changes. | Must |
| FR-M7-09 | The system shall recalculate weekly statistics for the affected weeks when an authorized user changes a task's due date. | Must |

### M8 – Role-Based AI Summary

| ID | Requirement | Priority |
|---|---|---|
| FR-M8-01 | The system shall allow the owning parent and currently linked specialists to request AI-generated summaries for a selected week. | Must |
| FR-M8-02 | The system shall use separate Gemini API prompts for parents and specialists. | Must |
| FR-M8-03 | The system shall include only records that the requesting user is authorized to access. | Must |
| FR-M8-04 | The system shall clearly display the label "AI-generated" on every summary. | Must |
| FR-M8-05 | The system shall display references to the source records used to generate the summary. | Must |
| FR-M8-06 | The system shall include instructions in both AI prompts prohibiting diagnoses, treatment recommendations, and automatic decisions. | Must |
| FR-M8-07 | The system shall display the fixed disclaimer "This AI-generated summary is informational and does not replace professional judgment." with each summary. | Must |
| FR-M8-08 | The system shall send Gemini API requests through a single backend module without exposing the API key to the frontend. | Must |
| FR-M8-09 | The system shall provide a mock AI mode for deterministic automated tests and CI without external API calls. | Must |
| FR-M8-10 | The system shall display an error message if the Gemini API fails or exceeds the configured timeout. | Must |
| FR-M8-11 | The system shall include tasks, completion statuses, calendar events, and specialist observations from the selected week in the summary input. | Must |
| FR-M8-12 | The system shall include specialist observations in both parent and specialist summaries because both roles are authorized to view these records. | Must |
| FR-M8-13 | The system shall exclude uploaded document contents and records outside the selected week from AI requests. | Must |
| FR-M8-14 | The system shall reject AI summary requests from children, unrelated parents, and unlinked specialists. | Must |
| FR-M8-15 | The system shall use mock tests with prohibited-content examples to verify that generated summaries do not present diagnoses, treatment recommendations, or automatic decisions. | Must |
| FR-M8-16 | The system shall display a feedback option allowing authorized users to mark an AI summary as helpful or incorrect. | Should |
| FR-M8-17 | The system shall select specialist observations for AI summaries according to their observation dates within the selected week. | Must |
| FR-M8-18 | The system shall select calendar events for AI summaries according to their start date and time within the selected week, including events that end in the following week. | Must |

---

## 3. Non-Functional Requirements

| ID | Category | Requirement |
|---|---|---|
| NFR-01 | Performance | At least 95% of task-list and weekly-schedule API requests shall complete within 2 seconds during a local test of 100 requests using the seeded database. |
| NFR-02 | Security | All passwords shall be stored as salted, one-way hashes. Protected API endpoints shall verify authentication, role-based authorization, parent ownership, and active specialist-child relationships where applicable. |
| NFR-03 | Data Privacy | The system shall use only synthetic data for development, testing, demonstrations, and AI requests. No real personal data shall be used or transmitted to external AI services. |
| NFR-04 | Reliability | Successfully saved tasks, observations, and calendar events shall remain available after the application restarts. |
| NFR-05 | Testability | Automated tests shall achieve at least 40% branch coverage for v0.2 and 60% branch coverage for v1.0. |
| NFR-06 | AI Timeout | The backend shall stop waiting for a Gemini API response after 15 seconds and return a controlled error response without exposing internal credentials. |
| NFR-07 | JWT Security | Authentication tokens shall expire no later than 60 minutes after issuance, and expired tokens shall be rejected by protected endpoints. |
| NFR-08 | Browser Compatibility | Core login, schedule, task, and document functions should operate in the latest stable versions of Chrome, Firefox, and Safari. |
| NFR-09 | Child Usability | A child should be able to open their task list and mark a pending task as completed in no more than three actions after login. |

---

## 4. Critical Flows and Acceptance Criteria

### Flow 1 – Parent Links and Unlinks a Specialist

**Related requirements:** FR-M1-01, FR-M1-02, FR-M1-11, FR-M2-01, FR-M2-02, FR-M2-03, FR-M2-04, FR-M2-05, FR-M2-06, FR-M2-07, FR-M2-08

**Acceptance status (2026-12-21):** The main implementation has successful backend evidence for linking, listing, duplicate rejection, ownership, and access revocation. The browser lifecycle, including unlink confirmation and cancellation and revocation with the same authenticated session, passed locally and in CI in open [PR #47][PR47]. Its E2E test is now present in main at `d0fc38b`. Unregistered-specialist and unrelated-parent rejection are covered by backend tests, rather than by the new browser test. Verification of protected records is limited to the implemented modules; M5 and M8 gaps remain as recorded in Section 6.

**Scenario 1: Successful Specialist Linking**

- **Given** a parent is authenticated, owns the selected child, and the specialist is registered,
- **When** the parent enters the specialist's email address, selects the specialist type, and confirms the action,
- **Then** the system shall create the relationship and display the specialist in the linked specialists list.

**Scenario 2: Unregistered Specialist**

- **Given** a parent is authenticated and owns the selected child,
- **When** the parent enters an email address that does not belong to a registered specialist,
- **Then** the system shall reject the request, display an error, and create no relationship.

**Scenario 3: Access Revocation**

- **Given** a specialist is linked to a child and holds a valid JWT,
- **When** the owning parent unlinks the specialist,
- **Then** all subsequent API requests from that specialist for the child's protected records shall be rejected.

**Scenario 4: Unauthorized Parent**

- **Given** a parent does not own the selected child,
- **When** that parent attempts to link or unlink a specialist,
- **Then** the system shall reject the request without modifying any relationship.

**Scenario 5: Duplicate Specialist Link**

- **Given** a specialist is already linked to a child,
- **When** the owning parent attempts to link the same specialist again,
- **Then** the system shall reject the duplicate request and preserve the existing relationship.

**Scenario 6: Cancel Specialist Unlinking**

- **Given** a registered specialist is linked to the selected child and the owning parent has opened the unlink confirmation,
- **When** the parent cancels the confirmation,
- **Then** the relationship shall remain unchanged, the specialist shall remain in the linked specialists list, and the specialist shall retain access to the child's authorized records.

### Flow 2 – Specialist Assigns a Task and Child Completes It

**Related requirements:** FR-M1-12, FR-M2-05, FR-M4-01, FR-M4-02, FR-M4-03, FR-M4-04, FR-M4-05, FR-M4-06, FR-M4-07, FR-M4-08, FR-M4-09, FR-M4-10, FR-M4-11, FR-M7-09

**Acceptance status (2026-12-21):** Task assignment, child-only completion, assigner retrieval of the updated status, and authorized due-date changes are implemented and covered by successful backend tests. Statistics tests verify the effect of completion and due-date changes. The complete specialist-to-child-to-assigner browser flow has not been evidenced; full end-to-end acceptance remains pending.

**Scenario 1: Successful Task Assignment**

- **Given** a specialist is authenticated and linked to the selected child,
- **When** the specialist enters a task title, description, one of the four development areas, and a due date,
- **Then** the system shall create the task with a pending status and display it in the child's task list.

**Scenario 2: Task Completion**

- **Given** a child is authenticated and has a pending task,
- **When** the child marks the task as completed,
- **Then** the system shall update the task status and display the completed status to the assigning specialist.

**Scenario 3: Unauthorized Task Assignment**

- **Given** a specialist is not linked to the selected child,
- **When** the specialist attempts to assign a task,
- **Then** the system shall reject the request and shall not create the task.

**Scenario 4: Invalid Development Area**

- **Given** an authorized specialist is creating a task,
- **When** the specialist submits a development area outside the four supported values,
- **Then** the system shall reject the task and display a validation error.

**Scenario 5: Unauthorized Task Completion**

- **Given** a child is authenticated and a task belongs to another child,
- **When** the authenticated child attempts to mark that task as completed,
- **Then** the system shall reject the request and leave the task's completion status unchanged.

**Scenario 6: Task Due Date Update**

- **Given** an authorized parent or currently linked specialist has assigned a task,
- **When** the assigning user changes the task's due date,
- **Then** the system shall update the due date and recalculate the statistics for the affected weeks.

### Flow 3 – Role-Based AI Weekly Summary

**Related requirements:** FR-M1-11, FR-M2-05, FR-M7-05, FR-M7-06, FR-M8-01, FR-M8-02, FR-M8-03, FR-M8-04, FR-M8-05, FR-M8-06, FR-M8-07, FR-M8-08, FR-M8-09, FR-M8-10, FR-M8-11, FR-M8-12, FR-M8-13, FR-M8-14, FR-M8-15, FR-M8-17, FR-M8-18

**Acceptance status (2026-12-21):** Not accepted. M8 prototype sources were merged in [PR #46][PR46], but the real backend and frontend do not expose the summary workflow. The root-level M8 tests are outside the active CI commands, and real M5 observation input is unavailable. Provider, timeout, safety, source-navigation, and complete browser acceptance evidence remain outstanding.

**Scenario 1: Successful AI Summary**

- **Given** an authenticated parent owns the selected child or an authenticated specialist is linked to that child, and the selected week contains records,
- **When** the user requests an AI weekly summary,
- **Then** the system shall use the correct role-specific prompt and authorized weekly records, display an "AI-generated" summary, show the disclaimer, and provide references to its source records.

**Scenario 2: Unauthorized AI Request**

- **Given** a specialist is not linked to the selected child,
- **When** the specialist requests an AI summary,
- **Then** the system shall reject the request before sending any child records to Gemini API.

**Scenario 3: AI Service Timeout**

- **Given** the Gemini API does not respond within 15 seconds,
- **When** an authorized user requests a summary,
- **Then** the system shall return a controlled timeout error and keep all non-AI features accessible.

**Scenario 4: Restricted AI Content**

- **Given** mock AI testing is enabled,
- **When** a mock response contains a diagnosis, treatment recommendation, or automatic decision,
- **Then** the system shall reject or replace the prohibited response with a safe error message rather than display it as an approved summary.

### Critical Flow Summary

| Flow | Related requirements | Acceptance criteria |
|---|---|---|
| Flow 1: Specialist Linking | FR-M1-01, FR-M1-02, FR-M1-11, FR-M2-01 to FR-M2-08 | **Given** an authenticated parent owns a child, **When** the parent links and later unlinks a registered specialist, **Then** the relationship shall be updated and the unlinked specialist shall lose access. |
| Flow 2: Task Assignment and Completion | FR-M1-12, FR-M2-05, FR-M4-01 to FR-M4-11, FR-M7-09 | **Given** a linked specialist assigns a valid task, **When** the child completes it, **Then** the task status shall update and the assigner shall see the result. |
| Flow 3: AI Weekly Summary | FR-M1-11, FR-M2-05, FR-M7-05 to FR-M7-06, FR-M8-01 to FR-M8-15, FR-M8-17 to FR-M8-18 | **Given** an authorized user selects a week, **When** a summary is requested, **Then** the system shall use only authorized records and display a labelled, source-linked summary or a controlled error. |

---

## 5. Use Case Diagram (Optional)

The diagram represents the required system scope, including use cases that are not yet implemented. It is not evidence of implementation or acceptance. The authorization statements below describe the required policy; Section 6 records the implemented and verified scope.

```mermaid
flowchart LR
    Parent[Parent]
    Specialist[Specialist]
    Child[Child]

    Register([Register account])
    CreateChild([Create child account])
    Login([Log in])
    Links([Link or unlink specialist])
    ViewSchedule([View weekly schedule])
    ManageSchedule([Create calendar events])
    EditEvents([Edit or delete own events])
    AssignTasks([Assign tasks])
    ViewAssignedTasks([View assigned tasks and completion status])
    UpdateDueDate([Update own assigned task due date])
    ViewOwnTasks([View own tasks])
    CompleteTasks([Complete own tasks])
    Observations([Create or edit own observations])
    ViewObservations([View specialist observations])
    Documents([Upload, list, view or download documents])
    Statistics([View weekly statistics])
    Summary([Request AI weekly summary])

    Parent --> Register
    Specialist --> Register
    Parent --> Login
    Specialist --> Login
    Child --> Login

    Parent --> CreateChild
    Parent --> Links
    Parent --> ViewSchedule
    Parent --> ManageSchedule
    Parent --> EditEvents
    Parent --> AssignTasks
    Parent --> ViewAssignedTasks
    Parent --> UpdateDueDate
    Parent --> ViewObservations
    Parent --> Documents
    Parent --> Statistics
    Parent --> Summary

    Specialist --> ViewSchedule
    Specialist --> ManageSchedule
    Specialist --> EditEvents
    Specialist --> AssignTasks
    Specialist --> ViewAssignedTasks
    Specialist --> UpdateDueDate
    Specialist --> Observations
    Specialist --> ViewObservations
    Specialist --> Documents
    Specialist --> Statistics
    Specialist --> Summary

    Child --> ViewSchedule
    Child --> ViewOwnTasks
    Child --> CompleteTasks
```

All child-related operations are subject to role-based authorization,
parent ownership, and active specialist-child relationships.
Children can access only their own tasks and weekly schedule.

---

## 6. Requirements Verification Status

### 6.1 Review Baseline and Evidence

**Revision 2.2 update — 2026-12-21:** Current main is `d0fc38b`; M2 E2E is present in main, and M8 backend and frontend routes are mounted. M5 is implemented on PR #52 at `c655d09`, not yet merged in the supplied evidence. Reported local integration results: 226 backend and 10 Playwright tests passed. Test declarations were reviewed from Git output; individual assertions and execution logs were not independently inspected. PR #52 had two successful checks and pending review. Coverage and final release sign-off remain unverified.

The historical Revision 2.1 review recorded the implementation at [main commit `392b3ba`][BASELINE] and the status of [PR #47][PR47] on 2026-12-21. A fetch on that date confirmed this commit as the latest `origin/main`. At that historical review PR #47 was open and unmerged, with a review requested from NasserN11. Its head is `738707b`; its successful CI checks do not establish that the test has been merged into main.

The main implementation includes M4 from [PR #33][PR33], M2 integration from [PR #35][PR35], M3 test isolation from [PR #37][PR37], Playwright setup from [PR #44][PR44], M7 from [PR #45][PR45], and the root-level M8 source additions from [PR #46][PR46]. Main and PR #47 have identical tracked `backend/`, `frontend/`, existing login/document E2E tests, and E2E configuration at these reviewed commits. PR #47 adds only `e2e/tests/specialists.spec.js`.

The CI rows below were checked against actual job logs. The local rows record the final successful executions from the preceding M2 verification session on the PR branch; they were not rerun during this documentation update. No new application tests, servers, or external AI requests were started for this update.

| Evidence | Reviewed revision | Actual result | Scope and source |
|---|---|---|---|
| MAIN-CI-B | Main `392b3ba` | 6 suites; 118 passed, 0 failed | [Backend job log][MAIN-B]: auth, specialist-link, schedule, tasks, documents, and stats. |
| MAIN-CI-E | Main `392b3ba` | 6 passed, 0 failed | [Playwright job log][MAIN-E]: three login tests and three document tests. |
| PR47-CI-B | PR #47, head `738707b` | 6 suites; 118 passed, 0 failed | [Backend job log][PR47-B] for the open PR check. |
| PR47-CI-E | PR #47, head `738707b` | 7 passed, 0 failed | [Playwright job log][PR47-E], including the new specialist lifecycle test. |
| LOCAL-M2-B | PR branch `738707b` | 13 passed, 0 failed | `npx jest tests/specialist-link.test.js --runInBand` from `backend`. |
| LOCAL-M2-E | PR branch `738707b` | 3 passed, 0 failed | `npx playwright test tests/specialists.spec.js --repeat-each=3 --retries=0 --reporter=line` from `e2e`. |
| LOCAL-ALL-E | PR branch `738707b` | 7 passed, 0 failed | `npx playwright test --retries=0 --reporter=line` from `e2e`. |

The PR #47 test is one lifecycle test with seven steps; the repeated result is three executions of that single test. It uses separate parent and specialist browser contexts, links `specialist2@example.com`, preserves the seeded `specialist1@example.com` relationship, and restores the initial link list. The same specialist JWT receives schedule responses of 403 before linking, 200 after linking, and 403 after unlinking, while `/api/me` still returns 200. Its new browser coverage is FR-M2-01/02/03/05/06/08 and the viewing aspect of FR-M3-09. FR-M2-04/07 retain backend evidence only. See the [test at the PR head][PR47-TEST].

The recorded local E2E runs used the temporary database configured in [the E2E configuration][E2E-CONFIG], disabled existing-server reuse through `CI=true`, and left the normal development database unchanged, as checked by its SHA-256 digest. The default local configuration can reuse existing servers; future runs must verify database isolation before execution. The [active workflow][CI-CONFIG] runs scoped backend and E2E commands. It does not execute the root-level M8 tests, collect branch coverage, or run a frontend production build. Successful CI therefore supports only the tests it actually discovered.

### 6.2 Module Implementation Summary

| Module | Implementation and verification status |
|---|---|
| M1 – Login and Roles | Login, authentication, and role-based access for existing routes are implemented and tested. Parent/specialist registration, parent-created child accounts, and duplicate registration handling are not implemented. Child login uses a seeded email rather than the required username. |
| M2 – Linking Specialists | API and frontend behavior are implemented. The 13 M2 backend tests passed locally and are included in successful main CI. Confirmation, cancellation, list persistence, duplicate rejection, and same-session revocation passed in PR #47; that browser test is now present in main at `d0fc38b`. |
| M3 – Weekly Schedule | Implemented in main, with successful backend tests for authorization, validation, creator-only changes, SQLite records, week boundaries, and revocation. Dedicated calendar CRUD and complete weekly-view browser verification remain pending. |
| M4 – Tasks | Implemented in main, with backend evidence for assignment, pending status, child-only completion, assigner retrieval, authorization, and due-date changes. The complete multi-role browser acceptance flow remains unverified. |
| M5 – Specialist Entries | Absent at the historical baseline; subsequently implemented on the branch in [PR #52][PR52] according to project-session reports. Two PR checks passed; merge and requirement-level evidence review remain pending. |
| M6 – Documents | Core API and browser flows are implemented and verified. Complete metadata assertions, JPEG HTTP/UI upload, and browser preview checks remain incomplete. File-type validation checks content signatures; it does not establish full document-parser validation. |
| M7 – Weekly Statistics | Calculations, authorization components, and recalculation after task changes are verified. The real route mounting and parent/specialist UI require dedicated integration/browser verification; the stats tests use a separate test application. |
| M8 – Role-Based AI Summary | Backend and frontend routes are mounted in current main (`d0fc38b`); backend and frontend test files exist. Complete AI acceptance and real M5 input integration remain unverified. |

At the historical baseline, M8's integration gap was visible in the actual [backend entry and routes][AUTH] and [frontend route list][ROUTES], which contain no AI summary route. The alternative [root app][M8-APP] expects `./routes/aiSummary`, while the added router is at the root as `aiSummary.js`. Other root sources also expect missing runtime-relative dependencies. The root `package.json` declares ES modules while the root backend sources use CommonJS. The new `weekDateBounds` helper exists only in the root copy, not in `backend/weekUtils.js`. These source additions cannot be treated as a working alternative launch path.

### 6.3 Functional Requirement Traceability

All 81 functional requirements in Section 2 remain unchanged. Evidence links identify sources at the reviewed main commit unless they explicitly identify PR #47. Status codes are used to keep the matrix concise.

| Code | Classification | Interpretation |
|---|---|---|
| IV | Implemented and verified | The stated behavior has implementation and direct test evidence in the scope named in the row. This does not imply exhaustive browser or system-wide coverage. |
| IU | Implemented but not fully verified | Implementation is present, but the complete stated behavior or acceptance evidence remains incomplete. |
| PI | Partially implemented | Only part of the required behavior, or disconnected prototype components, is present. |
| NI | Not implemented | The required application feature is absent from the reviewed runtime. |
| TC | Requires team confirmation | An operational fact or approval cannot be established from the reviewed code and evidence alone. |

IV classifications for M1/M2 authorization refer to the historical tested resources. M5 evidence is scoped to PR #52; M8 runtime mounting is confirmed on current main but complete requirement-level verification is pending.

#### M1 – Login, Registration and Roles

| Requirement | Status | Implementation and evidence; remaining limitation |
|---|---|---|
| FR-M1-01 | IV | Email/password login in [AUTH]; parent/specialist assertions in [AUTH-T] and prior browser runs; MAIN-CI-B/E. |
| FR-M1-02 | IV | bcrypt comparison and signed JWT in [AUTH]; valid/invalid credentials and token checks in [AUTH-T]; MAIN-CI-B. |
| FR-M1-03 | IV | Role comes from the stored user in [AUTH]; no login role selector; role assertions in [AUTH-T]. |
| FR-M1-04 | IV | Existing role menus and route guards in [LAYOUT]/[ROUTES]; parent/child menu restrictions in [LOGIN-E2E]; MAIN-CI-E. |
| FR-M1-05 | IV | Authentication on existing protected routes in [AUTH]/[ACCESS]; missing-token tests across the MAIN-CI-B suites. |
| FR-M1-06 | NI | Registration API and form absent from [AUTH]/[ROUTES]; seeded accounts do not provide registration. |
| FR-M1-07 | NI | No parent-created child account endpoint or UI; [CHILDREN] is GET-only and [ROUTES] has no creation page. |
| FR-M1-08 | NI | No new-child creation/linking workflow; [SEED] creates demo relationships only. |
| FR-M1-09 | PI | Seeded child email login works in [LOGIN-E2E]; [AUTH]/[SEED] provide no username field or username login. |
| FR-M1-10 | NI | No registration duplicate handling; [SEED] has no UNIQUE email constraint or username column. |
| FR-M1-11 | IV | Ownership in [ACCESS]/[EVENT-SVC]/[LINK-API]; negative owner tests in [LINK-T]/[TASK-T]/[DOC-T]; MAIN-CI-B. |
| FR-M1-12 | IV | Child scope in [EVENT-SVC]/[TASK-API] and role guards; isolation tests in [EVENT-T]/[TASK-T]/[DOC-T]/[LOGIN-E2E]. |

#### M2 – Linking Specialists

| Requirement | Status | Implementation and evidence; remaining limitation |
|---|---|---|
| FR-M2-01 | IV | Owner-controlled email/type link in [LINK-API]/[LINK-UI]; 201 assertions in [LINK-T]; PR47-CI-E and LOCAL-M2-E. |
| FR-M2-02 | IV | Child-scoped list in [LINK-API]/[LINK-UI]; [LINK-T] and reload/persisted-list checks in [PR47-TEST]. |
| FR-M2-03 | IV | Native confirmation/cancellation in [LINK-UI], owner DELETE in [LINK-API]; backend tests and successful [PR47-TEST], now present in main. |
| FR-M2-04 | IV | Registered specialist lookup and 404 rejection in [LINK-API]/[LINK-T]; MAIN-CI-B. No new PR #47 browser case. |
| FR-M2-05 | IV | Current relationship in [EVENT-SVC]/[ACCESS]; implemented-resource authorization tests and 403-to-200 checks in [PR47-TEST]. |
| FR-M2-06 | IV | Same-JWT revocation in [LINK-T]/[EVENT-T]/[TASK-T]/[DOC-T]/[STATS-T]; schedule 403 with authenticated 200 in [PR47-TEST]. |
| FR-M2-07 | IV | Ownership checks and unrelated-parent rejection in [LINK-API]/[LINK-T]; MAIN-CI-B. No new PR #47 browser case. |
| FR-M2-08 | IV | Unique child/specialist pair and 409 in [LINK-API]/[LINK-T]; unchanged persisted list after duplicate in [PR47-TEST]. |

#### M3 – Weekly Schedule

| Requirement | Status | Implementation and evidence; remaining limitation |
|---|---|---|
| FR-M3-01 | IV | Parent event POST in [EVENT-API]; successful parent creation in [EVENT-T]; MAIN-CI-B. |
| FR-M3-02 | IV | Active-link POST authorization in [EVENT-SVC]; linked-specialist CRUD in [EVENT-T]; MAIN-CI-B. |
| FR-M3-03 | IU | Monday calculation and seven-day rendering in [EVENT-UI]; API week limits tested in [EVENT-T], complete browser view unverified. |
| FR-M3-04 | IV | Child=self access in [EVENT-SVC]; own/other-child and read-only assertions in [EVENT-T]. |
| FR-M3-05 | IV | SQLite writes in [EVENT-REPO]; [EVENT-T] reads a saved event through another DB connection. Full restart evidence is separate. |
| FR-M3-06 | IV | Stored event fields in [EVENT-REPO]; create/list/update assertions in [EVENT-T]. |
| FR-M3-07 | IV | End-after-start validation in [EVENT-SVC]; invalid dates and time-order tests in [EVENT-T]. |
| FR-M3-08 | IV | Creator and continued-access conditions in [EVENT-REPO]; edit/delete and revoked-creator tests in [EVENT-T]. |
| FR-M3-09 | IV | Authentication and child authorization in [EVENT-API]; denied GET/POST/PATCH/DELETE in [EVENT-T]. PR #47 adds browser viewing evidence. |

#### M4 – Tasks

| Requirement | Status | Implementation and evidence; remaining limitation |
|---|---|---|
| FR-M4-01 | IV | Parent/specialist creation in [TASK-API]; both actors tested in [TASK-T]; MAIN-CI-B. |
| FR-M4-02 | IV | Task schema in [SEED] and stored fields in [TASK-API]; creation/list assertions in [TASK-T]. |
| FR-M4-03 | IV | Own-child task scope in [ACCESS]/[TASK-API]; own/other-child list tests in [TASK-T]. |
| FR-M4-04 | IV | Child-only done transition in [TASK-API]; completion and assigner retrieval test in [TASK-T]. Browser flow remains pending. |
| FR-M4-05 | IU | Updated status returned to the assigner in [TASK-T] and rendered by [TASK-UI]; two-session browser visibility unverified. |
| FR-M4-06 | IV | Active-link checks in [ACCESS]; unlinked creation/list denial and no-write assertions in [TASK-T]. |
| FR-M4-07 | IV | Four allowed areas in [TASK-API]/[SEED]; invalid-area rejection in [TASK-T]. |
| FR-M4-08 | IV | Pending status enforced on insert in [TASK-API]; initial status/completion assertions in [TASK-T]. |
| FR-M4-09 | IV | Child/task matching and permitted-field checks in [TASK-API]; other-child and assignment-field rejection in [TASK-T]. |
| FR-M4-10 | IV | Authorized task/status retrieval in [TASK-API]; assigner sees completed task in [TASK-T]; complete browser flow pending. |
| FR-M4-11 | IV | Assigner-only due-date PATCH in [TASK-API]/[TASK-T]; affected-week recalculation tested in [STATS-T]. |

#### M5 – Specialist Entries

M5 was NI at the historical baseline. The current PR #52 classifications below are IU: implementation and relevant test declarations are present, with successful suite results reported, but individual assertions and execution logs were not independently reviewed. Main merge remains pending.

| Requirement | Status | Implementation and evidence; remaining limitation |
|---|---|---|
| FR-M5-01 | IU | PR #52 (`c655d09`): Linked specialist dated creation: backend test line 133; browser lifecycle line 102. See [M5-B] and [M5-E]. |
| FR-M5-02 | IU | PR #52 (`c655d09`): Server-owned identity/timestamps and persisted observation: backend lines 133, 156, 417; schema/repository present. See [M5-B] and [M5-E]. |
| FR-M5-03 | IU | PR #52 (`c655d09`): Author editing and other-specialist denial: backend lines 186, 204, 255; browser line 102. See [M5-B] and [M5-E]. |
| FR-M5-04 | IU | PR #52 (`c655d09`): Edited state visible to parent: backend line 186; browser lifecycle line 102; exact UI assertion not independently inspected. See [M5-B] and [M5-E]. |
| FR-M5-05 | IU | PR #52 (`c655d09`): Child denial: browser line 145. See [M5-B] and [M5-E]. |
| FR-M5-06 | IU | PR #52 (`c655d09`): Owner and linked specialist list/read: backend lines 125, 156, 212; browser line 102. See [M5-B] and [M5-E]. |
| FR-M5-07 | IU | PR #52 (`c655d09`): Same-JWT revocation and record preservation: backend lines 255, 452; browser lines 145, 198. See [M5-B] and [M5-E]. |

#### M6 – Documents

| Requirement | Status | Implementation and evidence; remaining limitation |
|---|---|---|
| FR-M6-01 | IV | PDF/PNG/JPEG detection in [DOC-SVC]; parent PDF/specialist PNG upload in [DOC-T], PDF browser flow in [DOC-E2E]. JPEG HTTP/UI case remains untested. |
| FR-M6-02 | IU | Required metadata stored by [DOC-API]; [DOC-T] checks selected fields, but complete metadata assertions are missing. |
| FR-M6-03 | IV | Child-scoped owner/specialist list in [DOC-API]/[DOC-T]; both-role browser listing in [DOC-E2E]. |
| FR-M6-04 | IV | Download/view headers and byte equality in [DOC-T]; browser download byte equality in [DOC-E2E]. Browser preview remains unverified. |
| FR-M6-05 | IV | Type/size limits in [DOC-SVC]/[DOC-API]; unsupported type and over-10-MB rejection with no saved record/file in [DOC-T]. |
| FR-M6-06 | IV | Role/current-link checks in [ACCESS]/[DOC-API]; list/upload/download and revoked-address denial in [DOC-T]. |
| FR-M6-07 | IV | Signature-based checks in [DOC-SVC]; renamed-text rejection in [DOC-T]/[DOC-E2E], verified response MIME in [DOC-T]. |

#### M7 – Weekly Statistics

| Requirement | Status | Implementation and evidence; remaining limitation |
|---|---|---|
| FR-M7-01 | IV | Selected-week totals in [STATS-SVC]; 3/5 = 60% assertion in [STATS-T]; MAIN-CI-B. |
| FR-M7-02 | IV | Fixed four areas in [STATS-SVC]; grouped/empty-area assertions in [STATS-T]. |
| FR-M7-03 | IV | Completion formula and whole-percent rounding in [STATS-SVC]; numerical tests in [STATS-T]. |
| FR-M7-04 | IU | Owner/specialist access tested in [STATS-T]; real mount and role-protected [STATS-UI] lack dedicated integration/browser evidence. |
| FR-M7-05 | IV | Due-date selection in [STATS-SVC]; Monday/Sunday/next-Monday tests in [STATS-T]. |
| FR-M7-06 | IV | Istanbul week calculation in [WEEK], Monday validation in [STATS-API]; date-boundary/current-week tests in [STATS-T]. |
| FR-M7-07 | IU | Empty rate is null in [STATS-T]; exact "No tasks" rendering in [STATS-PANEL] lacks browser verification. |
| FR-M7-08 | IV | [STATS-T] completes a task through the task API and verifies changed statistics on subsequent retrieval. |
| FR-M7-09 | IV | [STATS-T] changes the due date through the task API and verifies both affected weeks. |

The stats tests construct a separate Express application for the statistics router. They verify its calculation and authorization components, rather than exercising the production mount in `backend/app.js`. Task/status and statistics changes are observed on subsequent retrieval; no real-time cross-session refresh has been verified or claimed.

#### M8 – Role-Based AI Summary

Current main mounts the AI router in backend/app.js:75 and the frontend route in frontend/src/App.jsx:28. AI test files exist. The PI classifications are retained conservatively pending requirement-level review; the following row descriptions are historical prototype findings, not current missing-route claims. Real M5 input integration remains outstanding in the reported evidence.

| Requirement | Status | Prototype evidence and missing runtime/verification |
|---|---|---|
| FR-M8-01 | PI | Child/week request sources in [M8-ROUTE]/[M8-UI]; no real backend/frontend route integration. |
| FR-M8-02 | PI | Separate role prompts in [M8-POLICY] and Gemini transport in [M8-PROVIDER]; no integrated verification; alternate-provider approval pending. |
| FR-M8-03 | PI | Scoped inputs and repeated relationship checks in [M8-SVC]/[M8-WEEKLY]; root [M8-T] is outside active CI. |
| FR-M8-04 | PI | Label in [M8-POLICY]/[M8-UI]; unavailable in the supported application runtime. |
| FR-M8-05 | PI | Source references in [M8-WEEKLY]/[M8-UI]; navigation changes are disconnected from real task/schedule pages. |
| FR-M8-06 | PI | Both prompts prohibit diagnoses, treatment recommendations, and automatic decisions in [M8-POLICY]; runtime verification missing. |
| FR-M8-07 | PI | Exact fixed disclaimer in [M8-POLICY]/[M8-UI]; no integrated display evidence. |
| FR-M8-08 | PI | Central server-side Gemini adapter and key header in [M8-PROVIDER]; runtime/env integration missing; fake-transport test only in [M8-T]. |
| FR-M8-09 | PI | Deterministic default mock in [M8-WEEKLY]; root mock tests in [M8-T] are outside active CI. |
| FR-M8-10 | PI | Controlled error and retry sources in [M8-WEEKLY]/[M8-UI]; fake-timeout test in [M8-T] has no active CI/runtime evidence. |
| FR-M8-11 | PI | Tasks/status/events selection in [M8-SVC]; optional observation adapter in [M8-WEEKLY], with no actual M5 reader. |
| FR-M8-12 | PI | Both-role synthetic adapter examples in [M8-T]; actual observations absent and decision 11 still requires team confirmation. |
| FR-M8-13 | PI | Weekly filters and aggregate-only provider payload in [M8-SVC]/[M8-WEEKLY]; disconnected integration; real M5 input missing. |
| FR-M8-14 | PI | Role/relationship checks in [M8-SVC], synthetic negative tests in [M8-T]; nonexistent runtime endpoint is not authorization proof. |
| FR-M8-15 | PI | Bounded output schema in [M8-WEEKLY]; [M8-T] lacks the complete required mock-mode diagnosis/treatment/automatic-decision examples and is outside CI. |
| FR-M8-16 | PI | Feedback route/UI and synthetic tests in [M8-ROUTE]/[M8-UI]/[M8-T]; runtime integration missing. |
| FR-M8-17 | PI | Child/observation-date filtering in [M8-WEEKLY] and synthetic boundaries in [M8-T]; actual M5 integration missing. |
| FR-M8-18 | PI | Start-time selection in [M8-SVC] and boundary examples in [M8-INPUT-T]; root service/test integration missing. |

### 6.4 Non-Functional Requirement Traceability

All nine non-functional requirements and their measurable thresholds in Section 3 remain unchanged.

| Requirement | Status | Evidence and outstanding verification |
|---|---|---|
| NFR-01 | IU | [TASK-API]/[EVENT-API] exist, but no 100-request latency report was found in the reviewed evidence. The at-least-95%-within-2-seconds criterion remains unverified. |
| NFR-02 | IU | [SEED] uses salted bcrypt hashes; [AUTH]/[ACCESS] and MAIN-CI-B cover existing protected routes. System-wide verification remains incomplete; account creation gaps and current M5/M8 authorization evidence require review. |
| NFR-03 | TC | [SEED] and test fixtures use synthetic data; prototype AI payloads exclude names/notes/documents. Team confirmation of the complete development/demo/AI data inventory is still required. |
| NFR-04 | PI | Tasks/events use file-backed SQLite; [EVENT-T] reads a saved event through a second connection. M5 PR #52 includes a database reconnection persistence test (line 417); full application restart proof remains unverified. |
| NFR-05 | PI | Automated tests and CI exist, but [JEST-CONFIG]/[CI-CONFIG] do not collect or enforce branch coverage. Achievement of 40% for v0.2 and 60% for v1.0 is unverified. |
| NFR-06 | PI | [M8-PROVIDER] gives Gemini a 15-second timeout and OpenRouter a 20-second timeout. Current route mounting is confirmed; the 15-second controlled-error requirement is not verified for the delivered application. |
| NFR-07 | IV | [AUTH] issues one-hour JWTs; expired-token rejection in [LINK-T] passed in MAIN-CI-B and LOCAL-M2-B. |
| NFR-08 | IU | [CI-CONFIG]/[E2E-CONFIG] run Chromium only. Latest stable Chrome, Firefox, and Safari compatibility for all named core flows remains unverified. |
| NFR-09 | IU | Child redirect in [HOME] and the completion button in [TASK-UI] support the intended short flow; no recorded action-count/usability test establishes the maximum-three-actions criterion. |

### 6.5 Outstanding Evaluation Work and Confirmation

**Current priorities:** Obtain PR #52 review and merge; inspect requirement-level test assertions and rerun final integration tests on main; verify actual M5 input in M8 and final coverage. The list below preserves historical baseline findings for traceability.

1. **Historical mandatory implementation gaps (Revision 2.1):** Complete M1 registration, parent-created child accounts, account uniqueness handling, and username login; implement M5; integrate M8 into the actual backend/frontend and active tests. Retain the requirement IDs and acceptance criteria while closing these gaps.
2. **Critical-flow evidence:** M2 E2E is now present in main; formal PR merge metadata was not independently inspected. Establish browser evidence for the task completion flow, schedule CRUD/weekly view, statistics UI, and the complete AI flow after integration.
3. **AI decisions and acceptance:** Record team confirmation for decision 11, provider choice, and the aggregate-input/local-rendering approach. Gemini has only fake-transport evidence in [M8-DEMO]. Verify the required timeout, source selection, authorization/revocation, and prohibited-content examples. The prototype's illustrative observation estimate is not a real observation or acceptance result.
4. **NFR evidence:** Record the specified performance sample, branch coverage against unchanged thresholds, application restart persistence, supported browsers, and child action count. Confirm synthetic data use. A successful test count is not a coverage percentage or a latency result.
5. **Document consistency and reproducibility:** Reconcile [root SDD][SDD-ROOT], [docs SDD][SDD-DOCS], [PMP], and [README] with the same baseline. SDD M2 POST/DELETE paths differ from the actual API; old M4/M6/M7 status statements and M8 runtime claims require review. README automatic-env creation, demo-seed relationships, and E2E `npm test` instructions do not match the current runtime/scripts. The duplicate root files are not substitutes for the supported directory layout.

These are outstanding implementation, verification, and confirmation items. The historical Revision 2.1 review recorded them without claiming complete delivery or changing other project documents.

### 6.6 Evidence References

Implementation and test links below are pinned to the reviewed main commit. PR #47's test is pinned to its unmerged head; CI links identify the actual reviewed runs and jobs. Local results in Section 6.1 are recorded session evidence, not newly generated CI artifacts.

| Evidence group | Source files and records |
|---|---|
| Authentication, roles, and data | [backend/app.js][AUTH], [backend/access.js][ACCESS], [backend/seed.js][SEED], [frontend/src/App.jsx][ROUTES], [AppLayout.jsx][LAYOUT], [HomePage.jsx][HOME], and [children router][CHILDREN]. |
| M1 tests | [backend/tests/auth.test.js][AUTH-T] and [e2e/tests/login.spec.js][LOGIN-E2E]. |
| M2 | [SpecialistsPage.jsx][LINK-UI], [link API][LINK-API], [backend/tests/specialist-link.test.js][LINK-T], and [PR #47 test][PR47-TEST]. |
| M3 | [eventRoutes.js][EVENT-API], [eventService.js][EVENT-SVC], [eventRepository.js][EVENT-REPO], [WeeklySchedulePage.jsx][EVENT-UI], [weekUtils.js][WEEK], and [schedule.test.js][EVENT-T]. |
| M4 | [backend/routes/tasks.js][TASK-API], [TasksPage.jsx][TASK-UI], and [backend/tests/tasks.test.js][TASK-T]. |
| M5 absence | [Runtime routes][AUTH], [schema/seed][SEED], [frontend routes][ROUTES], and the explicit integration limitation in [M8-demo.md][M8-DEMO]. |
| M6 | [backend/routes/documents.js][DOC-API], [documentService.js][DOC-SVC], [documents.test.js][DOC-T], and [documents.spec.js][DOC-E2E]. |
| M7 | [backend/routes/stats.js][STATS-API], [statsService.js][STATS-SVC], [StatisticsPage.jsx][STATS-UI], [WeeklyStatsPanel.jsx][STATS-PANEL], and [stats.test.js][STATS-T]. |
| M8 prototype | Root [app.js][M8-APP], [aiSummary.js][M8-ROUTE], [aiSummaryService.js][M8-SVC], [weeklySummary.js][M8-WEEKLY], [aiSummaryPolicy.js][M8-POLICY], [aiSummaryProvider.js][M8-PROVIDER], and [AiSummaryPage.jsx][M8-UI]. |
| M8 test sources and limitations | Root [weekly-summary-api.test.js][M8-T], [ai-summary.test.js][M8-INPUT-T], and [M8-demo.md][M8-DEMO]; these are not successful active-CI evidence. |
| Test configuration and CI | [.github/workflows/ci.yml][CI-CONFIG], [e2e/playwright.config.js][E2E-CONFIG], [backend/jest.config.js][JEST-CONFIG], [main run][MAIN-RUN], and [PR #47 run][PR47-RUN]. |
| Related project documents | [SDD.md][SDD-ROOT], [docs/SDD.md][SDD-DOCS], [docs/PMP.md][PMP], and [README.md][README]. |

[BASELINE]: https://github.com/NasserN11/child-development-app-group11/commit/392b3ba708e823ae1b7687fc96d7c46a1aa17e55
[AUTH]: https://github.com/NasserN11/child-development-app-group11/blob/392b3ba/backend/app.js
[AUTH-T]: https://github.com/NasserN11/child-development-app-group11/blob/392b3ba/backend/tests/auth.test.js
[ROUTES]: https://github.com/NasserN11/child-development-app-group11/blob/392b3ba/frontend/src/App.jsx
[LAYOUT]: https://github.com/NasserN11/child-development-app-group11/blob/392b3ba/frontend/src/components/AppLayout.jsx
[HOME]: https://github.com/NasserN11/child-development-app-group11/blob/392b3ba/frontend/src/pages/HomePage.jsx#L6
[ACCESS]: https://github.com/NasserN11/child-development-app-group11/blob/392b3ba/backend/access.js
[SEED]: https://github.com/NasserN11/child-development-app-group11/blob/392b3ba/backend/seed.js
[CHILDREN]: https://github.com/NasserN11/child-development-app-group11/blob/392b3ba/backend/routes/children.js
[LOGIN-E2E]: https://github.com/NasserN11/child-development-app-group11/blob/392b3ba/e2e/tests/login.spec.js
[LINK-API]: https://github.com/NasserN11/child-development-app-group11/blob/392b3ba/backend/app.js#L87
[LINK-UI]: https://github.com/NasserN11/child-development-app-group11/blob/392b3ba/frontend/src/pages/SpecialistsPage.jsx
[LINK-T]: https://github.com/NasserN11/child-development-app-group11/blob/392b3ba/backend/tests/specialist-link.test.js
[EVENT-API]: https://github.com/NasserN11/child-development-app-group11/blob/392b3ba/backend/eventRoutes.js
[EVENT-SVC]: https://github.com/NasserN11/child-development-app-group11/blob/392b3ba/backend/eventService.js
[EVENT-REPO]: https://github.com/NasserN11/child-development-app-group11/blob/392b3ba/backend/eventRepository.js
[EVENT-UI]: https://github.com/NasserN11/child-development-app-group11/blob/392b3ba/frontend/src/pages/WeeklySchedulePage.jsx
[EVENT-T]: https://github.com/NasserN11/child-development-app-group11/blob/392b3ba/backend/tests/schedule.test.js
[TASK-API]: https://github.com/NasserN11/child-development-app-group11/blob/392b3ba/backend/routes/tasks.js
[TASK-UI]: https://github.com/NasserN11/child-development-app-group11/blob/392b3ba/frontend/src/pages/TasksPage.jsx
[TASK-T]: https://github.com/NasserN11/child-development-app-group11/blob/392b3ba/backend/tests/tasks.test.js
[DOC-API]: https://github.com/NasserN11/child-development-app-group11/blob/392b3ba/backend/routes/documents.js
[DOC-SVC]: https://github.com/NasserN11/child-development-app-group11/blob/392b3ba/backend/documentService.js
[DOC-T]: https://github.com/NasserN11/child-development-app-group11/blob/392b3ba/backend/tests/documents.test.js
[DOC-E2E]: https://github.com/NasserN11/child-development-app-group11/blob/392b3ba/e2e/tests/documents.spec.js
[STATS-API]: https://github.com/NasserN11/child-development-app-group11/blob/392b3ba/backend/routes/stats.js
[STATS-SVC]: https://github.com/NasserN11/child-development-app-group11/blob/392b3ba/backend/statsService.js
[STATS-T]: https://github.com/NasserN11/child-development-app-group11/blob/392b3ba/backend/tests/stats.test.js
[STATS-UI]: https://github.com/NasserN11/child-development-app-group11/blob/392b3ba/frontend/src/pages/StatisticsPage.jsx
[STATS-PANEL]: https://github.com/NasserN11/child-development-app-group11/blob/392b3ba/frontend/src/components/WeeklyStatsPanel.jsx
[WEEK]: https://github.com/NasserN11/child-development-app-group11/blob/392b3ba/backend/weekUtils.js
[M8-APP]: https://github.com/NasserN11/child-development-app-group11/blob/392b3ba/app.js#L75
[M8-ROUTE]: https://github.com/NasserN11/child-development-app-group11/blob/392b3ba/aiSummary.js
[M8-SVC]: https://github.com/NasserN11/child-development-app-group11/blob/392b3ba/aiSummaryService.js
[M8-WEEKLY]: https://github.com/NasserN11/child-development-app-group11/blob/392b3ba/weeklySummary.js
[M8-POLICY]: https://github.com/NasserN11/child-development-app-group11/blob/392b3ba/aiSummaryPolicy.js
[M8-PROVIDER]: https://github.com/NasserN11/child-development-app-group11/blob/392b3ba/aiSummaryProvider.js
[M8-UI]: https://github.com/NasserN11/child-development-app-group11/blob/392b3ba/AiSummaryPage.jsx
[M8-T]: https://github.com/NasserN11/child-development-app-group11/blob/392b3ba/weekly-summary-api.test.js
[M8-INPUT-T]: https://github.com/NasserN11/child-development-app-group11/blob/392b3ba/ai-summary.test.js
[M8-DEMO]: https://github.com/NasserN11/child-development-app-group11/blob/392b3ba/M8-demo.md
[CI-CONFIG]: https://github.com/NasserN11/child-development-app-group11/blob/392b3ba/.github/workflows/ci.yml
[E2E-CONFIG]: https://github.com/NasserN11/child-development-app-group11/blob/392b3ba/e2e/playwright.config.js
[JEST-CONFIG]: https://github.com/NasserN11/child-development-app-group11/blob/392b3ba/backend/jest.config.js
[SDD-ROOT]: https://github.com/NasserN11/child-development-app-group11/blob/392b3ba/SDD.md
[SDD-DOCS]: https://github.com/NasserN11/child-development-app-group11/blob/392b3ba/docs/SDD.md
[PMP]: https://github.com/NasserN11/child-development-app-group11/blob/392b3ba/docs/PMP.md
[README]: https://github.com/NasserN11/child-development-app-group11/blob/392b3ba/README.md
[PR33]: https://github.com/NasserN11/child-development-app-group11/pull/33
[PR35]: https://github.com/NasserN11/child-development-app-group11/pull/35
[PR37]: https://github.com/NasserN11/child-development-app-group11/pull/37
[PR44]: https://github.com/NasserN11/child-development-app-group11/pull/44
[PR45]: https://github.com/NasserN11/child-development-app-group11/pull/45
[PR46]: https://github.com/NasserN11/child-development-app-group11/pull/46
[PR52]: https://github.com/NasserN11/child-development-app-group11/pull/52
[M5-B]: https://github.com/NasserN11/child-development-app-group11/blob/c655d09dafdcba1594173ca62df1dae93409d3f1/backend/tests/observations.test.js
[M5-E]: https://github.com/NasserN11/child-development-app-group11/blob/c655d09dafdcba1594173ca62df1dae93409d3f1/e2e/tests/observations.spec.js
[PR47]: https://github.com/NasserN11/child-development-app-group11/pull/47
[PR47-TEST]: https://github.com/NasserN11/child-development-app-group11/blob/738707b/e2e/tests/specialists.spec.js
[MAIN-B]: https://github.com/NasserN11/child-development-app-group11/actions/runs/50681153931/job/156386815326
[MAIN-E]: https://github.com/NasserN11/child-development-app-group11/actions/runs/50681153931/job/156386814879
[PR47-B]: https://github.com/NasserN11/child-development-app-group11/actions/runs/50682355665/job/156390617671
[PR47-E]: https://github.com/NasserN11/child-development-app-group11/actions/runs/50682355665/job/156390617921
[MAIN-RUN]: https://github.com/NasserN11/child-development-app-group11/actions/runs/50681153931
[PR47-RUN]: https://github.com/NasserN11/child-development-app-group11/actions/runs/50682355665

---

## 7. Change Log

| Date | Change | By |
|---|---|---|
| 2026-11-08 | Created initial SRS covering M1-M8, non-functional requirements, critical flows, and use case diagram. | Adeviye Ayata (202328008) |
| 2026-11-08 | Revision 1.1: Added account creation, parent ownership checks, development area definitions, weekly calculation rules, AI input scope, document validation, measurable security and usability requirements, and revised acceptance criteria and diagram. | Adeviye Ayata (202328008) |
| 2026-11-08 | Revision 1.2: Clarified weekly boundaries, observation and event date rules, due date updates, child task authorization, and AI source selection. | Adeviye Ayata (202328008) |
| 2026-12-06 | Revision 2.0: Reviewed functional and non-functional requirements, clarified access control and data privacy, expanded acceptance criteria, updated the use case diagram, and added requirements verification status. | Adeviye Ayata (202328008) |
| 2026-12-21 | Revision 2.1: Reviewed main at 392b3ba; distinguished required scope, implementation, CI and local evidence, and open PR #47; updated critical-flow acceptance, added unlink cancellation, recorded all 81 functional and 9 non-functional requirement statuses, and documented outstanding implementation, verification, and team decisions without removing or weakening requirements. | Adeviye Ayata (202328008) |
| 2026-12-21 | Revision 2.2: Updated M2/M5/M8 integration status, M5 requirement-level test declarations and PR #52 check evidence; preserved historical baseline and all requirements; identified pending merge, runtime and requirement-level evidence verification. | Adeviye Ayata (202328008) |
