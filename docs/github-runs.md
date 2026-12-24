# Runs on GitHub

New executions run on a free GitHub machine by default. Choose **Local** in the form to use the runner on your PC instead. TestMate never switches by itself: if GitHub cannot start a run, the run shows **Could not start** with a reason and a **Run locally** button.

The portal does all the asking, so it needs no public address. It starts the workflow, checks it every 15 seconds, copies the results and the Allure report into normal history, and deletes the copy on GitHub.

## Set up

1. Merge the **TestMate run** workflow into the main branch of the automation repository.
2. On GitHub open **Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token**.
   - Repository access: **Only select repositories**, then the automation repository.
   - Repository permissions: **Actions**, read and write. Nothing else.
   - Expiration: 90 days.
3. Add the key to `.env.local` on the PC that runs the portal, then restart the portal: `TESTMATE_GITHUB_TOKEN=<key>`. Never put it in Git, in chat or in Vercel.
4. In the automation repository set **Settings → Actions → General → Artifact and log retention** to 10 days.

Remove the key and restart to turn GitHub runs off. The form then looks as it did before.

| Variable | Use |
| --- | --- |
| `TESTMATE_GITHUB_TOKEN` | Turns GitHub runs on. Ignored on Vercel, which cannot check on runs in the background |
| `TESTMATE_GITHUB_PROJECTS` | Optional project keys separated by commas. The default is `main`. The key must also cover their repositories |
| `TESTMATE_GITHUB_API` | Optional API address, used by the tests |

The repository and branch come from **Workspace admin → Projects**.

## What to expect

- At most three runs are on GitHub at once. Others wait in the queue for up to an hour.
- Test results appear together when the run finishes. A local run shows each result as it happens.
- The browser is always hidden on GitHub.
- GitHub keeps testing while the PC is off. TestMate collects the results when it returns, for up to three days.
- When the answer from GitHub is lost, TestMate looks the run up by its ID and does not start it again.
- **Cancel run** works for both places. A local runner stops at its next update, so tests that take a second or two may still finish. Their results are not kept.
- Finished GitHub runs and their logs are deleted once they pass the project's history limit.

## Privacy

While the automation repository is public, anyone signed in to GitHub can open the logs, the test addresses and, until TestMate collects them, the results. Use GitHub runs for demo sites only, or make the repository private first.

In **Environments → Edit**, tick **Local only** for an internal application. Obvious private addresses such as `192.168.x.x` or `*.local` are refused without it. Other internal names are not recognised.
