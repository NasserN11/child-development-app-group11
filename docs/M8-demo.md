# M8 weekly summary demo

An owning parent or a currently linked specialist can select a child and a Monday–Sunday week in Europe/Istanbul. Open **AI summary → Generate summary**. The parent sees task completion first in mock mode. The specialist sees development areas first. Each reviewer can save or change their own Helpful or Incorrect rating for that child and week.

Follow a calendar or task link to focus the original record. If the record is unavailable, the destination shows a notice. Select next week for an empty example. Empty weeks skip the provider. Child accounts have no summary link and cannot use the API.

## Run with synthetic data

Use Node 22.12 or newer. Run `npm ci` in each of `backend`, `frontend` and `e2e`. In the backend terminal, set `DATABASE_PATH` to a new disposable SQLite file, `JWT_SECRET` to a private local value and `AI_SUMMARY_MODE=mock`. Then run

```sh
node seed.js --demo
node server.js
```

In a second terminal run `npm run dev` from `frontend`. Sign in with `parent@example.com`, `specialist1@example.com` or `child@example.com`. The local demo password is `password123`.

Run `npm test` from `backend` for the API tests. For the browser check, run `npx playwright install chromium` in `e2e`. With both servers running, use the following PowerShell commands from the repository root.

```powershell
$env:NODE_PATH = (Resolve-Path e2e/node_modules).Path
node frontend/tests/ai-summary.e2e.cjs
```

Set `PLAYWRIGHT_CHROMIUM` for an existing Chromium executable or `M8_TEST_URL` for a different frontend URL.

## Integration status

- M5 is absent from the current baseline. For nonempty mock weeks the UI shows a separate illustrative estimate of one observation per week. This placeholder comes from the synthetic test scenario and has no clinical or statistical basis. It never enters source records, counts, storage or model input.
- The provisional `listObservations(db, childId, from, until)` adapter returns rows with `id`, `childId` and `observationDate`. Both roles have synthetic tests for the inclusive start and exclusive end. Connect the actual M5 reader and observation links when available.
- Gemini has only been tested with a fake transport. For a live check use an isolated synthetic database and set `AI_SUMMARY_MODE=gemini` and `GEMINI_API_KEY` on the backend only. Optionally set `GEMINI_MODEL` to a model supporting structured output. Restart the backend. Never commit a key.
- The provider ranks aggregate counts by index. The server validates the selection and renders the wording locally. Requests exclude names, IDs, titles, notes and documents. The timeout is 15 seconds.
