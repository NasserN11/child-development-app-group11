# GrowSync – Child Development Platform

A web platform where **parents**, **specialists** and **children** share schedules, tasks and documents for a child's development. Built for SENG 383 Software Project III (Fall 2026), Group 11.

**Team:** Nasser Mahamat Adoum, Adeviye Ayata, Kerime Zişan Gök, Hussein AL-SAFFAR

---

## Features

| Module | What it does | Who uses it |
|---|---|---|
| M1 Login and roles | Sign in with a JWT, role-based menu and route guards, sign out | everyone |
| M2 Specialists | A parent links or unlinks specialists for their child | parent |
| M3 Weekly schedule | Weekly calendar of events for a child | parent, specialist, child |
| M4 Tasks | Assign tasks to a child and track their status | parent, specialist, child |
| M5 Observations | Specialists record observations about a child | specialist, parent |
| M6 Documents | Upload, view and download PDF, PNG and JPEG files (up to 10 MB) | parent, specialist |
| M7 Weekly statistics | Weekly task and schedule statistics for a child | parent, specialist |
| M8 AI weekly summary | Role-based weekly summary | parent, specialist |

**Roles.** A *parent* owns a child and can link specialists. A *specialist* sees only the children linked to them. A *child* sees only their own tasks and schedule. The backend enforces this on every request. Hiding a menu item in the UI is only a convenience.

## Tech stack

- **Frontend:** React 19, Vite, React Router
- **Backend:** Node.js, Express 5, SQLite (`sqlite3`), JWT (`jsonwebtoken`), `bcryptjs`, `multer` for uploads
- **Tests:** Jest and Supertest (backend API), Playwright (end-to-end in a real browser)
- **CI:** GitHub Actions runs the backend tests and the end-to-end tests on every pull request

## Requirements

- Node.js **22 or newer** and npm
- Git

## Run it locally

You need two terminals: one for the backend, one for the frontend.

### 1. Get the code

```sh
git clone https://github.com/NasserN11/child-development-app-group11.git
cd child-development-app-group11
```

### 2. Backend (terminal 1)

```sh
cd backend
npm ci
```

Create your private settings file from the example:

```sh
# Windows (Command Prompt)
copy .env.example .env

# macOS / Linux
cp .env.example .env
```

Open `backend/.env` and set `JWT_SECRET` to any long random text. Then add a second line so the app uses a separate demo database:

```
JWT_SECRET=put-a-long-random-text-here
DATABASE_PATH=demo.sqlite
```

Create the demo database and start the server:

```sh
node --env-file=.env seed.js --demo
npm start
```

You should see `Database seeded.` and then `Server is running on http://localhost:5000`. Check it at <http://localhost:5000/api/health>. It should answer `{"ok":true}`.

> **Why `--demo`?** The plain `npm run seed` creates the users only. The `--demo` option also links Parent One to Child One and links `specialist1` to that child. Without it, the Schedule, Tasks and Documents pages show "No children are linked".
>
> `.env` is ignored by Git. Never commit it.

### 3. Frontend (terminal 2)

```sh
cd frontend
npm ci
npm run dev
```

Open <http://localhost:5173>. The dev server forwards every `/api` request to the backend on port 5000, so the backend must be running.

### 4. Sign in

All demo accounts use the password `password123`.

| Email | Role |
|---|---|
| `parent@example.com` | parent (owns Child One) |
| `specialist1@example.com` | specialist (linked to Child One) |
| `specialist2@example.com` | specialist (not linked, useful for testing access) |
| `child@example.com` | child |

These accounts are for local demo data only.
## Environment variables

Set these in `backend/.env`.

| Variable | Required | Meaning |
|---|---|---|
| `JWT_SECRET` | yes | Secret used to sign login tokens |
| `DATABASE_PATH` | no | SQLite file to use. Default: `backend/database.sqlite` |
| `UPLOAD_DIR` | no | Folder for uploaded documents. Default: `backend/uploads` |
| `AI_SUMMARY_MODE` | no | `mock` (default, no external calls), `gemini` or `openrouter` |
| `GEMINI_API_KEY` / `OPENROUTER_API_KEY` | only for that mode | Provider key. Use synthetic data only. |

