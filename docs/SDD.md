# Software Design Document (SDD)

AI Assisted Child Development Platform

**Team name:** Group 11  
**Version:** Week 10 review draft — Architecture, Technology Stack and Wireframes

**Last updated:** 2026-12-06

**Repository:** [child-development-app-group11](https://github.com/NasserN11/child-development-app-group11)

This document describes how Group 11 will build a shared schedule, task list and development record for parents, specialists and children.

**Historical implementation baseline.** This revision describes [`main` at `e32056a`](https://github.com/NasserN11/child-development-app-group11/commit/e32056abc9b15d948c000749022f8512d1e5703e), reviewed on 6 December 2026. It contains sign-in and session handling (M1), parent specialist management (M2) and the role-aware weekly schedule (M3). The unscoped task-list endpoint is a legacy prototype, not the completed M4 workflow.

**Integration status at the December 6 baseline.** [M4 Tasks #33](https://github.com/NasserN11/child-development-app-group11/pull/33), [M2 test isolation #35](https://github.com/NasserN11/child-development-app-group11/pull/35) and [M3 test isolation #37](https://github.com/NasserN11/child-development-app-group11/pull/37) are open PRs at this baseline. M5–M7 screens and integrations below are target designs, not deployed features. The [Week 10 SRS draft #36](https://github.com/NasserN11/child-development-app-group11/pull/36) was used for M8 requirements alignment and is still under team review. Sections 2–5 and their implementation details remain for the respective module owners to reconcile.

**M8 update.** The weekly summary implementation is present on main at `d0fc38b`. M8 sections below reflect that revision. Other module status notes retain their original review dates.

**Revision marks.** An asterisk (\*) identifies a choice made for this design. On a wireframe title it covers the layout, example data and interactions.

---

## 1. Architecture Overview

The application has three layers: a React browser client, an Express API and a local SQLite database. The browser collects input and displays role-specific screens. The API verifies the caller, applies the rules for the requested child and performs the database operation. Figure 1 distinguishes the implementation baseline from the original M6 and M8 plans. The M8 branch now implements weekly summaries with mock mode enabled by default.

![Architecture overview: current React, Express and SQLite baseline; planned document and AI integrations](img/architecture.png)

Figure 1. Architecture overview — implementation baseline and Week 10 target integrations.

### Responsibilities and Trust Boundaries

- **Browser.** React Router selects screens. The shared request helper sends the stored JWT in an Authorization Bearer header and clears the session on protected-request HTTP 401 responses. The present client stores the token and account data in browser `localStorage`; displayed role and route guards are not a substitute for server authorization. The schedule keeps its selected child and week in its own component state; shared context across future dashboards is a design goal.
- **API.** Express verifies the JWT. Protected M2 and M3 workflows check ownership or an active specialist link; children can read only their own schedule and cannot create, edit or delete events. Event changes are restricted to the creator, subject to continued child access. The legacy task-list endpoint is not the model for protected M4 routes.
- **Data.** Parameterized SQL reads and writes SQLite records. Schedule timestamps are stored as instants; the selected week uses Europe/Istanbul boundaries and includes events by start time. Demonstration records are synthetic.
- **Planned boundaries.** M6 will store files privately and serve them through an access-checked download route, not as public static assets. M8 can call Gemini or OpenRouter only from the API through a server-side adapter; the provider key never reaches the browser. Uploaded document contents are excluded from summary inputs.

### Access Control

| **Operation**                       | **Parent** | **Linked specialist** | **Child** |
|-------------------------------------|------------|-----------------------|-----------|
| View a child's weekly schedule      | Own child  | Linked child          | Self only |
| Add events and assign tasks         | Own child  | Linked child          | No        |
| Mark a task done                    | No         | No                    | Own task  |
| Link or unlink specialists          | Own child  | No                    | No        |
| Read specialist observations        | Own child  | Linked child          | No        |
| Add specialist observations         | No         | Linked child          | No        |
| Upload, view and download documents | Own child  | Linked child          | No        |
| View weekly statistics              | Own child  | Linked child          | No        |
| Request a role-specific AI summary  | Own child  | Linked child          | No        |

The matrix describes the target authorization policy. The protected M2 and M3 routes already enforce the relevant ownership, role and active-link checks on the server. M8 checks access before reading records and again after generation. Source pages apply their own access checks. Removing a specialist link must remove child-record access without waiting for the JWT to expire.

### Persistence and Consistency\*

SQLite and the seed script provide the current structured storage and synthetic data. The task, observation, statistics and document behaviors below describe the target design until their modules are integrated. Related writes use database transactions\*, and stored relationships use foreign-key constraints\*. New tasks begin as Pending\*; when the child marks one Done, the server stores the update before the UI confirms completion\*. The assigner's next retrieval reads that same saved state\*. Observation edits retain the original entry date and set an edited flag\* so that the required Edited label remains reliable.

For weekly statistics, the selected week runs from Monday through Sunday in the Europe/Istanbul application time zone\*. The denominator is the number of tasks whose due date falls in that week\*, and the numerator is the number of those tasks currently marked Done\*. The same calculation is applied separately to each development area\*. Three completed tasks out of five therefore produce 60%. A week or area with no tasks displays No tasks rather than dividing by zero\*. These selection rules are shared by the dashboard and AI input builder\*.

Documents use generated storage names\*, while SQLite records their original name, verified type, uploader, child and upload date\*. File size and content are validated before the upload is accepted\*. If saving the metadata fails, the new file is removed\*; a failed upload must not appear as a successful document row\*. This prevents a visible record from referring to a missing or rejected file.

### Technology Stack

| Layer | Technology | Status and purpose |
|---|---|---|
| Frontend | React, React Router, Vite, JavaScript and CSS | **In main.** Browser screens and role-aware navigation. Vite provides the development server and proxies `/api` to Express on port 5000. |
| API | HTTP/JSON, browser Fetch API and Express on Node.js using CommonJS | **In main.** Shared request helper and REST-style feature routes. Multipart uploads are reserved for M6. |
| Persistence | SQLite and the `sqlite3` driver | **In main.** Local database with a seed script for synthetic data. Planned modules extend the schema rather than introducing another database service. |
| Authentication | JWT via `jsonwebtoken`; password hashing via `bcryptjs` | **In main.** Bearer token for authenticated APIs. The signing secret is held on the server. The existing client uses `localStorage` for session data and clears it on logout or session expiry. |
| Backend verification | Jest, Supertest and GitHub Actions | **In main.** The backend workflow uses Node.js 22, installs from the lockfile, seeds the database and runs Jest tests. |
| Frontend verification | Oxlint and the Vite production build | **Available locally.** Frontend lint and build scripts are present; the main CI workflow currently runs backend tests. Vitest and Playwright are planned tools, not current dependencies. |
| Documents (M6) | Private local storage; Multer proposed for multipart parsing | **Planned.** Validate files and recheck child access on every download. Multer is a design choice, not an installed dependency in main. |
| AI summaries (M8) | Node `fetch`, OpenRouter (DeepSeek), Gemini and deterministic mock | Mock is the default. Live requests use backend keys and timeouts of 20 seconds for OpenRouter and 15 seconds for Gemini. |

Technology references: [Google Gen AI SDK](https://github.com/googleapis/js-genai), [React Router](https://reactrouter.com/start/declarative/installation), [jsonwebtoken](https://github.com/auth0/node-jsonwebtoken), [bcryptjs](https://github.com/dcodeIO/bcrypt.js), [Multer](https://github.com/expressjs/multer).

### Selection Rationale

Using the existing React, Express and SQLite stack lets the team add modules without changing the application runtime or hosting another service. The shared request helper keeps authentication handling in one place. The server-side provider layer separates provider configuration from application routes; the mock lets the team verify role policy, citations and failures without network calls or real personal data.

### AI Integration and Operational Behavior

**M8 provider selection.** With `AI_SUMMARY_MODE=openrouter`, the server reads `OPENROUTER_API_KEY` and checks for a non-renewing key capped at $1 with at least $0.001 remaining. It requests `deepseek/deepseek-v4.1-flash-1214` with price-based routing and a 96-token output limit. Missing keys trigger local demo mode or prevent production startup. Failed requests and invalid rankings return an unavailable summary. Empty weeks skip the provider. Use synthetic data only. Automated tests simulate provider responses.

**M8 inputs and privacy.** The API selects M3 events by start time and M4 tasks by due date for one Monday–Sunday week in Europe/Istanbul. The parent prompt prioritizes completed and pending tasks. The specialist prompt prioritizes development areas. Both prohibit diagnoses, treatment recommendations and automatic decisions. Each live provider receives only aggregate counts and returns highlight indices. The server validates the indices and renders the text locally. Titles, IDs, notes and documents stay out of the request.

M5 is unavailable on this baseline. Tests use a provisional observation reader for both roles and filter by child and observation date. Nonempty mock weeks show an explicitly labelled example estimate of one observation per week, excluded from the summary, sources and provider input. Real M5 integration and observation links remain pending.

The `/ai-summary` page displays **AI-generated** and “This AI-generated summary is informational and does not replace professional judgment.” Changing child or week clears the result and discards late responses. An empty week skips the provider. Provider errors expose a **Retry** button.

| **Condition**                                 | **API and screen behavior**                                                                  |
|-----------------------------------------------|----------------------------------------------------------------------------------------------|
| Missing or invalid input                      | Reject the write and show field-specific validation feedback\*.                              |
| Expired or invalid login token                | Return HTTP 401\* and open sign-in\*; do not expose protected records.                       |
| User lacks permission for the child or action | Return HTTP 403\* and an access message\*; clear protected content from that workspace\*.    |
| Authorized record no longer exists            | Return HTTP 404\* and refresh the affected list\*.                                           |
| Database write or document upload fails       | Show failure\* and keep valid form input\*; do not display a success confirmation.           |
| AI provider is unavailable | Return HTTP 502 and offer Retry. |

---

## 2. Module Design

Each module is built as a vertical slice: a React screen, an Express route, a service that applies the business rules, and a data access function that runs SQL. Component names below are proposed and can be adjusted during implementation. Requirement IDs refer to the SRS.

| Module | Main components | Implements requirements |
|---|---|---|
| M1 – Login, Registration and Roles | **Backend:** `authRoutes`, `authService` (registration, login, bcryptjs hashing, JWT creation), `authenticate` middleware (verifies the JWT), `authorizeChildAccess` middleware (parent owns child, specialist is linked, or child is self), `userRepository`, `childRepository`<br>**Frontend:** `LoginPage`, `RegisterPage`, `CreateChildForm`, `AuthContext` (session kept in memory), role-based route guards and navigation | FR-M1-01 to FR-M1-12, NFR-02, NFR-07 |
| M2 – Linking Specialists | **Backend:** `linkRoutes`, `linkService` (link by email, unlink, duplicate check), `linkRepository` (also read by `authorizeChildAccess` on every request)<br>**Frontend:** `LinkedSpecialistsPage`, `LinkSpecialistForm`, `UnlinkConfirmPanel` | FR-M2-01 to FR-M2-08 |
| M3 – Weekly Schedule | **Backend:** `eventRoutes`, `eventService` (end time after start time, creator-only edit and delete), `eventRepository`, shared `weekUtils` (Monday to Monday week in Europe/Istanbul)<br>**Frontend:** `WeeklySchedulePage`, `WeekSelector`, `EventForm`, read-only schedule view for the child | FR-M3-01 to FR-M3-09 |
| M4 – Tasks | **Backend:** `taskRoutes`, `taskService` (pending on creation, development area check, child marks own task done, assigner changes due date), `taskRepository`<br>**Frontend:** `TaskForm`, `AssignedTaskList` (assigner sees status), `ChildTaskList` (mark as done) | FR-M4-01 to FR-M4-11 |
| M5 – Specialist Entries | **Backend:** `observationRoutes`, `observationService` (sets the `edited` flag, only the author edits), `observationRepository`<br>**Frontend:** `ObservationForm`, `ObservationList` (shows the "Edited" label) | FR-M5-01 to FR-M5-07 |
| M6 – Documents | **Backend:** `documentRoutes`, `documentService` (checks PDF, PNG or JPEG content and the 10 MB limit, removes the file if saving metadata fails), Multer upload middleware, `documentRepository`, private local upload directory, protected download route<br>**Frontend:** `DocumentsPage`, `UploadForm`, `DocumentList` | FR-M6-01 to FR-M6-07 |
| M7 – Weekly Statistics | **Backend:** `statsRoutes`, `statsService` (completion rate in total and per development area, "No tasks" when a week or area is empty), `weekUtils`, `taskRepository` queries<br>**Frontend:** `WeeklyStatsPanel` | FR-M7-01 to FR-M7-09 |
| M8 – Role-Based AI Summary | `routes/aiSummary`, `aiSummaryService`, `weeklySummary`, `aiSummaryPolicy` and `aiSummaryProvider` handle authorization, weekly inputs, ranking and ratings. `AiSummaryPage` and `sourceNavigation` display the result and focus linked records. | FR-M8-01 to FR-M8-18, NFR-06 |

### Shared components

| Component | Used by | Purpose |
|---|---|---|
| `authenticate`, `authorizeChildAccess` | M1 to M8 | One place for identity and child-access checks, so no route can skip them |
| `weekUtils` | M3, M7, M8 | One definition of a calendar week, so the schedule, statistics and AI input select the same records |
| Error handler | M1 to M8 | Returns the standard status codes (400, 401, 403, 404, 409, 502) |
| Seed script | All | Creates synthetic users, children, links and sample records |

---

## 3. Data Model

The database is SQLite. Every record about a child (events, tasks, observations, documents, AI summaries) belongs to exactly one child. Access to a child's data is decided by the parent link (`children.parent_id`), the child's own login (`children.user_id`), or a row in `specialist_links`.

```mermaid
erDiagram
    USERS ||--o{ CHILDREN : "is parent of"
    USERS ||--o| CHILDREN : "is login of"
    CHILDREN ||--o{ SPECIALIST_LINKS : "has"
    USERS ||--o{ SPECIALIST_LINKS : "is linked as specialist"
    CHILDREN ||--o{ EVENTS : "has"
    CHILDREN ||--o{ TASKS : "has"
    CHILDREN ||--o{ OBSERVATIONS : "has"
    CHILDREN ||--o{ DOCUMENTS : "has"
    USERS ||--o{ AI_SUMMARY_RATINGS : "child"
    USERS ||--o{ EVENTS : "creates"
    USERS ||--o{ TASKS : "assigns"
    USERS ||--o{ OBSERVATIONS : "writes"
    USERS ||--o{ DOCUMENTS : "uploads"
    USERS ||--o{ AI_SUMMARY_RATINGS : "reviewer"

    USERS {
        int id PK
        string email UK "parents and specialists"
        string username UK "child accounts only"
        string password_hash
        string name
        string role "parent, specialist or child"
    }
    CHILDREN {
        int id PK
        int parent_id FK
        int user_id FK "the child's own login"
        string name
        date birth_date
    }
    SPECIALIST_LINKS {
        int id PK
        int child_id FK
        int specialist_id FK
        string specialist_type "teacher, psychologist, doctor, special_ed, coach"
        datetime created_at
    }
    EVENTS {
        int id PK
        int child_id FK
        int created_by FK
        string title
        string description
        datetime start_time
        datetime end_time
    }
    TASKS {
        int id PK
        int child_id FK
        int assigned_by FK
        string title
        string description
        string development_area
        date due_date
        string status "pending or done"
        datetime completed_at
    }
    OBSERVATIONS {
        int id PK
        int child_id FK
        int specialist_id FK
        date entry_date
        string content
        boolean edited
        datetime updated_at
    }
    DOCUMENTS {
        int id PK
        int child_id FK
        int uploader_id FK
        string file_name
        string mime_type
        string stored_path
        datetime uploaded_at
    }
    AI_SUMMARY_RATINGS {
        int actor_id PK, FK
        int child_id PK, FK
        date week_start PK
        string rating "helpful or incorrect"
    }
```

### Constraints and rules

| Entity | Rule |
|---|---|
| USERS | Parents and specialists have a unique `email`; child accounts have a unique `username` instead. Passwords are stored only as a salted hash. `role` is one of `parent`, `specialist`, `child`. |
| CHILDREN | Each child has exactly one parent and exactly one child login (`user_id` is unique). |
| SPECIALIST_LINKS | The pair (`child_id`, `specialist_id`) is unique. Unlinking deletes the row, so access ends immediately. |
| TASKS | `development_area` is one of Cognitive, Language, Social-Emotional or Motor. Statistics count a task in the week of its `due_date`. `status` is `pending` or `done`. Only the child marks a task done. |
| OBSERVATIONS | `edited` is set to true when an entry is changed after creation. The child cannot read this table. |
| DOCUMENTS | Only PDF, PNG and JPEG files up to 10 MB are accepted. The file is stored on disk under a generated name; the database keeps the path. The child cannot read this table. |
| AI_SUMMARY_RATINGS | One rating per reviewer, child and week. The API returns summary text and source references without persisting them. |

---

## 4. API / Interfaces

All endpoints are under `/api`, send and receive JSON (except file upload and download), and need a JWT in the `Authorization: Bearer <token>` header, except registration and login. Tokens expire within 60 minutes.

**Access rule for every `/api/children/:childId/...` endpoint.** The backend does not trust the role in the token alone. On each request it checks the current database state:

- **Parent:** `children.parent_id` equals the user's id.
- **Linked specialist:** a row exists in `specialist_links` for this child and this specialist.
- **Child:** `children.user_id` equals the user's id.

If the check fails, the API returns `403 Forbidden` and does nothing. This is how an unlinked specialist is blocked even when their token has not expired.

| Method | Endpoint | Description | Allowed roles | Module |
|---|---|---|---|---|
| POST | `/api/auth/register` | Register a parent or specialist (unique email and password) | public | M1 |
| POST | `/api/auth/login` | Log in with email (parent, specialist) or username (child); returns a JWT and the user's role | public | M1 |
| GET | `/api/me` | Current user and role | all logged-in users | M1 |
| POST | `/api/children` | Create a child account (name, unique username, password) linked to the calling parent | parent | M1 |
| GET | `/api/children` | Children the user may access (own children, linked children, or own profile) | all | M1, M2 |
| GET | `/api/children/:childId/specialists` | List linked specialists | parent | M2 |
| POST | `/api/children/:childId/specialists` | Link a registered specialist by email and type; `404` if the email is not a registered specialist, `409` if already linked | parent (owner) | M2 |
| DELETE | `/api/children/:childId/specialists/:specialistId` | Unlink a specialist | parent (owner) | M2 |
| GET | `/api/children/:childId/events?weekStart=YYYY-MM-DD` | List events of a week (by start time) | parent, linked specialist, child | M3 |
| POST | `/api/children/:childId/events` | Add an event; `400` if the end time is not after the start time | parent, linked specialist | M3 |
| PATCH | `/api/children/:childId/events/:eventId` | Edit an event | event creator | M3 |
| DELETE | `/api/children/:childId/events/:eventId` | Delete an event | event creator | M3 |
| GET | `/api/children/:childId/tasks?weekStart=YYYY-MM-DD` | List tasks (optionally by week) with status | parent, linked specialist, child | M4 |
| POST | `/api/children/:childId/tasks` | Assign a task (title, description, development area, due date); starts as pending | parent, linked specialist | M4 |
| PATCH | `/api/children/:childId/tasks/:taskId` | Child: mark own task done. Assigner: change the due date of a task they created | child, task assigner | M4 |
| GET | `/api/children/:childId/observations` | List observations | parent, linked specialist | M5 |
| POST | `/api/children/:childId/observations` | Add a dated observation | linked specialist | M5 |
| PATCH | `/api/children/:childId/observations/:obsId` | Edit an observation; sets `edited` to true | the specialist who wrote it (while linked) | M5 |
| GET | `/api/children/:childId/documents` | List documents (name, type, uploader, date) | parent, linked specialist | M6 |
| POST | `/api/children/:childId/documents` | Upload a PDF, PNG or JPEG up to 10 MB (multipart) | parent, linked specialist | M6 |
| GET | `/api/children/:childId/documents/:docId/download` | Download or view a file | parent, linked specialist | M6 |
| GET | `/api/children/:childId/stats?weekStart=YYYY-MM-DD` | Weekly completion rate, in total and by development area ("No tasks" when empty) | parent, linked specialist | M7 |
| POST | `/api/children/:childId/ai-summary` | Generate the week's summary for the caller's role (body: `weekStart`); returns text, "AI-generated" label, disclaimer and source records | parent (owner), linked specialist | M8 |
| POST | `/api/children/:childId/ai-summary/feedback` | Save or replace `rating` (`helpful` or `incorrect`) for `weekStart`. Returns 204. | parent (owner), linked specialist | M8 |

### Standard responses

| Status | Meaning |
|---|---|
| 200 / 201 | Success / created |
| 400 | Invalid or missing data (for example an empty title, a development area outside the four values, an unsupported file type) |
| 401 | Missing, invalid or expired token |
| 403 | Logged in but not allowed to access this child or do this action |
| 404 | Record not found (for example an email that is not a registered specialist) |
| 409 | Duplicate (email or username already registered, or specialist already linked) |
| 413 | File larger than 10 MB |
| 502 | Summary provider error, invalid response or 15-second timeout |

---

## 5. Critical Flows

These are the same three critical flows as SRS Section 4.

### Flow 1 – Parent Links and Unlinks a Specialist

Related requirements: FR-M1-01, FR-M1-02, FR-M1-11, FR-M2-01 to FR-M2-07.

```mermaid
sequenceDiagram
    actor Parent
    actor Specialist
    participant FE as React Frontend
    participant API as Express API
    participant DB as SQLite

    Parent->>FE: Enter specialist email and type, confirm
    FE->>API: POST /api/children/12/specialists (parent JWT)
    API->>DB: Does this parent own child 12?
    DB-->>API: Yes
    API->>DB: Find a registered specialist with this email
    alt Email is not a registered specialist
        DB-->>API: Not found
        API-->>FE: 404 Not Found, no link created
        FE-->>Parent: Error message
    else Specialist found
        DB-->>API: Specialist 7
        API->>DB: INSERT link of child 12 and specialist 7
        DB-->>API: Saved link
        API-->>FE: 201 Created
        FE-->>Parent: Specialist appears in the linked list
    end

    Parent->>FE: Press Unlink and confirm
    FE->>API: DELETE /api/children/12/specialists/7 (parent JWT)
    API->>DB: Does this parent own child 12?
    DB-->>API: Yes
    API->>DB: DELETE link of child 12 and specialist 7
    DB-->>API: Deleted
    API-->>FE: 200 OK
    FE-->>Parent: Specialist removed from the list

    Note over Specialist: The specialist's JWT is still valid and has not expired

    Specialist->>FE: Open the child's data
    FE->>API: GET /api/children/12/observations (specialist JWT)
    API->>API: JWT is valid
    API->>DB: Is specialist 7 linked to child 12?
    DB-->>API: No link found
    API-->>FE: 403 Forbidden
    FE-->>Specialist: Access denied message
```

A parent who does not own the child receives `403` on both the link and unlink requests, and no relationship changes.

### Flow 2 – Specialist Assigns a Task and Child Completes It

Related requirements: FR-M1-12, FR-M2-05, FR-M4-01 to FR-M4-10.

```mermaid
sequenceDiagram
    actor Specialist
    actor Child
    participant FE as React Frontend
    participant API as Express API
    participant DB as SQLite

    Specialist->>FE: Fill in task form and press Save
    FE->>API: POST /api/children/12/tasks (JWT, task data)
    API->>API: Verify JWT signature and expiry
    API->>DB: Is this specialist linked to child 12?
    alt Not linked
        DB-->>API: No link found
        API-->>FE: 403 Forbidden, no task created
    else Linked
        DB-->>API: Link found
        API->>API: Validate title, development area and due date
        alt Invalid data
            API-->>FE: 400 Bad Request, no task created
        else Valid data
            API->>DB: INSERT task with status pending
            DB-->>API: Saved task
            API-->>FE: 201 Created with task
            FE-->>Specialist: Task appears in the list
        end
    end

    Child->>FE: Open my tasks
    FE->>API: GET /api/children/12/tasks (child JWT)
    API->>DB: Is this user the child 12?
    DB-->>API: Yes
    API->>DB: SELECT tasks of child 12
    DB-->>API: Task list
    API-->>FE: 200 with tasks
    Child->>FE: Mark task as done
    FE->>API: PATCH /api/children/12/tasks/45 (status done)
    API->>DB: Is task 45 a task of this child?
    DB-->>API: Yes
    API->>DB: UPDATE status done and completed_at
    DB-->>API: Updated task
    API-->>FE: 200 OK
    FE-->>Child: Task shown as done

    Specialist->>FE: View assigned tasks
    FE->>API: GET /api/children/12/tasks (specialist JWT)
    API-->>FE: Tasks with updated status
    FE-->>Specialist: Status shown as done

    Note over API: A child who tries to complete another child's task receives 403 and the task stays unchanged
```

### Flow 3 – Role-Based AI Weekly Summary

Related requirements include FR-M1-11, FR-M2-05, FR-M7-05, FR-M7-06 and FR-M8-01 to FR-M8-18. Real M5 observations remain pending for FR-M8-11, FR-M8-12 and FR-M8-17.

```mermaid
sequenceDiagram
    actor Reader as Parent or Specialist
    participant FE as React Frontend
    participant API as Express API
    participant DB as SQLite
    participant AI as AI module
    participant LLM as DeepSeek via OpenRouter, Gemini or mock

    Reader->>FE: Press Generate summary for the week
    FE->>API: POST /api/children/12/ai-summary (JWT, weekStart)
    API->>DB: Check the reader's access to child 12
    alt No access (child, unrelated parent or unlinked specialist)
        DB-->>API: Access denied
        API-->>FE: 403 Forbidden, nothing sent to the AI
    else Access allowed
        DB-->>API: Access allowed
        API->>DB: Select M3 events and M4 tasks for the child and week
        DB-->>API: Authorized records
        API->>AI: Compute counts by role
        alt Empty week
            AI-->>API: No records, skip provider
        else Nonempty week
            AI->>LLM: Rank counts in mock mode or with the role prompt
            LLM-->>AI: Highlight indices or failure
            AI-->>API: Validated facts or controlled error
        end
        API->>DB: Recheck access
        alt Access revoked
            API-->>FE: 403 Forbidden
        else Provider failure, timeout or invalid output
            API-->>FE: 502 with retry message
        else Success
            API-->>FE: 200 with local text, label, disclaimer and sources
            FE-->>Reader: Show summary and links
            opt Rate a nonempty summary
                Reader->>FE: Mark helpful or incorrect
                FE->>API: POST /api/children/12/ai-summary/feedback (weekStart, rating)
                API->>DB: Upsert rating through current child link
                API-->>FE: 204 if saved, 403 if access revoked
            end
        end
    end

    Note over API,LLM: The API key never reaches the browser, and restricted records are never sent to the AI
```

---

## 6. User Interface

The wireframes use fictional demonstration records and show layout rather than final styling. The status column distinguishes the working routes from target layouts. Hiding a control never replaces an access check on the API.

| Screen | Figure | Modules | Status at the reviewed baseline |
|---|---|---|---|
| WF-01 Sign in | 2 | M1 | Sign-in route is implemented; post-login dashboards remain target layouts. |
| WF-02 Parent weekly dashboard | 3 | M3, M4, M5, M7, M8 | Target composition; the weekly schedule exists as a separate screen. |
| WF-03 Child tasks and schedule | 4 | M1, M3, M4 | Read-only schedule is implemented at `/schedule`; task UI belongs to the open M4 PR. |
| WF-04 Specialist child workspace | 5 | M2, M4, M5, M6, M8 | Target workspace; linked-child access and weekly schedule are available separately. |
| WF-05 Assign and track tasks | 6 | M4 | Proposed UI; M4 implementation is in open PR #33, not in main. |
| WF-06 Linked specialists | 7 | M2 | Core parent workflow is implemented. The current screen uses a child ID and **Load Specialists**. |
| WF-07 Documents | 8 | M6 | Planned. |
| WF-08 Weekly schedule | 9 | M3 | Implemented layout and controls, redrawn to match current code. |
| WF-09 AI weekly summary | 10 | M8 | Separate `/ai-summary` page for owners and linked specialists. |

### Shared Interaction Rules\*

In the target dashboards, the active child and account role appear in the workspace. Changing child or week refreshes the visible records and clears any previous AI summary. The current schedule already reloads events for the selected child and week.

Forms use persistent labels, visible required-field feedback and a clear primary action\*. Submission disables the action until the request completes\*. Failed requests preserve valid input\*, while a success message appears only after the server confirms the saved change\*. Empty lists state that no matching records exist\*, distinguishing an empty week from a loading failure\*.

Navigation and form actions are keyboard-operable\*, focus indicators remain visible\*, and task states use text labels rather than color alone\*. The child workspace uses larger task controls\* and exposes only tasks and schedule. On narrower browser windows, content panels stack vertically\* without changing permissions or the order of the main actions\*.

### WF-01 Sign in\*

Users enter an email address and password. The account determines the role; there is no role selector. Successful sign-in opens the application; Figures 3–5 illustrate the intended role dashboards, not completed landing pages. Invalid credentials produce a general error\*, and submission displays a loading state\*.

![WF-01 Sign in wireframe](img/wf01_sign_in.png)

Figure 2 WF 01 Sign in \*

**Design review checks\*:** Each seeded role opens its own workspace. Invalid credentials reveal no account details\*. While a request is pending, the form prevents repeated sign-in submissions\*.

### WF-02 Parent weekly dashboard\*

The parent selects an owned child and a week\* to review events, tasks, recent specialist entries, total completion and completion by development area. Assign task opens WF-05 with the selected child\*. The parent can generate a labeled AI summary\*, inspect its sources and mark it helpful or incorrect. Selecting a source opens the corresponding authorized record\*.

![WF-02 Parent weekly dashboard wireframe](img/wf02_parent_dashboard.png)

Figure 3 WF 02 Parent weekly dashboard \*

**Design review checks\*:** The displayed child and week govern every panel\*. The synthetic example shows 3/5 completed tasks, including Language 2/3 (67%, rounded) and Motor 1/2 (50%). Every AI source opens an authorized record; switching context removes the previous summary\*.

### WF-03 Child tasks and schedule\*

The child sees only their own tasks and schedule and can mark a task done. A successful update changes the visible status\* and becomes available to the assigner. The child interface provides no observations, documents, specialist management or AI summary.

![WF-03 Child tasks and schedule wireframe](img/wf03_child_tasks.png)

Figure 4 WF 03 Child tasks and schedule \*

**Design review checks\*:** Completing a pending task persists its status and removes the completion action\*. Refreshing retains Done\*. The child cannot open another child's record or reach observations, documents or summaries through direct navigation.

### WF-04 Specialist child workspace\*

The specialist selects a linked child, reads dated observations and adds a new entry. Edited entries display **Edited**. Assign task opens WF-05 and Upload document opens WF-07 for the selected child\*. The specialist can review the weekly AI summary and follow its source links. Loss of the child link clears the workspace and displays an access message\*.

![WF-04 Specialist child workspace wireframe](img/wf04_specialist_workspace.png)

Figure 5 WF 04 Specialist child workspace \*

**Design review checks\*:** Only linked children can be opened. A saved edit displays Edited. Removing the specialist link causes the next child-related request to fail and clears the visible child workspace\*.

### WF-05 Assign and track tasks\*

Parents and linked specialists enter a title, description, development area and due date. WF-05 shows a failed submission with an empty title. The message “Title is required.” appears directly beneath it\*. The other entries remain available for correction\*. The adjacent list\* shows previously assigned tasks and their status.

![WF-05 Assign and track tasks wireframe](img/wf05_assign_tasks.png)

Figure 6 WF 05 Assign and track tasks \*

**Design review checks\*:** An incomplete form creates no task\*. A successful assignment appears in the assigner's list\* and the child's own task list. The assigner sees Done after the child's completion is saved and the list is refreshed\*.

### WF-06 Linked specialists\*

In the implemented `/specialists` screen, the parent enters a child ID and selects **Load Specialists**, then links a registered specialist by email and specialist type, reviews current links and confirms unlinking. An unregistered email produces a clear error. Confirmation uses an inline panel\* explaining that unlinking removes the specialist's access to the child's records.

![WF-06 Linked specialists wireframe](img/wf06_linked_specialists.png)

Figure 7 WF 06 Linked specialists \*

**Design review checks\*:** An unregistered email cannot create a link. Canceling confirmation preserves the link\*. Confirming removes access to all of the child's records, including documents and AI source links.

### WF-07 Documents\*

Parents and linked specialists upload, list, view and download PDF or image files. Each row shows the name, type, uploader and date. The upload area shows validation errors\*. Selecting View opens the document preview\*. All linked specialists can access the child's documents; the child cannot.

![WF-07 Documents wireframe](img/wf07_documents.png)

Figure 8 WF 07 Documents \*

**Design review checks\*:** Only a valid PDF or image creates a document row. Download requests recheck child access. A child account or an unlinked specialist receives no file, including when using a previously known download address.

### WF-08 Weekly schedule

At `/schedule`, the child selector lists only accessible children. The header provides **Previous week**, **Next week** and **This week**. The page groups events by day in the selected Europe/Istanbul week. Parents and actively linked specialists can create events with **Title**, **Start**, **End** and optional **Description**. Edit and Delete appear only on events created by the signed-in parent or specialist. A child can read their own schedule but cannot write to it.

![WF-08 weekly schedule, showing child and week controls, event rows and the implemented Title, Start, End and optional Description fields](img/wf08_weekly_schedule.png)

Figure 9. WF-08 weekly schedule — parent or linked-specialist view with Add event open.

**Design review checks:** The server rejects an end time that is not after the start. An event starting on Sunday and ending in the next week remains in the week in which it starts. The child view has no Add, Edit or Delete controls, and the API also rejects those operations.

### WF-09 AI weekly summary

The owning parent or linked specialist opens **AI summary**, selects a child and week, then chooses **Generate summary**. Event links open the corresponding week in Schedule and focus the event. Task links open Tasks and focus the row. Unavailable records show a notice. Children have no menu entry and cannot open the page. Figure 10 illustrates the original dashboard concept. The current page keeps the child and week controls separate from the dashboard.

![WF-09 planned AI weekly summary panel, with child and week selectors, AI-generated label, source links and disclaimer](img/wf09_ai_summary.png)

Figure 10. WF-09 AI weekly summary — planned parent view using synthetic data.

**Design review checks:** Confirm source links refer only to accessible records in the selected week and include no uploaded document contents. Verify that an unlinked specialist, unrelated parent or child cannot request a summary. In mock mode, check loading, empty, completed and error states. Parent and linked-specialist feedback is tracked per reviewer, child and week (FR-M8-16).

---

## 7. Change Log

| Date | Change | By |
|---|---|---|
| 2026-11-08 | First version: architecture, technology stack and user interface (wireframes); data model, API endpoints and critical flows added | |
| 2026-11-08 | Added module design; aligned data model, API endpoints and critical flows with SRS revision 1.2 | |
| 2026-12-06 | Week 10 review draft: verified the baseline, revised architecture and technology status, aligned the schedule wireframe, and added the planned M8 summary panel | Group 11 |
