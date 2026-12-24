# Run TestMate on your PC

The portal, accounts, history and reports stay on your computer. There is no storage quota and nothing to pay. The Vercel site is separate and does not share accounts or history with the PC.

## First setup

Install [Node 24](https://nodejs.org). In the portal folder:

```powershell
npm ci
npm run build
npm run pc:setup -- you@example.com
npm run pc
```

`pc:setup` creates the private `.env.local` file with fresh secrets. It never changes an existing file, so skip that step if you already have one for `http://127.0.0.1:3000`.

Leave that window open. In a second window create your administrator account:

```powershell
node --env-file=.env.local scripts/invite-admin.mjs
```

Emails are saved as files in `.testmate\outbox` instead of being sent. Open the newest file, copy the activation link into your browser and choose a password. Delete the file afterwards. Then remove the `TESTMATE_SETUP_SECRET` line from `.env.local` and restart.

Connect the automation project by setting these in its `.env.runner`, using the same runner token as `.env.local`, and run `npm run agent`:

```text
TESTMATE_URL=http://127.0.0.1:3000
TESTMATE_RUNNER_TOKEN=...
```

## Every day

Double-click `scripts\start-testmate.cmd` and open http://127.0.0.1:3000. To start it when you sign in to Windows, press Win+R, enter `shell:startup` and place a shortcut to that file there. Set Windows not to sleep while tests are running.

After downloading a new version, stop the portal, then run `npm ci` and `npm run build` before starting it again.

## Backups

The portal copies accounts and settings when it starts and every six hours. It keeps one copy for each of the last ten days it ran, in `.testmate\backups`. Set `TESTMATE_BACKUP_DIR` in `.env.local` to a folder on another drive to survive a disk failure. Backups contain password hashes, so keep the folder private. Execution history and reports are not backed up, because they expire within ten days.

To restore, stop the portal, copy the chosen `workspace-<date>.json` over `.testmate\workspace.json` and start again.

## Let other computers connect

Do this only when colleagues need access. The portal itself keeps listening on this PC only, and [Caddy](https://caddyserver.com/download), a free program, provides HTTPS in front of it.

1. Copy `scripts/Caddyfile.example` to `Caddyfile` outside the repository. Replace the name with one your network resolves to this PC. Run `caddy run` in that folder and allow port 443 through Windows Firewall for private networks only.
2. In `.env.local` set `TESTMATE_ORIGIN` to `https://` followed by that name, without a trailing slash, and add `TESTMATE_TRUST_PROXY=1` so that sign-in limits apply to each visitor. Restart the portal.
3. Set `SMTP_URL` (`smtps://`) and `SMTP_FROM`. The outbox works only on this PC, so invitations need a real mail account.
4. Caddy creates its own certificate authority. Install its `root.crt` as a trusted root on each visiting computer. On Windows it is in `%AppData%\Caddy\pki\authorities\local`. Never share the `.key` files beside it.
5. On other computers that run an agent, set `NODE_EXTRA_CA_CERTS` to the path of `root.crt` in the system environment, not in `.env.runner`.

Do not open the port to the internet. For access from outside the office use the company VPN.