## Tests

### Backend API tests

```sh
cd backend
npm test
```

This seeds the default database and runs all Jest tests (login, access control, schedule, tasks, documents, statistics). Tests use their own temporary data and clean up after themselves.

### End-to-end tests

These open a real Chromium browser and use the app like a person would (sign in, upload a document, download it, check that the wrong role is blocked).

Stop your own backend and frontend first. The tests start their own copies with a temporary database.

```sh
cd e2e
npm ci
npx playwright install chromium
npx playwright test
```

Add `--headed` to watch the browser, for example `npx playwright test --headed`.

### Continuous integration

`.github/workflows/ci.yml` has two jobs: `backend-tests` and `e2e-tests`. Both must pass before a pull request is merged.

## Project structure

```
backend/
  app.js            Express app: auth, specialist links, route mounting
  server.js         Starts the server on port 5000
  seed.js           Creates tables and demo users (--demo links parent, child, specialist)
  access.js         Per-child access check used by every child route
  routes/           tasks, documents, stats, children
  eventRoutes.js    Weekly schedule routes
  documentService.js  File-type check by magic bytes, size limit
  tests/            Jest + Supertest tests
frontend/
  src/pages/        One page per feature (Login, Tasks, Documents, ...)
  src/components/   App layout, route guard, shared parts
  src/api.js        Fetch wrapper that adds the login token
e2e/
  tests/            Playwright tests, one file per module
docs/               SRS, SDD, PMP and diagrams
```

## API overview

Every route except login and health needs the header `Authorization: Bearer <token>`. A missing or invalid token gives **401**. A signed-in user without access to that child gives **403**.

| Method and path | Purpose |
|---|---|
| `POST /api/auth/login` | Sign in, returns a token and the user |
| `GET /api/me` | The signed-in user |
| `GET /api/health` | Health check, no login needed |
| `GET /api/children` | Children the user may access |
| `POST /api/specialist-links` | Parent links a specialist to a child |
| `GET /api/children/:childId/specialists` | List a child's specialists |
| `DELETE /api/specialist-links/:linkId` | Unlink a specialist |
| `GET/POST /api/children/:childId/events` | List or create schedule events |
| `PATCH/DELETE /api/children/:childId/events/:eventId` | Edit or delete an event |
| `GET/POST /api/children/:childId/tasks` | List or create tasks |
| `PATCH /api/children/:childId/tasks/:taskId` | Update a task |
| `GET/POST /api/children/:childId/documents` | List or upload documents (multipart field `file`) |
| `GET /api/children/:childId/documents/:docId/download` | Download a document (`?view=1` to show it in the browser) |
| `GET /api/children/:childId/stats` | Weekly statistics |
| `POST /api/children/:childId/ai-summary` | AI weekly summary (body: `weekStart`) |
| `POST /api/children/:childId/ai-summary/feedback` | Rate a summary helpful or incorrect |

## Troubleshooting

| Problem | Likely cause and fix |
|---|---|
| Pages say "Request failed (502)" | The backend is not running. Start it in `backend` with `npm start`. |
| Pages say "No children are linked" | The database was seeded without `--demo`. Delete `backend/demo.sqlite`, then run `node --env-file=.env seed.js --demo` again. |
| `Port 5000 is already in use` | An old backend is still running. Close its window, or find it with `netstat -ano \| findstr :5000` and stop it with `taskkill /PID <number> /F`. |
| The site opens on port 5174 | An old dev server holds 5173. Close it and run `npm run dev` again. |
| `JWT_SECRET` errors or every request gives 401 | `backend/.env` is missing or `JWT_SECRET` is empty. Recreate it from `.env.example` and restart. |
| Playwright cannot start | Stop your own backend and frontend first, then run `npx playwright install chromium`. |

## Documentation

- [Software Requirements Specification](docs/SRS.md)
- [Software Design Description](docs/SDD.md)
- [Project Management Plans (PMP-1 to PMP-6)](docs/PMP.md)