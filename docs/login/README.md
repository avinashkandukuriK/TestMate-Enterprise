# TestMate Portal login

**Phase 1 · Email and password login · In use**

Team members will sign in with their email address and password. A Team Admin controls who can join and what each member can do. Users will no longer need to copy an access key into the portal.

See [setup instructions](../../README.md) for configuration. Deployment and migration are separate steps. The implementation uses the existing private workspace store, Node scrypt with a per-password salt, opaque HttpOnly session cookies and Nodemailer over TLS. The Supabase evaluation below is kept as background only and is not planned. No external database is required.

### Deployment checklist

1. Back up the private workspace. Verify the admin address and access to a verified SMTP sender before rollout. Use a disposable workspace to rehearse the flows first. Enable local outbox mode only on loopback.
2. Configure the variables in the setup guide. After the new version starts, use `scripts/invite-admin.mjs` to invite the designated initial owner. Reissuing replaces the previous link. Once the first admin activates, setup closes. Remove the setup secret. Invite a backup admin.
3. Review legacy memberships in Settings. Old human credentials are rejected immediately by this version. Existing key holders need **Manage → Resend invitation** to establish a password. Disabled accounts stay disabled. Migrated QA Engineers retain suite access until their role changes. New QA Engineers follow the matrix below.
4. Verify a report, a new execution and recovery mail. Retire old human secrets. If delivery fails after invitation creation, retry from Manage. Public recovery always shows the same response. Check server logs for delivery failures.
5. Run `npm run check`, `node --test tests/*.test.mjs` and `npm run test:ui`. The browser suite captures mail locally and never requires a live email address.

**Operating limits.** One workspace snapshot holds private credentials and session metadata. Use only private storage, restrict access to backups and expect conditional-write conflicts under concurrent load. Retry a conflicting change after refresh. Sessions are capped at ten per account. Expired links and sessions are rejected on access and pruned on subsequent account writes. Sign-in attempts are limited to 10 in ten minutes for each account and source address, with 100 for the account across all addresses and 60 for one address across all accounts. A self-hosted portal treats all traffic as one source unless `TESTMATE_TRUST_PROXY=1` is set behind a proxy. External breach-list lookup and centralized recovery for loss of every admin are outside this implementation. Keep a second active administrator.

## Scope

| In this release | Later |
| --- | --- |
| Invitation-only email and password login, activation and recovery | Google and Microsoft sign-in, SSO and MFA |
| Remember me, session expiry, sign out and session revocation | Organization-specific sign-in policies |
| Profile, password change, roles and team membership | Centralized recovery when every admin is locked out |
| Preserve runner authentication, execution history and reports | Choosing a cloud execution provider |

No public registration, shared portal accounts or administrator-assigned temporary passwords. Keep the current Playwright runner and execution infrastructure unchanged.

## What members will see

### First visit

1. Open the invitation email and select **Activate account**. The page shows the workspace and invited email address. The email is read-only.
2. Enter a display name, create a password and confirm it. Show the password rules before submission.
3. Select **Activate account**. After the server confirms activation, return to sign-in with a success message.
4. Sign in and open the dashboard. A previously requested portal page may open instead if the member can access it.

If the invitation has expired, was revoked or was already used, offer **Back to sign in** and instructions to request a new invitation. If another account is signed in, ask the user to switch accounts before continuing.

### Returning member

```text
                  TestMate
                 Welcome back

Email address     [ name@company.com          ]
Password          [                          ] Show

[ ] Remember me             Forgot password?

                  [ Sign in ]

Need access? Contact your team administrator.
```

- Use visible labels, email autocomplete, password-manager support and an accessible Show/Hide control. Allow password paste.
- **Remember me** is off by default. Explain how long the session lasts and advise against using it on shared devices.
- Enter submits the form. While pending, show **Signing in…** and prevent duplicate requests.
- For a failed login, show “We couldn't sign you in. Check your email and password.” Keep the email and clear the password. Avoid revealing account or invitation status.
- For a network failure, show a retry option. For repeated attempts, display a wait message.
- Move keyboard focus to the first invalid field. Announce errors to assistive technology. Support mobile, keyboard-only use and zoom.

### Password and session actions

| Action | Expected result |
| --- | --- |
| Forgot password | Enter an email. Always show “If this account is eligible, we'll send a reset link.” Only active members receive a recovery email. |
| Reset password | Open the single-use link, enter and confirm the new password, then sign in again. An invalid link offers a fresh reset request. |
| Change password | From **Profile → Security**, verify the current password, enter and confirm the new one, then sign in again. |
| Profile | Show name, verified email, role and last successful sign-in. Allow display name edits. Email and role are read-only here. |
| Sign out | Revoke the current session, clear user-specific client state and return to login. Browser Back must not expose private content. |
| Session expired | Explain the expiry and offer **Sign in again**. Restore an authorized internal page after login. Never replay a submission. |
| Access denied | For a signed-in member without permission, show a safe route back and how to contact an admin. Hide protected details. |

