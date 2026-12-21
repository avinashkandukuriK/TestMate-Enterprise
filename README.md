# TestMate Enterprise portal

This Next.js app stages Playwright execution requests and displays the runner command. The automation framework lives in [playwright](https://github.com/avinashkandukuriK/playwright).

## Local development

Use Node.js 24. Run `npm ci` and `npm run dev` from this repository. Open http://localhost:3000.
Run `node --test tests/contract.test.mjs` for request validation and `npm run check` for lint and the production build. For Vercel, use the repository root and Next.js defaults.

## Running a test

The portal stages requests through `POST /api/executions`. A 202 response means the request was validated. It does not start a test. Review the generated command and run it from the root of a configured framework checkout in PowerShell or a POSIX shell. Execution IDs allow letters, digits, dots, underscores and hyphens. Suite filters accept a single-line regular expression without single quotes. Artifact paths are relative to that checkout. See the [report contract](https://github.com/avinashkandukuriK/playwright/blob/main/docs/report-contract.md).
