# Child Development Platform

Parents, specialists and children share schedules, tasks and observations.
The Express API uses SQLite. The React app uses Vite.

## Local demo

Use Node.js 24 and npm. From the repository root, run

```sh
cd backend
npm ci
npm run seed
npm start
```

On first local start the server creates a private backend/.env with a random
JWT secret if none was provided. Existing files are preserved. Replace any
old change-me value with a random secret. Keep .env out of Git.
Check http://localhost:5000/api/health.

In a second terminal, from the repository root, run

```sh
cd frontend
npm ci
npm run dev
```

Open http://localhost:5173. Sign in as parent@example.com,
specialist1@example.com or child@example.com with password `password123`.
Use these accounts only with an isolated local database. Never seed a
production database. Set JWT_SECRET explicitly in production.

## Weekly summaries
When OpenRouter is selected without a key, local development falls back to demo summaries with a warning. Production requires the key.

For DeepSeek V4.1 Flash 1214, set AI_SUMMARY_MODE=openrouter and OPENROUTER_API_KEY in backend/.env and restart the API. Use a dedicated OpenRouter key with a lifetime limit of $1 or less and no reset. Never commit it. Use synthetic data only. Before each paid request the server checks the key budget and requires at least $0.001 remaining. OpenRouter enforces the account limit.

The model ranks aggregate counts for nonempty weeks. The server validates the indices and writes the summary locally. Routing prioritizes price, caps input/output at $0.10/$0.60 per million tokens and disables provider retries. If checks or generation fail, the summary is unavailable.


Local demos use mock mode without an API key. For synthetic data only,
set AI_SUMMARY_MODE=gemini and GEMINI_API_KEY in backend/.env, select
a supported GEMINI_MODEL for your account and restart the backend.
Keep real child data out of external services.

## Checks

- In backend, run `npm test` against a disposable local database. The command seeds test accounts.
- In frontend, run `npm run build`.
- Stop both local servers first. In e2e, run `npm ci`, then
  `npx playwright install chromium` and `npm test`. Playwright starts both
  servers with a temporary database. Set CHROMIUM_PATH to use a local Chromium executable.