Resetting or changing a password revokes all existing portal sessions and sends a confirmation email. Neither action restores a disabled account. Signing out leaves submitted Playwright jobs running.

## Team administration

### First administrator

A deployment owner designates the initial admin email through a restricted, one-time setup operation. Issue a time-limited invitation to that address. Require email ownership and password setup before granting access. Close bootstrap atomically after success. Never grant admin rights to the first public visitor.

Test recovery with a second administrator before retiring the old admin credential. If every admin is locked out, use a documented operator-only recovery procedure with verified ownership. Do not reopen public registration.

### Settings → Team members

Show name, email, role, membership status and last successful sign-in. Allow search by name or email and filtering by role or status. Show **Never** for members who have not signed in.

| State | Admin actions | Effect |
| --- | --- | --- |
| Invited | Resend, change intended role, revoke | No workspace access. Resend invalidates the previous invitation. |
| Expired | Send a new invitation or revoke | Old link remains invalid. |
| Active | Change role, send password reset, revoke sessions, disable or remove | Permission changes apply on the next protected request. |
| Disabled | Reactivate or remove | Block sign-in and existing sessions. Reactivation requires a fresh login. |
| Removed or revoked | Invite again | No access. A new invitation requires fresh acceptance. |

To invite a member, enter their email, choose a role and confirm **Send invitation**. Default to Viewer. Prevent duplicate memberships for the same normalized email. If delivery fails, show the admin a retry action without creating a second membership.

Confirm removal, deactivation and administrative role changes. Block removal, deactivation or demotion of the last active Team Admin, including simultaneous requests. Admins can request a reset email but cannot see or set another member's password.

### Proposed permission matrix

| Workspace action | Team Admin | QA Lead | QA Engineer | Developer | Viewer |
| --- | :---: | :---: | :---: | :---: | :---: |
| View dashboard, suites, environments and runners | Yes | Yes | Yes | Yes | Yes |
| View executions and private Allure reports | Yes | Yes | Yes | Yes | Yes |
| Submit or rerun tests | Yes | Yes | Yes | Yes | No |
| Enable suites and sync inventory | Yes | Yes | No | No | No |
| Manage environments and pause or resume runners | Yes | Yes | No | No | No |
| Manage members, roles, retention and workspace policies | Yes | No | No | No | No |
| Edit own profile and password | Yes | Yes | Yes | Yes | Yes |

**Migration policy.** QA Lead is new. Current QA Engineers can enable suites and request inventory sync. Review each affected membership before adopting the matrix. Preserve existing grants until the owner approves the mapping. Never automatically promote everyone to QA Lead. Execution cancellation is outside this login change.

## Design background

Supabase Auth and PostgreSQL were candidates and were not adopted. The portal remains on Next.js and Vercel. Existing execution storage and private Allure reports stay in place. No provider account or database is provisioned by this document.

```text
Member browser → Next.js portal → Identity provider
                      │
                      ├── Session and workspace membership checks
                      └── Authorized portal APIs → Existing queue and reports

Playwright agent → Runner-only APIs → Existing queue and reports
```

### Identity and data ownership

| Record | Owner and minimum fields |
| --- | --- |
| Identity | Authentication provider owns the stable user ID, verified email and password handling. |
| Profile | Portal stores user ID, display name and last successful login time. |
| Membership | Unique workspace ID and user ID pair, role, status and access revision. |
| Invitation | Workspace, intended email, intended role, inviter, expiry, status and provider reference or single-use secret digest. |
| Session | Server-side reference to user, issue time, last activity, absolute expiry and revocation status. |

Keep identity separate from membership so a future project can assign different roles to the same user. Use immutable IDs for authorization. Do not bind existing accounts solely by an unverified email match. Use one authoritative membership store after migration.

The existing maximum **10-day execution and report retention** stays in effect. It does not expire active accounts, memberships or workspace configuration. Remove expired session and invitation secrets. Keep credentials out of execution records, test evidence and logs.

### Access boundaries

- Protect private pages and API handlers on the server. Validate identity, session, active membership and permission on every protected request. Hiding a button is only a usability measure.
- Public entry points are login, invitation acceptance, password recovery and their required callbacks. Review the existing public command preview at `/api/executions` separately. It must never expose private data or enqueue a job.
- Require member authorization for `/api/runs/history`, `report`, `enqueue` and each `settings` action. Check report access again on download, including direct links.
- Keep `claim`, `heartbeat`, `inventory`, `update` and `publish` under `/api/runs/` restricted to the runner. Preserve lease checks. Reject member sessions on runner routes and runner credentials on member routes.
- Return HTTP 401 for missing, expired or revoked sessions and 403 for insufficient permissions. If membership checks are unavailable, fail closed and offer retry.
- Prevent shared caching of private content. Clear cached member data and scope browser preferences to the current account when switching users.

