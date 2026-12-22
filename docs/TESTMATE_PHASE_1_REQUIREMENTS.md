# TestMate Phase 1 requirements

Approved scope • Portal redesign and execution reporting

[Open the interactive design locally](./phase-1-preview.html) by opening the downloaded HTML file in a browser. The preview uses illustrative data, makes no requests, and cannot queue tests. It defines the visual direction for the three primary views. This document defines the full delivery scope.

## Customer journeys

1. Monitor quality. Start with the dashboard, choose a period and drill into the executions behind a result.
2. Run tests. Open New execution from any screen or reuse a suite, environment or previous configuration. Review the settings before submitting.
3. Investigate. Follow one execution from the queue to its final outcome, inspect failed tests and open its authenticated Allure report.

## Workspace

Use a collapsible navy sidebar, a light workspace, teal actions and a persistent New execution button. Include Dashboard, Executions, Test Suites, Environments, Runners and Settings. Move Artifacts into execution details and preserve existing links by forwarding the Run ID. Show operator connection and runner availability separately. Keep operator credentials in memory across portal navigation and clear protected data on disconnect, reload or rejected credentials.

Support desktop, tablet and mobile, keyboard navigation, visible focus, labeled controls and status text alongside color. Provide loading, disconnected, empty, no-match, expired and retryable error states. Confirm successful actions and hide unsupported controls. Never populate production screens with example numbers.

## Execution contract

- Assign a unique human-readable execution number such as EXE-1001 on the server. Keep the UUID Run ID as the key for jobs, results and reports. Treat the existing executionId field as the editable name. Names can repeat. Provide stable test IDs for individual cases.
- Allocate the number atomically with queue insertion. Retrying the same submission returns the original run. Keep the numbering sequence across retention cleanup. Backfill retained runs without changing UUIDs. A deliberate rerun creates a new run.
- Record request settings, timestamps, runner, status, duration and final test results with project, retry history and available sanitized diagnostics. Mark missing fields in older data as unavailable.
- Track Queued, Running, Passed, Failed and Interrupted. Refresh active runs automatically and offer manual refresh. Surface missing heartbeats and expired jobs. Reporting has independent state and cannot overwrite the execution outcome.
- Retain all eligible runs for at most 10 days. Replace the latest-30 limit with server-side filtering, pagination and aggregates over the same retained set. Use deterministic sorting. Do not derive analytics from one page.

## Views and behavior

### Dashboard

Filter by today, last 3, 7 or 10 days, environment, project and suite. Show total executions, test pass rate, failed tests, active executions and average completed duration. Include daily execution trends, result distribution, browser and environment performance, frequent failures, recent runs and runner availability. Relevant cards link to the matching history with filters intact.

Count each test once per run and project using its final outcome. Use passed divided by all reported final results including skipped, matching the approved example of 42/50 = 84%. Flaky means a pass after a failed attempt and is a subset of passed. Show unknown when retry evidence is absent. Exclude unfinished runs from completed-result metrics. Use a dash for missing denominators. Use the selected time zone for dates and apply the retention cutoff independently.

### Executions

Search number, name and UUID. Show status tabs with counts, date, suite, environment and project filters, reset, sorting, configurable page size, pagination and CSV export of all matching records. Keep filters when returning from details. Show name, number, suite, environment, project, status, passed/failed/skipped counts, pass rate with distribution, duration and time. Support copy ID, details, run again and Allure access when available.

### Execution details

Provide a stable authenticated URL per execution. Show outcome, configuration summary, counts, pass rate and duration. Include Overview with timestamps and runner, searchable Test Results with retries and timing, Failures with available diagnostics, Reports with interactive Allure and downloadable HTML, JSON and CSV, and Configuration with the submitted settings. Show only supported actions for each state.

### New execution

Use a drawer with an editable generated name, UI/API/combined type, compatible suite, environment and project. Hide browser settings for API-only runs. Offer workers, headless mode and a manual command under advanced options. Apply defaults, warn if no runner is online, validate server-side, prevent duplicate submissions and open details after queue confirmation. Run again prefills the drawer for review.

### Suites, environments, runners and settings

- Test Suites supports search and type filters, descriptions, tags, compatible projects, last run, historical pass rate, history links and preconfigured runs from the supported catalog.
- DEV, QA and STAGE show default, last run and outcome, counts and pass rate. Allow history, run and set default. Keep target credentials on the runner.
- Runners shows runner identity, OS, heartbeat time, online/offline/busy state and current execution. Include setup, copy startup command and troubleshooting. Define and test heartbeat expiry including an idle agent. No distributed scheduling.
- Settings groups time zone, date format and display preferences, execution defaults, operator connect/disconnect and read-only storage and retention information. Persist nonsecret preferences per browser and apply them across views.

## Allure release gate

The Playwright agent generates an interactive report automatically after both passed and failed runs. Associate it with the Run ID. Show Pending, Generating, Available, Unavailable or Expired. A failed upload must preserve the test summary. Provide a useful reason without exposing secrets.

Validate single-file HTML, attachments, upload size, private storage and free-tier limits with representative successful and failing suites before committing to the transport. Require runner authorization for publishing and operator authorization for viewing and downloading. Never put operator tokens in URLs. Isolate active report HTML from the portal origin. Verify the new tab works with in-memory authentication. Reject mismatched run IDs and expired access. Enforce the same maximum 10-day window for reports and history, remove expired objects and clean up incomplete uploads. Flag any need for paid infrastructure before adoption.

## Delivery and verification

Keep Next.js and TypeScript in TestMate-Enterprise, Playwright and reporting in playwright. Retain embedded SQLite, private Vercel Blob persistence, separate operator and runner tokens, and GitHub deployments. No additional database.

1. Establish the responsive shell and design system. Validate the Allure feasibility gate early.
2. Implement identity, history, retention and aggregate contracts with migration and concurrency tests.
3. Integrate heartbeat, report publishing, protected viewing and cleanup across both repositories.
4. Deliver execution listing, details, filtering, reruns and exports.
5. Deliver dashboard analytics and verify totals against filtered results beyond 30 runs.
6. Complete the drawer, suites, environments, runners and settings.
7. Run lint, builds, unit, integration and browser tests. Check every visible control on desktop, tablet and mobile. Verify real passed and failed executions, expired access, offline runner, report failure, duplicate submission and disconnect. Verify both repositories and production deployment before release.

## Deferred

Phase 2 covers test discovery, standalone CLI and GitHub Actions publishing, selected failure reruns, cancellation, live test-level progress, comparisons, advanced flaky analysis, multi-runner scheduling and hosted trace/video viewing.

Phase 3 reserves SSO, roles, scheduling, Jira, Slack, Teams, AI analysis, multiple projects, distributed execution and audit logs. Keep these in documentation until supported.
