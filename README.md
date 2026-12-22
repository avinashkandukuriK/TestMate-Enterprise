# TestMate Enterprise portal

The portal queues tests for the [Playwright agent](https://github.com/avinashkandukuriK/playwright/tree/main/runner) and provides execution history, runner status, test analytics and private Allure reports.

## Run locally

1. Use Node 24 and npm ci. Create .env.local with separate random TESTMATE_OPERATOR_TOKEN and TESTMATE_RUNNER_TOKEN values of at least 32 characters each.
2. Run npm run dev. The embedded SQLite database is .testmate/runs.sqlite.
3. In the framework checkout, create .env.runner with the same runner token and TESTMATE_URL=http://127.0.0.1:3000. Start npm run agent.
4. Open http://localhost:3000 and connect using the operator token. Use New execution to choose a suite and compatible project. Open an execution to inspect results, failures and reports. Tokens are kept in page memory until you disconnect or reload. Navigation within the portal keeps the connection active. Run defaults are saved in this browser.

For validation, run node --test tests/*.test.mjs and npm run check. For browser checks, install Chromium with npx playwright install chromium, run npm run build, then npm run test:ui. The suite runs against a temporary local queue and simulates runner updates.

## Hosted operation

Use Node 24 and a **private** Vercel Blob store with production-only BLOB_READ_WRITE_TOKEN. Set the two separate TESTMATE credentials as production secrets. Do not give preview deployments access to production data.

The queue is intended for small teams. Each operation opens an embedded SQLite file. Vercel downloads a private snapshot and conditionally replaces it on changes using its ETag. Concurrent writers retry conflicts. A run waiting over one hour or missing heartbeats for two minutes becomes interrupted on the next request. It will not run again automatically.

History uses cursor pages of up to 100 execution summaries across the retained window. The portal combines summaries for local filtering, sorting, export and analytics and requests full results when an execution opens. Local rows are removed on access at ten days. Hosted rows expire at nine days on access and the whole file has a lifetime based on its oldest run, rounded down to whole days. Newer runs may disappear earlier during inactivity. Keep the agent off when idle to conserve free operations. The agent uploads a private single-file Allure report, which may include stack traces, screenshots and attachments. Keep secrets out of test data and evidence. Reports have a maximum of nine whole days from upload and expire within ten days of submission. Local cleanup runs on access. Reports exceeding 32 MiB uncompressed or 4,000,000 base64 characters compressed stay local. Verify storage usage before scaling.

## HTTP contract

All endpoints use POST. The public /api/executions endpoint only prepares a manual command. The endpoints below require an Authorization bearer token.

| Endpoint | Credential | Behavior |
| --- | --- | --- |
| /api/runs/enqueue | Operator | Submit a request with a unique UUID id and a human-readable executionId label |
| /api/runs/history | Operator | Read recent runs and test summaries |
| /api/runs/claim | Runner | Claim the next available job and receive its lease |
| /api/runs/update | Runner | Submit progress or final results using that lease |
| /api/runs/publish | Runner | Finalize a report for the completed run with its original lease |
| /api/runs/report | Operator | Fetch the private compressed Allure HTML for an unexpired run |