### Proposed security defaults for review

| Control | Starting policy |
| --- | --- |
| Password | Minimum 15 characters while MFA is absent. Support at least 64 characters, spaces and Unicode. Reject known compromised passwords where supported. Never truncate. |
| Standard session | Session cookie, 30 minutes of inactivity and an 8-hour absolute maximum. |
| Remember me | Persistent cookie, 24 hours of inactivity and a 7-day absolute maximum. |
| Invitation | Single use, expires after 24 hours. Resending replaces the prior link. |
| Password reset | Single use, expires after 30 minutes. A reset cannot grant a role or activate an invitation. |

These are product proposals. Verify provider capabilities and plan limits before adoption. Enforce missing expiry and revocation checks on the server. A still-valid provider access token alone must not restore revoked access.

Use HTTPS, Secure and HttpOnly session cookies with an appropriate SameSite policy. Rotate sessions on authentication and privilege changes. Protect cookie-authenticated mutations against CSRF. Rate-limit login, recovery, invitation and resend requests by account and source. Use only approved callback origins and internal return paths. Never log passwords, session cookies or complete invitation and recovery URLs. Require explicit confirmation before consuming an emailed link so mail scanners cannot activate an account.

### Provider setup checklist

If Supabase is selected, complete these steps in an isolated test environment first.

1. Configure email/password authentication and [disable public signup](https://supabase.com/docs/guides/auth/general-configuration). Test the administrator invitation path with signup disabled.
2. Configure exact approved activation and recovery URLs for each environment. Keep production credentials and data out of preview deployments.
3. Configure a verified sender and [production SMTP delivery](https://supabase.com/docs/guides/auth/auth-smtp). Test invitations, resends, recovery and delivery failures with external test addresses. Check sending limits and costs.
4. Restrict administrative credentials to server-side secret storage. Restrict database access to authorized records. Keep runner secrets separate.
5. Validate [password flows](https://supabase.com/docs/guides/auth/passwords) and [session behavior](https://supabase.com/docs/guides/auth/sessions) against the proposed defaults. Review [OWASP authentication guidance](https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html).

## Migration and rollback

1. Back up workspace configuration securely. Record member roles and disabled states. Capture a sample of existing execution IDs and reports for regression checks.
2. Rehearse migration in staging. Resolve duplicate emails and approve role mappings. Do not convert access keys into passwords.
3. Activate the first admin and verify admin recovery. Invite existing users individually. Preserve disabled memberships and require fresh invitations for pending users.
4. Verify sign-in, role checks and runner communication. At cutover, remove the Connect form and disable the human bearer-token path on the server. Retire `TESTMATE_OPERATOR_TOKEN`, `TESTMATE_ADMIN_TOKEN` and member access keys. Retain `TESTMATE_RUNNER_TOKEN`.
5. Confirm old keys fail, existing reports open for authorized members and a new execution completes. Update the portal setup guide and operational instructions.

**Rollback trigger:** administrators cannot sign in, permissions are incorrect or runner communication fails. Restrict portal access, pause new membership changes and restore the last verified release and compatible membership data. Reconcile revocations before reopening access. If legacy access is temporarily necessary, issue fresh restricted credentials through the deployment owner. Never silently reactivate retired keys or disabled users.

## Acceptance checklist

- [ ] A first administrator activates once. A second visitor cannot claim ownership.
- [ ] Public signup fails through both the UI and provider API. Valid invitations work. Expired, replaced, revoked and reused links fail.
- [ ] Login handles correct, incorrect, unknown and disabled accounts without leaking membership information.
- [ ] Password visibility, autofill, keyboard navigation, validation and mobile layouts work.
- [ ] Remember me, expiry, sign-out, browser Back and account switching preserve privacy.
- [ ] Reset and change-password flows invalidate prior sessions on a second device. Old passwords fail.
- [ ] Every role passes its allowed actions and fails forbidden direct API requests. A Viewer cannot enqueue tests.
- [ ] Role changes, disablement, removal and session revocation take effect on the next request. The last admin remains protected.
- [ ] Email delivery failures can be retried. Rate limits and untrusted redirect attempts are handled safely.
- [ ] Legacy human credentials fail after cutover. The runner can still claim, update and publish a real test execution.
- [ ] History, environments, retention and private Allure access survive migration. Anonymous report requests fail.

## Before production rollout

Validate SMTP delivery, administrator ownership, backup recovery, QA grants and session lifetimes before production cutover.
