# TestMate Enterprise portal

The portal queues tests for the [Playwright agent](https://github.com/avinashkandukuriK/playwright/tree/main/runner) and provides execution history, runner status, test analytics and private Allure reports.

## Run locally

Use Node 24 and `npm ci`. Human access is invitation-only. See the [login and rollout guide](docs/login/README.md) before deploying. The runner still uses its own secret.

1. Create an ignored `.env.local` file. Set `TESTMATE_ORIGIN=http://127.0.0.1:3000`, `TESTMATE_LOCAL_MAIL=1`, and `TESTMATE_ADMIN_EMAIL` to your chosen test address. Set independent random values for `TESTMATE_SETUP_SECRET` and `TESTMATE_RUNNER_TOKEN`. Generate each separately with `node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"`.
2. Start `npm run dev`. In another terminal run `node --env-file=.env.local scripts/invite-admin.mjs`. Open the activation URL in the newest file under `.testmate/outbox`. Treat these files as private. Use only disposable local addresses, and delete used development emails. Never serve the outbox over HTTP.
3. Set your name and password. Sign in at the exact configured origin. Remove the setup secret and restart. Invite team members in Settings. Existing members require a fresh activation invitation.
4. In the Playwright checkout configure `.env.runner` with the same runner token and `TESTMATE_URL=http://127.0.0.1:3000`. Start `npm run agent`. Local executions use `.testmate/runs.sqlite`.

For validation, run npm test and npm run check. For browser checks, install Chromium with npx playwright install chromium, run npm run build, then npm run test:ui. The suite runs against a temporary local queue and simulates runner updates.

To use TestMate daily from a PC instead of for development, follow the [PC setup guide](docs/run-on-your-pc.md).

## Run tests on GitHub

A portal on your own PC can run tests on free GitHub machines by default, with a switch to the local runner. See [Runs on GitHub](docs/github-runs.md) for the setup and limits.

## Hosted operation

Use Node 24 and a **private** Vercel Blob store with production-only BLOB_READ_WRITE_TOKEN. Set the exact HTTPS TESTMATE_ORIGIN with no trailing slash, TESTMATE_RUNNER_TOKEN, TESTMATE_ADMIN_EMAIL, a temporary separate TESTMATE_SETUP_SECRET, SMTP_URL (smtps:// with encoded credentials) and a verified SMTP_FROM address. Disable local mail. Use the setup script from a trusted operator shell with the production origin and setup secret, then remove the secret from both environments after activation and redeploy. Do not give preview deployments access to production data.

The queue is intended for small teams. Each operation opens an embedded SQLite file. Vercel downloads a private snapshot and conditionally replaces it on changes using its ETag. Concurrent writers retry conflicts. A run waiting over one hour or missing heartbeats for two minutes becomes interrupted on the next request. It will not run again automatically.

History uses cursor pages of up to 100 execution summaries across the retained window. The portal combines summaries for local filtering, sorting, export and analytics and requests full results when an execution opens. Local rows are removed on access at ten days. Hosted rows expire at nine days on access and the whole file has a lifetime based on its oldest run, rounded down to whole days. Newer runs may disappear earlier during inactivity. An idle agent checks for work every 20 seconds for five minutes, then once a minute, and its availability is saved every five minutes. A runner is therefore shown as offline after seven minutes when hosted and after 75 seconds locally. Background browser tabs do not refresh. Stop the agent when no work is planned to conserve free operations. The agent uploads a private single-file Allure report, which may include stack traces, screenshots and attachments. Keep secrets out of test data and evidence. Reports have a maximum of nine whole days from upload and expire within ten days of submission. Local cleanup runs on access. Reports exceeding 32 MiB uncompressed or 4,000,000 base64 characters compressed stay local. Verify storage usage before scaling.

## Sign-in limits and browser protection

Failed and successful sign-ins count towards 10 attempts in ten minutes for one account from one address. A wider cap of 100 covers the account from all addresses. Vercel supplies the address. A self-hosted portal counts every visitor as one source by default. Set `TESTMATE_TRUST_PROXY=1` only when all traffic arrives through your own reverse proxy and the portal itself listens on 127.0.0.1. Otherwise a visitor can forge the address.

Every response blocks framing by other sites, content type guessing and plugins. There is no script restriction, because an Allure report opened from the portal inherits it and needs its own scripts.

## HTTP contract

All endpoints use POST. The public /api/executions endpoint only prepares a manual command. Runner endpoints accept the runner bearer token. Member endpoints require a live HttpOnly session cookie, the exact same Origin, JSON content type and X-TestMate-User set to the current member ID.

| Endpoint | Credential | Behavior |
| --- | --- | --- |
| /api/runs/enqueue | Member except Viewer | Submit a request with a unique UUID id and a human-readable executionId label |
| /api/runs/cancel | Member with permission to run | Stop a waiting or running execution |
| /api/runs/history | Member | Read recent runs and test summaries |
| /api/runs/claim | Runner | Claim the next available job and receive its lease |
| /api/runs/update | Runner | Submit progress or final results using that lease |
| /api/runs/publish | Runner | Finalize a report for the completed run with its original lease |
| /api/runs/report | Member | Fetch the private compressed Allure HTML for an unexpired run |


| /api/runs/settings | Team Admin, QA Lead for operations, legacy suite grants for suite changes and sync | Apply a revision-checked workspace change |
| /api/runs/inventory | Runner | Publish tagged Playwright cases and projects |
| /api/runs/heartbeat | Runner | Renew availability during report generation |

## Projects and account settings

Open **My projects** at `/projects` to search, favorite, or set a default. Signing in at the root opens your only active project, your chosen default, or the picker. Direct project links keep their scope. Old unscoped application links resolve to the original project. **My account** includes profile, password, other sessions, display preferences and My access. Run defaults are per user, project and browser. Favorite and default projects follow the account.

### Onboard a Playwright project

1. Sign in as Team Admin. Choose **Workspace admin → Projects → New project**. Pick a unique permanent key and provide the name, owner, HTTPS GitHub URL and branch. Save an incomplete repository configuration as a draft.
2. Enable environments, assign members, set worker and history limits and review the project. The owner is a contact and must also have access. Workspace limits cap project limits.
3. Activate the project and select **Runner setup**. Save the generated configuration privately in the correct repository checkout. The project must use the compatible TestMate runner, supported tags and execution contract. URL and branch are metadata. TestMate does not fetch GitHub code.
4. Start the updated runner with `npm run agent`. Wait for test discovery and verify availability before submitting work. Use **Environments** to configure browser limits and approved targets. Stop jobs before rotating credentials.
5. Manage assignments and project status from **Projects → Manage**. Pausing or archiving removes the project from the picker and blocks new submissions and claims. Work in progress may finish. Reactivation restores access to retained history. Archiving does not extend retention.

### Access and migration

- The existing project has key `main`. Its configuration, queue, reports, member grants and runner token remain in place. Rotating the main credential disables its original token. Unscoped runner requests target only main. New project credentials cannot be used there.
- Each project uses its own queue and report namespace. The workspace stores project definitions, grants and runner credential digests in the existing private workspace snapshot. A single project inventory is maintained from the latest sync. Use separate checkouts and credentials for each project.
- The UI sends `X-TestMate-Project` on all run requests. The session or runner credential must authorize the selected key. Project URLs use `/projects/<key>/dashboard` and `/projects/<key>/executions/<id>`. Display IDs include the project key. Browser targets such as chromium are independent of TestMate project keys.
- Team Admin always has all access. Workspace admin controls workspace members, custom roles and projects. **Roles & permissions** can edit or clone project roles. Project Admin is a project role. Every assigned member may read run history. Role grants control submissions, Allure, suites, environments, runners and project limits. Existing QA suite grants continue on main when the member role is inherited.
- Open the project switcher and choose **View as role** for a read-only simulation. Exit preview to change data. This previews role capabilities for the selected project and does not impersonate another account.
- The `/api/auth/portfolio` endpoint reads the accessible directory, manages personal preferences and other sessions, and checks Team Admin privileges plus workspace revision before project or role edits. Existing invitation and password reset email flows still require SMTP.

## Workspace administration

Team Admins manage invitations, session revocation, members and policies. QA Leads manage suites, environments and runners. Existing QA Engineer suite grants survive migration until a role change. Assigned members can read results. The default Viewer role cannot run tests. Profile and password changes are under the user icon.

Workspace configuration, inventory, membership, password verifiers and session digests are stored in .testmate/workspace.json locally and testmate/workspace.json in the private Blob store when hosted, separately from expiring execution data. Run history is pruned on access according to the configured 1–10 day window. Private files from older runs may remain until their original storage TTL, within the 10-day maximum. Changing retention does not remove independent files on runner machines.

Disabled suites prevent new submissions for that tag. Overlapping tags may still include the same test. @web shares the @reference control. Global pause, environment and suite policies affect new submissions. Queued jobs keep their submitted URLs. Runner pause stops new claims for that runner name and leaves work in progress alone. Assign unique stable runner names. The most recent successful inventory replaces the catalog snapshot, so use runners from the same project and revision. Use the updated agent for automatic discovery, capability reporting and approved target overrides. Check the [runner setup guide](https://github.com/avinashkandukuriK/playwright/tree/main/runner) before changing target URLs.
