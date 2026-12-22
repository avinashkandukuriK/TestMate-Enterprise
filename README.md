# TestMate Enterprise portal

The portal queues tests for the [Playwright agent](https://github.com/avinashkandukuriK/playwright/tree/main/runner) and provides execution history, runner status, test analytics and private Allure reports.

## Run locally

1. Use Node 24 and npm ci. Create .env.local with separate random TESTMATE_OPERATOR_TOKEN and TESTMATE_RUNNER_TOKEN values of at least 32 characters each.
2. Run npm run dev. The embedded SQLite database is .testmate/runs.sqlite.
3. In the framework checkout, create .env.runner with the same runner token and TESTMATE_URL=http://127.0.0.1:3000. Start npm run agent.
4. Open http://localhost:3000 and connect using the operator token. Use New execution to choose a suite and compatible project. Open an execution to inspect results, failures and reports. Tokens are kept in page memory until you disconnect or reload. Navigation within the portal keeps the connection active. Run defaults are saved in this browser.

For validation, run node --test tests/*.test.mjs and npm run check. For browser checks, install Chromium with npx playwright install chromium, run npm run build, then npm run test:ui. The suite runs against a temporary local queue and simulates runner updates.

## Hosted operation

Use Node 24 and a **private** Vercel Blob store with production-only BLOB_READ_WRITE_TOKEN. Set the separate TESTMATE credentials as production secrets. Do not give preview deployments access to production data.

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


| /api/runs/settings | Team Admin, or QA Engineer for suites and sync only | Apply a revision-checked workspace change |
| /api/runs/inventory | Runner | Publish tagged Playwright cases and projects |
| /api/runs/heartbeat | Runner | Renew availability during report generation |

## Workspace administration

Configure TESTMATE_ADMIN_TOKEN as a separate, random server secret of at least 32 characters in .env.local or the production portal environment. Do not configure it in the agent. Restart or redeploy the portal after changing environment variables. Connect using this credential to bootstrap Team Admin access. Without it, existing operator and runner credentials still work. The shared operator token has Developer access, including execution rights. Rotate or remove this shared token after migrating to individual access if team members need enforceable read-only access. Never share it with Viewers.

Settings → Team members issues an individual member key once. Deliver it privately. No email is sent. The first connection activates the invitation. A lost key can be replaced. Disabling or removing a member blocks the next authenticated request. Member keys are stored as digests. All signed-in roles can read reports. Developers can run tests. QA Engineers can also enable suites and request inventory sync. Team Admins control all workspace settings. Personal preferences live in the header and affect only this browser.

Workspace configuration, the current inventory and membership are stored in .testmate/workspace.json locally and testmate/workspace.json in the private Blob store when hosted, separately from expiring execution data. Run history is pruned on access according to the configured 1–10 day window. Private files from older runs may remain until their original storage TTL, within the 10-day maximum. Changing retention does not remove independent files on runner machines.

Disabled suites prevent new submissions for that tag. Overlapping tags may still include the same test. @web shares the @reference control. Global pause, environment and suite policies affect new submissions. Queued jobs keep their submitted URLs. Runner pause stops new claims for that runner name and leaves work in progress alone. Assign unique stable runner names. The most recent successful inventory replaces the catalog snapshot, so use runners from the same project and revision. Use the updated agent for automatic discovery, capability reporting and approved target overrides. Check the [runner setup guide](https://github.com/avinashkandukuriK/playwright/tree/main/runner) before changing target URLs.
