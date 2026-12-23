# Feedback

A Cloudflare Worker that takes feedback reports and lets staff triage them, with a static web app. [README.md](README.md) has the setup, API, commands and deployment. [GLOSSARY.md](GLOSSARY.md) has the words to use in code and text.

## Where things are

- `server/src/`: `controllers` parse the request, `services` hold the logic, `repositories` are the only code that touches D1, R2, queues or the network. `constants.ts` has every limit.
- `packages/sdk/src/`: schemas and types shared by the server, the web app and other apps. A rule for an API field goes here.
- `web/src/`: the form and `/admin`, on `@immich/ui`.
- `deployment/modules/cloudflare/workers/feedback/`: the production resources. `server/wrangler.jsonc` is for local use only, so a new binding or queue setting goes in both.
- `docs/adr/`: decisions that are hard to reverse. `DECISIONS.md`: the others. `docs/runbook.md`: operations.

## Commands

`mise run dev` starts everything and `mise run dev:reset` deletes the local data. Other node tools go through mise: `mise exec -- pnpm <script>`.

Before a commit: `lint`, `format`, `check` and `test`. One server test file: `mise exec -- pnpm --filter feedback-server test <file>`.

## Rules

- Every repository query has a row in `server/src/query-plans.test.ts`.
- Migrations are edited in place until the first production deploy, then never again. Run `mise run dev:reset` after an edit: a local database does not run a changed file again.
- Every file in `server/migrations` runs again on a deploy that changes one. Use `IF NOT EXISTS` and `IF EXISTS`, put an `ALTER TABLE ... ADD` last in its file, and never copy or insert data in a migration.
- The code of an earlier commit can be redeployed on the current schema. A migration must not break it.
- A queue message has a `version`. A change to its shape keeps parsing the old version for as long as old messages can still be queued (18 days).
- A metric label is never `project`, `env`, `cluster`, `provider` or `region`. Those identify the deployment. A report's project is `feedback_project`.
- Label values come from a fixed list. A value taken from a request (a path, a project id) is mapped to a known value or to `other`.
- After a change in `o11y/`, run `MISE_ENV=o11y mise run o11y:render`. The local Grafana is on 9184.
- Tests that need the Worker run in workerd through `@cloudflare/vitest-plugin`. UI behaviour is tested in a real browser, in `e2e/`.
- A new runtime dependency, or a decision that would otherwise need a question, gets a row in `DECISIONS.md`.
- A change to a route, limit, alert or deploy step changes `README.md` or `docs/runbook.md` in the same commit.
- Deploy credentials are `op://` references in `deployment/.env`. Never put a value in the repository or in a workflow.
- Never delete the `feedback` row with the highest `update_seq`: the next change reuses the number and pollers miss it.
- A new dependency gets a check in `health.service.ts`, and the check has no side effects.
- After a change to the purge, run `mise exec -- pnpm --filter feedback-server measure:purge`. It needs `seed:scale` and a web build.
- After a change to the delete by address, run `mise exec -- pnpm --filter feedback-server measure:delete`. It needs `seed:scale`.

## Until the first pull request merges

- One branch, `feat/feedback-app`, with one commit. Amend it and push with `--force-with-lease`.
- An agent may push that branch to `futo-org/feedback`, keep one draft pull request open and read CI. It never merges, never deploys to prod and never pushes anywhere else.
