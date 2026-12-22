# TestMate Enterprise portal

The portal queues tests for the [Playwright agent](https://github.com/avinashkandukuriK/playwright/tree/main/runner) and provides execution history, runner status, test analytics and private Allure reports.

## Run locally

Use Node 24 and `npm ci`. Human access is invitation-only. See the [login and rollout guide](docs/login/README.md) before deploying. The runner still uses its own secret.

1. Create an ignored `.env.local` file. Set `TESTMATE_ORIGIN=http://127.0.0.1:3000`, `TESTMATE_LOCAL_MAIL=1`, and `TESTMATE_ADMIN_EMAIL` to your chosen test address. Set independent random values for `TESTMATE_SETUP_SECRET` and `TESTMATE_RUNNER_TOKEN`. Generate each separately with `node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"`.
2. Start `npm run dev`. In another terminal run `node --env-file=.env.local scripts/invite-admin.mjs`. Open the activation URL in the newest file under `.testmate/outbox`. Treat these files as private. Use only disposable local addresses, and delete used development emails. Never serve the outbox over HTTP.
3. Set your name and password. Sign in at the exact configured origin. Remove the setup secret and restart. Invite team members in Settings. Existing members require a fresh activation invitation.
4. In the Playwright checkout configure `.env.runner` with the same runner token and `TESTMATE_URL=http://127.0.0.1:3000`. Start `npm run agent`. Local executions use `.testmate/runs.sqlite`.

For validation, run node --test tests/*.test.mjs and npm run check. For browser checks, install Chromium with npx playwright install chromium, run npm run build, then npm run test:ui. The suite runs against a temporary local queue and simulates runner updates.

## Hosted operation

Use Node 24 and a **private** Vercel Blob store with production-only BLOB_READ_WRITE_TOKEN. Set the exact HTTPS TESTMATE_ORIGIN with no trailing slash, TESTMATE_RUNNER_TOKEN, TESTMATE_ADMIN_EMAIL, a temporary separate TESTMATE_SETUP_SECRET, SMTP_URL (smtps:// with encoded credentials) and a verified SMTP_FROM address. Disable local mail. Use the setup script from a trusted operator shell with the production origin and setup secret, then remove the secret from both environments after activation and redeploy. Do not give preview deployments access to production data.

The queue is intended for small teams. Each operation opens an embedded SQLite file. Vercel downloads a private snapshot and conditionally replaces it on changes using its ETag. Concurrent writers retry conflicts. A run waiting over one hour or missing heartbeats for two minutes becomes interrupted on the next request. It will not run again automatically.

History uses cursor pages of up to 100 execution summaries across the retained window. The portal combines summaries for local filtering, sorting, export and analytics and requests full results when an execution opens. Local rows are removed on access at ten days. Hosted rows expire at nine days on access and the whole file has a lifetime based on its oldest run, rounded down to whole days. Newer runs may disappear earlier during inactivity. Keep the agent off when idle to conserve free operations. The agent uploads a private single-file Allure report, which may include stack traces, screenshots and attachments. Keep secrets out of test data and evidence. Reports have a maximum of nine whole days from upload and expire within ten days of submission. Local cleanup runs on access. Reports exceeding 32 MiB uncompressed or 4,000,000 base64 characters compressed stay local. Verify storage usage before scaling.

## HTTP contract

All endpoints use POST. The public /api/executions endpoint only prepares a manual command. Runner endpoints accept the runner bearer token. Member endpoints require a live HttpOnly session cookie, the exact same Origin, JSON content type and X-TestMate-User set to the current member ID.

| Endpoint | Credential | Behavior |
| --- | --- | --- |
| /api/runs/enqueue | Member except Viewer | Submit a request with a unique UUID id and a human-readable executionId label |
| /api/runs/history | Member | Read recent runs and test summaries |
| /api/runs/claim | Runner | Claim the next available job and receive its lease |
| /api/runs/update | Runner | Submit progress or final results using that lease |
| /api/runs/publish | Runner | Finalize a report for the completed run with its original lease |
| /api/runs/report | Member | Fetch the private compressed Allure HTML for an unexpired run |


| /api/runs/settings | Team Admin, QA Lead for operations, legacy suite grants for suite changes and sync | Apply a revision-checked workspace change |
| /api/runs/inventory | Runner | Publish tagged Playwright cases and projects |
| /api/runs/heartbeat | Runner | Renew availability during report generation |

## Workspace administration

Team Admins manage invitations, session revocation, members and policies. QA Leads manage suites, environments and runners. Existing QA Engineer suite grants survive migration until a role change. All active members can read results. Viewers cannot run tests. Profile and password changes are under the user icon.

Workspace configuration, inventory, membership, password verifiers and session digests are stored in .testmate/workspace.json locally and testmate/workspace.json in the private Blob store when hosted, separately from expiring execution data. Run history is pruned on access according to the configured 1–10 day window. Private files from older runs may remain until their original storage TTL, within the 10-day maximum. Changing retention does not remove independent files on runner machines.

Disabled suites prevent new submissions for that tag. Overlapping tags may still include the same test. @web shares the @reference control. Global pause, environment and suite policies affect new submissions. Queued jobs keep their submitted URLs. Runner pause stops new claims for that runner name and leaves work in progress alone. Assign unique stable runner names. The most recent successful inventory replaces the catalog snapshot, so use runners from the same project and revision. Use the updated agent for automatic discovery, capability reporting and approved target overrides. Check the [runner setup guide](https://github.com/avinashkandukuriK/playwright/tree/main/runner) before changing target URLs.
