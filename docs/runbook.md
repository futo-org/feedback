# Runbook

For the person on call. Alerts arrive through Rootly: `critical` is high urgency, `warning` is medium.

The most important facts:

- Submits need R2 and the intake queue, and those from the form on this site also need Turnstile. They do not need D1 or the sign-in provider.
- Staff pages and API keys need D1. Only signing in needs the sign-in provider.
- A report that got a `201` is on the queue. When D1 is down it waits there, or in the dead-letter lane, for days.

## Before you start

Commands run from the root of a clone of `futo-org/feedback` with `mise trust` done. **[Cloudflare]** marks a command or step that needs rights on the FUTO Cloudflare account. **[GitHub]** needs write access to the repository. **[1Password]** needs the 1Password CLI, signed in to `immich.1password.com` in the terminal that runs the command: `eval "$(op signin --account immich.1password.com)"`.

The Cloudflare commands use these variables. Create the API token in the Cloudflare dashboard with edit rights on D1, Queues, Workers R2 Storage and Workers Scripts. Use `dev` or `pr-<N>` names in `RESOURCE` and `BUCKET` for another environment.

```sh
export CLOUDFLARE_ACCOUNT_ID=<account id>
export CLOUDFLARE_API_TOKEN=<token>
export RESOURCE=feedback-prod
export BUCKET=feedback-attachments-prod
export API=https://api.cloudflare.com/client/v4/accounts/$CLOUDFLARE_ACCOUNT_ID
wr() { mise exec -- pnpm --silent --filter feedback-server exec wrangler "$@"; }
```

`wr` runs in `server/`, so give it absolute file paths, as the commands below do with `$PWD`.

| Environment | Worker, D1 database   | Bucket                            | Queues                                                                 |
| ----------- | --------------------- | --------------------------------- | ---------------------------------------------------------------------- |
| prod        | `feedback-prod`       | `feedback-attachments-prod`       | `feedback-prod-intake`, `feedback-prod-intake-dead-letter`             |
| dev         | `feedback-dev`        | `feedback-attachments-dev`        | `feedback-dev-intake`, `feedback-dev-intake-dead-letter`               |
| preview     | `feedback-dev-pr-<N>` | `feedback-attachments-dev-pr-<N>` | `feedback-dev-pr-<N>-intake`, `feedback-dev-pr-<N>-intake-dead-letter` |

| Look at    | Where                                                                               |
| ---------- | ----------------------------------------------------------------------------------- |
| Dashboard  | Grafana, "Feedback overview", `/d/feedback-overview`                                |
| Traces     | the "Traces" link on that dashboard                                                 |
| Logs       | **[Cloudflare]** dashboard, Workers & Pages, the Worker, Observability; kept 7 days |
| Deploys    | `gh run list --repo futo-org/feedback --workflow build.yml --branch main --limit 5` |
| Cloudflare | https://www.cloudflarestatus.com                                                    |

The logs hold only what the Worker writes itself. Cloudflare's own log of each request is off, because it holds the visitor's address. For requests, use the dashboard and the traces.

First check for every alert:

```sh
curl -sS -w '\n%{http_code}\n' https://feedback.futo.tech/health
curl -sS -w '\n%{http_code}\n' https://feedback.futo.tech/v1/config
```

`/health` proves that the Worker runs. It does not check D1, R2 or the queues.

## Alerts

The label `env` says which environment. dev is not urgent. `feedback-heartbeat` has no `env`: it fires when no environment that reports to that o11y stack sent a heartbeat, and prod has a stack of its own.

### feedback-heartbeat (critical)

**Means:** the Worker has sent no heartbeat for 15 minutes. It is down, its cron stopped, or its metrics do not arrive. In the last case no other alert can fire.

**Check:**

1. `/health`, as above.
2. The Worker's logs, for lines that start with `o11y:`. They show the gateway's answer.
3. The dashboard. If other panels have new data, only the cron stopped.

**Fix:**

- `/health` fails after a deploy: [roll back](#roll-back-a-release).
- `/health` fails without a deploy: check Cloudflare's status.
- `o11y:` lines with `401` or `403`: the metrics token is wrong, so [rotate it](#rotate-a-secret).
- `o11y:` lines with a timeout or 5xx: the gateway is down. Tell the owners of `immich-app/futo-o11y-platform`. The service itself works.
- Only the cron stopped: redeploy `main` with the command under [Rotate a secret](#rotate-a-secret).

### feedback-submit-errors (critical)

**Means:** over 5% of submits, and at least 3, answered 5xx in 15 minutes. People lose reports.

**Check:**

1. "Slowest operations (p95)" on the dashboard, for Turnstile, R2 or the queue.
2. A failed `POST /v1/submit` in the traces, and the Worker's logs at that time.
3. The time of the last deploy.

**Fix:**

- It started with a deploy: [roll back](#roll-back-a-release).
- `503 "Verification unavailable"`: Turnstile is down. Only the form on this site is affected, because apps send no token. Check Cloudflare's status and wait. There is no switch to turn it off in the form: not built.
- `503 "Submit unavailable"`: R2 or the intake queue fails. Check Cloudflare's status and wait.
- `500`: a bug. Roll back, or fix it on `main`.

A log line `Report <id> may not be queued` means the files of that report are in R2, but the report may be lost. The person saw an error and can send it again.

### feedback-errors (warning)

**Means:** over 5% of all requests, and at least 3, answered 5xx in 15 minutes.

**Check:**

1. Whether `feedback-submit-errors` fires too. If so, start there.
2. "Requests per minute by route" and the traces, for the route that fails.
3. The time of the last deploy, and D1 on Cloudflare's status.

**Fix:** roll back when it started with a deploy. When D1 is down, wait: staff pages fail, submits still work, and reports arrive when D1 is back. When D1 is full, see [the 10 GB limit](#the-10-gb-limit).

### feedback-submit-slow (warning)

**Means:** the p95 of submit has been over 500 ms for 15 minutes.

**Check:**

1. "Slowest operations (p95)". Turnstile and R2 are the usual causes.
2. Cloudflare's status.
3. The time of the last deploy.

**Fix:** wait when Turnstile or R2 is slow. Roll back when no operation is slow and it started with a deploy.

### feedback-dependency-down (warning)

**Means:** the check of one dependency, named in the label `dependency`, has failed for 10 minutes. The cron checks `d1`, `r2`, `queue` and `issuer` every 5 minutes and gives each 3 seconds. Turnstile is not checked.

**Check:**

1. Whether `feedback-submit-errors` fires too. If so, treat it as critical.
2. The provider's status: Cloudflare's for `d1`, `r2` and `queue`. For `issuer` see [Sign-in outage](#sign-in-outage).
3. The Worker's logs, for a refused credential.

**Fix:** wait for the provider, or [rotate the credential](#rotate-a-secret). For the sign-in provider see [Sign-in outage](#sign-in-outage).

### feedback-intake-stalled (warning)

**Means:** the oldest report in the intake queue has waited over 10 minutes. Submits still answer `201`, but staff do not see the new reports. Nothing is lost for 14 days. Usually the queue has no consumer after a deploy, or its delivery is paused.

**Check:**

1. Whether somebody is [restoring the database](#restore-to-an-earlier-time). That pauses the queue on purpose.
2. **[Cloudflare]** The queue's consumer and whether it is paused:

   ```sh
   curl -sS -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" "$API/queues?name=$RESOURCE-intake" | jq '.result[] | {consumers: .consumers_total_count, paused: .settings.delivery_paused}'
   ```

3. "Intake messages by outcome" on the dashboard. No bars mean that nothing takes reports off the queue.
4. The Worker's logs, for the error of the queue consumer, and the time of the last deploy.

**Fix:**

- `consumers` is 0: redeploy `main` with the command under [Rotate a secret](#rotate-a-secret). If the deploy of `main` caused it, [roll back](#roll-back-a-release).
- `paused` is `true`: resume it. A redeploy may not, because Terraform does not set this.

  ```sh
  wr queues resume-delivery "$RESOURCE-intake"
  ```

- The consumer runs and fails: repair the cause, or [roll back](#roll-back-a-release) when it started with a deploy.

The waiting reports are stored by themselves afterwards, and "Intake backlog" on the dashboard falls to 0.

### feedback-intake-slow (warning)

**Means:** a report took over 5 minutes from submit to stored in the last 15 minutes. It normally takes seconds. The report is stored now, so nothing is lost, but staff saw it late.

**Check:**

1. "Intake messages by outcome" on the dashboard. `retried` means that attempts to store failed.
2. "Intake backlog". Reports that still wait will be late too.
3. "Submits by project", for more reports than the queue takes at once. See [feedback-submit-flood](#feedback-submit-flood-warning).
4. The Worker's logs, for the error of the queue consumer.

**Fix:** none when the retries stopped and the backlog is 0. It also fires after a [restore](#restore-to-an-earlier-time) that paused the queue. Otherwise repair what the error names, or [roll back](#roll-back-a-release) when it started with a deploy. The alert clears 15 minutes after the last late report.

### feedback-dead-letter-lane (warning)

**Means:** a report failed 5 fast retries in the last 90 minutes and is in the dead-letter lane. Nothing is lost. It is retried every hour for 4 days.

**Check:**

1. "Dead-letter lane by outcome" on the dashboard: `stored` is good, `retried` will try again, `unreadable` needs a person.
2. The Worker's logs, for the error of the queue consumer.
3. D1: its state on Cloudflare's status, and its [size](#the-10-gb-limit).

**Fix:** repair the cause. The lane stores the reports within the hour. For `unreadable`, or to go faster, see [Dead-letter lane](#dead-letter-lane). The alert clears 90 minutes after the last attempt.

### feedback-dead-letter-stuck (critical)

**Means:** R2 has held files under `dead-letter/` for a day. Each is a report that staff cannot see. The count stops at 1,000.

**Check:**

1. The files, see [Look](#look).
2. The Worker's logs, for the error of the queue consumer.
3. The age of the oldest file. The hourly retries stop after 4 days, and R2 deletes the file after 90 days.

**Fix:** repair the cause, then [replay](#replay) what the lane does not store by itself.

### feedback-submit-flood (warning)

**Means:** over 900 reports were accepted in 15 minutes, 1 per second. The service handles that easily, but every report takes room in D1 and up to 15 MiB in R2. One address gets at most 75 through in that time, so it is many addresses, or an app that submits in a loop.

**Check:**

1. "Submits by project" on the dashboard, for the project it names and whether it is still going on.
2. The newest reports in `/admin`, for what they share: the address, the title, the text or the app version.
3. The size of D1 and how fast it grows, see [the 10 GB limit](#the-10-gb-limit). At 1 per second, reports made to be large fill it in under two days.

**Fix:**

- Spam: block the source with a WAF rule in the Cloudflare dashboard for `futo.tech`. Then remove what arrived: [from one address](#remove-spam-from-one-address), or [all at once](#purge-a-flood-at-once) when it came from many.
- An app in a loop: tell its developers, and block it the same way until they have a fix.
- Real reports, after a bad release of an app: do nothing here. The alert ends within 15 minutes after the rate drops.

### feedback-database-size (warning)

**Means:** D1 is over 70% of its 10 GB limit.

**Check:**

1. The size, see [the 10 GB limit](#the-10-gb-limit).
2. How fast it grows.
3. "Submits by project" on the dashboard, for a flood.

**Fix:** see [the 10 GB limit](#the-10-gb-limit).

### feedback-purge-stopped (warning)

**Means:** the cron reports its heartbeat, but no purge has finished for an hour. Reports deleted over 30 days ago and sessions that have ended stay in D1 and R2. Staff and users see nothing wrong.

**Check:**

1. Whether `feedback-dependency-down` fires too. If so, start there.
2. The Worker's logs, for the error of the purge. It names D1 or R2.
3. "Requests per minute by route" on the dashboard. If it is empty too, the purge is fine and the counters do not reach the gateway: see [feedback-heartbeat](#feedback-heartbeat-critical).

**Fix:** when D1 or R2 is down, wait. The next run that finishes catches up, 250 reports every 5 minutes. When every run fails on the same report, give the developers the error from the logs. Nothing is lost meanwhile: the purge only removes.

## Dead-letter lane

| Path in the bucket                      | What it is                                   | Retried by itself     |
| --------------------------------------- | -------------------------------------------- | --------------------- |
| `dead-letter/<report id>.json`          | a report that D1 did not take                | every hour for 4 days |
| `dead-letter/invalid/<message id>.json` | a message whose shape the Worker cannot read | never                 |

The lane deletes the file when the report is stored.

### Look

**[Cloudflare]** Open R2 in the dashboard, then the bucket, then `dead-letter/`. This lists the same files:

```sh
curl -sS -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" "$API/r2/buckets/$BUCKET/objects?prefix=dead-letter/" | jq -r '.result[] | [.last_modified, .key] | @tsv'
```

**[Cloudflare]** Read one report. It can hold a contact email and holds the IP address of the client, so delete your copy afterwards.

```sh
export REPORT=<report id>
wr r2 object get "$BUCKET/dead-letter/$REPORT.json" --remote --file "$PWD/dead-letter.json"
jq . dead-letter.json
```

**[Cloudflare]** See whether D1 has it:

```sh
wr d1 execute "$RESOURCE" --remote --command "SELECT id, created_at, status FROM feedback WHERE id = '$REPORT'"
```

### Replay

Repair the cause first. A replay sends the file to the intake queue. Sending a report twice is safe, because a stored id is ignored.

1. **[Cloudflare]** Get the queue's id:

   ```sh
   wr queues info "$RESOURCE-intake"
   export QUEUE_ID=<queue id>
   ```

2. For a file under `invalid/`, correct `dead-letter.json` by hand. The Worker's log names the wrong fields, and `server/src/dtos/intake.dto.ts` has the shape. Keep the `id`: the report's files in R2 are stored under it.

3. **[Cloudflare]** Send it:

   ```sh
   jq '{body: .}' dead-letter.json | curl -sS -X POST "$API/queues/$QUEUE_ID/messages" -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" -H 'Content-Type: application/json' --data @-
   ```

4. Check that D1 has the report, with the query above.

5. **[Cloudflare]** Delete the file. A replay does not delete it.

   ```sh
   wr r2 object delete "$BUCKET/dead-letter/$REPORT.json" --remote
   rm dead-letter.json
   ```

A replay of all files with one command is not built.

### Drop

Drop a file only when D1 has the report, or when it is a test or spam. Delete it with step 5. If D1 does not have the report, its attachments stay under `feedback/<report id>/`; delete those in the dashboard too.

If you are not sure, leave it. It costs nothing and stays 90 days.

## Roll back a release

1. Find the last good commit:

   ```sh
   gh run list --repo futo-org/feedback --workflow build.yml --branch main --status success --limit 5 --json headSha,createdAt,displayTitle
   ```

2. **[GitHub]** Redeploy it. It must be the full SHA of a commit on `main`.

   ```sh
   gh workflow run build.yml --repo futo-org/feedback --ref main -f commit=<full sha>
   ```

3. Watch it:

   ```sh
   gh run watch --repo futo-org/feedback
   ```

4. Open `/admin/settings`. **About** shows the commit that runs, after a reload.
5. Revert the bad commit on `main`. Otherwise the next merge ships it again.

The run tests `main`, builds the web app and the Worker from the old commit, deploys dev, then prod. If the tests on `main` fail, the rollback stops there.

**[Cloudflare]** When prod is down and the run takes too long, or its tests fail, switch the Worker to an earlier version at once. The next deploy undoes this, so do the steps above as well.

```sh
wr deployments list --name "$RESOURCE"
wr rollback <version id> --name "$RESOURCE"
```

| Not rolled back                               | What to do                                                                                                |
| --------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| D1 migrations                                 | write a new migration; the old code must work with the new schema                                         |
| reports, comments, attachments and typed data | see [Database](#database)                                                                                 |
| queued messages                               | an old Worker puts a shape it does not know under `dead-letter/invalid/`; [replay](#replay) after the fix |
| Terraform resources, such as the queues       | come from `main`; revert the commit                                                                       |

## Database

### Restore to an earlier time

D1 keeps 30 days of history. A restore overwrites the database in place and stops running queries. It also restores the search index, sessions and API keys: a key that was deleted since then works again, and a deleted report is back. It loses every report, status change and comment since that time. So save the reports, the keys and the deletes first.

1. **[Cloudflare]** Stop the queues from writing. Submits still work, and messages wait up to 14 days. `feedback-intake-stalled` fires when this takes over 15 minutes.

   ```sh
   wr queues pause-delivery "$RESOURCE-intake"
   wr queues pause-delivery "$RESOURCE-intake-dead-letter"
   ```

2. **[Cloudflare]** Save the reports that were stored since then, as queue messages. A report is stored up to 18 days after it was sent: 14 days on the intake queue, then 4 in the dead-letter lane. So the export starts 18 days before `SINCE`, and step 7 changes nothing for a report that the restored database already has.

   ```sh
   export SINCE=2026-12-22T13:00:00.000Z
   wr d1 execute "$RESOURCE" --remote --json --command "
     SELECT json_object(
       'version', 1, 'id', id, 'createdAt', created_at, 'project', project, 'kind', kind, 'category', category,
       'title', title, 'description', description, 'appVersion', app_version, 'platform', platform,
       'contactEmail', contact_email, 'traceId', trace_id, 'clientIp', client_ip,
       'attachments', json((
         SELECT json_group_array(json_object('id', id, 'fileName', file_name, 'contentType', content_type, 'size', size))
         FROM attachment WHERE feedback_id = feedback.id
       ))
     ) AS message
     FROM feedback
     WHERE created_at >= strftime('%Y-%m-%dT%H:%M:%fZ', '$SINCE', '-18 days') AND deleted_at IS NULL
     ORDER BY seq" | jq -c '.[0].results[].message | fromjson | {body: .}' > messages.jsonl
   wc -l messages.jsonl
   ```

3. **[Cloudflare]** Save the API keys that exist now and the reports that were deleted since then. Go on only when both files hold a list, `[]` when there is nothing.

   ```sh
   wr d1 execute "$RESOURCE" --remote --json --command "SELECT id, permissions FROM api_key" | jq -c '.[0].results' > keys.json
   wr d1 execute "$RESOURCE" --remote --json --command "
     SELECT id, deleted_at AS deletedAt FROM feedback
     WHERE deleted_at >= strftime('%Y-%m-%dT%H:%M:%fZ', '$SINCE', '-1 day')" | jq -c '.[0].results' > deleted.json
   jq length keys.json deleted.json
   ```

4. **[Cloudflare]** Restore. Write down the bookmark it prints for the state before the restore: restoring to that bookmark undoes this step.

   ```sh
   wr d1 time-travel info "$RESOURCE" --timestamp "$SINCE"
   wr d1 time-travel restore "$RESOURCE" --timestamp "$SINCE"
   ```

5. **[Cloudflare]** Right after it, delete again what the restore brought back. Until this is done, a deleted key and an ended session work. It signs everyone out, deletes each key that is not in `keys.json`, gives the others the permissions they had, and deletes the saved reports with their old date, so the cron still removes them on time.

   ```sh
   wr d1 execute "$RESOURCE" --remote --command "
     DELETE FROM session;
     DELETE FROM api_key WHERE id NOT IN (SELECT value ->> 'id' FROM json_each('$(cat keys.json)'));
     UPDATE api_key SET permissions = saved.value ->> 'permissions'
     FROM json_each('$(cat keys.json)') AS saved WHERE api_key.id = saved.value ->> 'id';
     SELECT (SELECT COUNT(*) FROM session) AS sessions, (SELECT COUNT(*) FROM api_key) AS keys"
   jq -c 'range(0; length; 500) as $first | .[$first:$first + 500]' deleted.json | while IFS= read -r reports; do
     wr d1 execute "$RESOURCE" --remote --command "
       UPDATE feedback SET
         deleted_at = saved.value ->> 'deletedAt', updated_at = saved.value ->> 'deletedAt',
         update_seq = (SELECT MAX(update_seq) FROM feedback) + 1 + saved.key
       FROM json_each('$reports') AS saved
       WHERE feedback.id = saved.value ->> 'id' AND feedback.deleted_at IS NULL;
       DELETE FROM feedback_search WHERE rowid IN (
         SELECT seq FROM feedback WHERE id IN (SELECT value ->> 'id' FROM json_each('$reports'))
       );
       SELECT COUNT(*) AS stillThere FROM feedback
       WHERE deleted_at IS NULL AND id IN (SELECT value ->> 'id' FROM json_each('$reports'))" < /dev/null
   done
   ```

   `sessions` must be 0, `keys` at most the number in `keys.json`, and `stillThere` 0 every time. It is safe to run again. Steps 3 and 5 were tried on a local database, a restore on Cloudflare was not.

6. **[Cloudflare]** Start the queues again:

   ```sh
   wr queues resume-delivery "$RESOURCE-intake"
   wr queues resume-delivery "$RESOURCE-intake-dead-letter"
   ```

7. **[Cloudflare]** Send the saved reports to the intake queue. They come back as `open`.

   ```sh
   wr queues info "$RESOURCE-intake"
   export QUEUE_ID=<queue id>
   while IFS= read -r message; do
     printf '%s' "$message" | curl -sS -X POST "$API/queues/$QUEUE_ID/messages" -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" -H 'Content-Type: application/json' --data @- | jq -c .success
   done < messages.jsonl
   ```

8. Count the reports in `/admin/feedback`, then delete `messages.jsonl`, `keys.json` and `deleted.json`. The first holds contact emails and IP addresses.

A key made since that time is gone and has to be made again. Bringing back status changes and comments since that time is not built, and a comment that was deleted since then is back. Scripts that follow the `updated` order must start again without a cursor.

### Export

D1 refuses to export a database that has a virtual table, and the search index `feedback_search` is one (FTS5). Export the other tables by name. Requests to the database wait while an export runs, so do it at a quiet time. The file holds contact emails and IP addresses.

**[Cloudflare]**

```sh
wr d1 export "$RESOURCE" --remote --no-schema --table feedback --table attachment --table comment --table api_key --output "$PWD/feedback.sql"
```

If D1 refuses this too, use Time Travel, or drop `feedback_search`, export, create the table again with `server/migrations/0002_feedback_search.sql` and build the index as below. Search and the queue consumer fail while the table is gone.

A scheduled export, or a copy outside Cloudflare, is not built. Time Travel is the only backup of D1. R2 has no backup.

### Load an export into an empty database

**[Cloudflare]** The database must have the tables, from a deploy, and no reports.

```sh
wr d1 execute "$RESOURCE" --remote --file "$PWD/feedback.sql"
wr d1 execute "$RESOURCE" --remote --command "
  DELETE FROM feedback_search;
  INSERT OR REPLACE INTO feedback_search (rowid, title, description, project, kind, category, status, close_reason)
  SELECT seq, title, description, hex(project), hex(kind), hex(category), hex(status), hex(close_reason)
  FROM feedback WHERE deleted_at IS NULL"
```

The second command builds the search index. It is the statement in `server/src/schema/search-index.ts`; without it the admin list with a filter or a search is empty. A D1 statement may run for 30 seconds. For a large database, run the insert in parts with `AND seq BETWEEN <first> AND <last>`.

### The 10 GB limit

A D1 database cannot be larger than 10 GB, and Cloudflare does not raise this. An ordinary report takes about 2.6 KB, so about 3.8 million fit. A report made to be large takes about 65 KB, with its search entry, so about 154,000 of those fill it. When D1 is full, new reports go to the dead-letter lane, and staff cannot sign in or change reports. Submits still answer `201`.

**[Cloudflare]** Look at the size and at what arrives:

```sh
wr d1 info "$RESOURCE"
wr d1 execute "$RESOURCE" --remote --command "SELECT project, count(*) AS reports FROM feedback WHERE created_at >= strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-1 day') GROUP BY project ORDER BY reports DESC"
```

The second command reads the whole table.

- **A flood:** the rate limit is per IP address, and it is all that holds a report without a Turnstile token. Block the source with a WAF rule in the Cloudflare dashboard for `futo.tech`. Turnstile's settings are in Terraform. To remove what already arrived, see [Remove spam from one address](#remove-spam-from-one-address), or [Purge a flood at once](#purge-a-flood-at-once) when the room is needed now.
- **An API key that writes comments:** see [Remove the comments of one API key](#remove-the-comments-of-one-api-key). A report full of comments takes up to 2.4 MB, so about 4,200 of those fill the database.
- **Normal growth:** tell the developers at 70%. That leaves room for about 1.1 million reports.

Deleting a report in `/admin` hides it at once, and the cron removes it for good 30 days later, up to 250 reports every 5 minutes. Locally that frees room inside the database file without making the file smaller, so do not count on a purge to clear this alert. Archiving old reports and splitting the database are not built.

Restoring a deleted report is not built. Within the 30 days its row and files still exist: bringing it back means clearing `deleted_at`, giving it the highest `update_seq` plus one and adding its search row again. Those steps have not been rehearsed. After the purge, Time Travel may still hold the rows for up to 30 days, but the files are gone.

When a purge fails, the Worker logs the error and the next run continues. `feedback-purge-stopped` fires when no run finishes for an hour.

### Purge a flood at once

This removes reports for good, without the 30 days. Only a [restore](#restore-to-an-earlier-time) brings their rows back, and nothing brings back their files. Stop the source first, and wait until "Intake backlog" on the dashboard is 0, or the rest of the flood is stored afterwards. The steps were tried on a local database, not on one that is full.

1. **[Cloudflare]** Describe the flood in SQL and look at what matches. `created_at`, `client_ip`, `project`, `title` and `description` are the useful columns. The titles are 20 random ones: read them, and make the description narrower until no real report is among them.

   ```sh
   export FLOOD="created_at >= '2026-12-23T10:00:00.000Z' AND created_at < '2026-12-23T12:00:00.000Z' AND client_ip = '192.0.2.1'"
   wr d1 execute "$RESOURCE" --remote --command "
     SELECT COUNT(*) AS reports, COUNT(DISTINCT client_ip) AS addresses, MIN(seq) AS firstSeq, MAX(seq) AS lastSeq,
       (SELECT MAX(update_seq) FROM feedback) AS lastUpdate
     FROM feedback WHERE $FLOOD;
     SELECT id, client_ip, title FROM feedback WHERE $FLOOD ORDER BY random() LIMIT 20"
   ```

2. Fix the selection with the numbers from step 1, so that a report that arrives now is never in it. The report with the highest `update_seq` stays: without it the next change reuses its number and scripts that follow the `updated` order miss that change. Delete that one in `/admin`.

   ```sh
   export FLOOD="($FLOOD) AND seq BETWEEN <firstSeq> AND <lastSeq> AND update_seq < <lastUpdate>"
   ```

3. **[Cloudflare]** Save the names of the files. Only D1 knows which files belong to a report. Then write down the bookmark, which a restore needs.

   ```sh
   wr d1 execute "$RESOURCE" --remote --json --command "
     SELECT 'feedback/' || feedback_id || '/' || id AS key FROM attachment
     WHERE feedback_id IN (SELECT id FROM feedback WHERE $FLOOD)
     UNION ALL
     SELECT 'feedback/' || id || '/data.json' FROM feedback WHERE $FLOOD AND kind IS NOT NULL" | jq -r '.[0].results[].key' > files.txt
   wc -l files.txt
   wr d1 time-travel info "$RESOURCE"
   ```

4. **[Cloudflare]** Purge, 2,000 reports at a time, because a D1 statement may run for 30 seconds. It removes the attachment rows, the search entries and the reports; comments go with their report. It prints how many are left and ends at 0. After `failed`, run it again.

   ```sh
   while :; do
     left=$(wr d1 execute "$RESOURCE" --remote --json --command "
       DELETE FROM attachment WHERE feedback_id IN (SELECT id FROM feedback WHERE $FLOOD ORDER BY seq LIMIT 2000);
       DELETE FROM feedback_search WHERE rowid IN (SELECT seq FROM feedback WHERE $FLOOD ORDER BY seq LIMIT 2000);
       DELETE FROM feedback WHERE seq IN (SELECT seq FROM feedback WHERE $FLOOD ORDER BY seq LIMIT 2000);
       SELECT COUNT(*) AS reports FROM feedback WHERE $FLOOD" | jq '.[-1].results[0].reports')
     echo "${left:-failed}"
     [ "${left:-0}" -gt 0 ] || break
   done
   ```

5. **[Cloudflare]** Delete the files. The purge leaves them in R2: nobody can open them any more, but they are still stored, and the cron does not remove them because it finds files through the rows in D1. It prints each one that failed.

   ```sh
   while IFS= read -r key; do
     curl -sS -X DELETE "$API/r2/buckets/$BUCKET/objects/$key" -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" | jq -r --arg key "$key" 'select(.success | not) | "failed: \($key)"'
   done < files.txt
   ```

The room is free inside the database at once and new reports use it. Locally the file itself did not get smaller, so the size in `wr d1 info` may stay the same.

### Remove the comments of one API key

Deleting a key leaves its comments. Delete the key in `/admin/settings` first, or it goes on.

**[Cloudflare]** Find the id of the key, also of one that is already deleted:

```sh
wr d1 execute "$RESOURCE" --remote --command "
  SELECT author_id, author_name, COUNT(*) AS comments, COUNT(DISTINCT feedback_id) AS reports, MAX(created_at) AS last
  FROM comment WHERE author_type = 'api-key' GROUP BY author_id ORDER BY comments DESC"
```

**[Cloudflare]** Delete its comments, 5,000 at a time. This is for good. Comments are not in the search index and have no files. It prints how many are left and ends at 0.

```sh
export KEY_ID=<author_id>
while :; do
  left=$(wr d1 execute "$RESOURCE" --remote --json --command "
    DELETE FROM comment WHERE id IN (SELECT id FROM comment WHERE author_type = 'api-key' AND author_id = '$KEY_ID' LIMIT 5000);
    SELECT COUNT(*) AS comments FROM comment WHERE author_type = 'api-key' AND author_id = '$KEY_ID'" | jq '.[-1].results[0].comments')
  echo "${left:-failed}"
  [ "${left:-0}" -gt 0 ] || break
done
```

### Remove spam from one address

1. Open one of the reports in `/admin/feedback` and follow its **IP address**. The list then shows every report from that address, with any status. A report without that line has no stored address.
2. Read through the list. Several people can share one address: an office, a school, a mobile network or a VPN.
3. In the menu of the list, choose **Delete all from this address**. The question says how many reports go when the list shows them all: up to 50, or "more than 50". Confirm. It deletes every report from the address, also those that other filters hide. Keep the page open until it says how many were deleted. If it stops early, start it again: it continues with what is left.
4. If more keeps coming, block the address with a WAF rule in the Cloudflare dashboard for `futo.tech`. Deleting does not block anyone.

The match is exact. A sender with IPv6 can change address within their network, so look for the same text under other addresses too. The cron removes the reports for good after 30 days. Until then the restore notes above apply, one report at a time.

### Remove the comments of an API key

Deleting a key keeps its comments. **[Cloudflare]** Find the id of the key, then delete what it wrote:

```sh
wr d1 execute "$RESOURCE" --remote --command "SELECT author_id, author_name, count(*) AS comments FROM comment WHERE author_type = 'api-key' GROUP BY author_id, author_name ORDER BY comments DESC"
wr d1 execute "$RESOURCE" --remote --command "DELETE FROM comment WHERE author_type = 'api-key' AND author_id = '<key id>'"
```

Both read the whole table. Delete the key first, or it can go on writing.

## Rotate a secret

Deploys read secrets from 1Password. A new value counts after a deploy. **[GitHub]** This redeploys `main` to dev and prod:

```sh
gh workflow run build.yml --repo futo-org/feedback --ref main
```

| Secret                     | How to rotate                                                                                                                                                                                              | While it is wrong                                 |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| Metrics gateway token      | **[1Password]** The o11y platform owns it. After its owners change it, check `op://tf_dev/O11Y_VICTORIAMETRICS_VMAUTH_PASSWORD` or `op://tf_prod/...`, then redeploy.                                      | no metrics; `feedback-heartbeat` fires            |
| OIDC client secret         | Make a new secret for the client "Feedback" or "Feedback Dev" in the sign-in provider. **[1Password]** Put it in `op://tf/FUTO_ZITADEL_OAUTH_CLIENT_SECRET_FEEDBACK` or `..._FEEDBACK_DEV`, then redeploy. | sign-in fails with `failed`; open sessions go on  |
| Cloudflare deploy token    | Replace `cloudflare_account_token.feedback_deploy` in `immich-app/core-infra-tf`. Deploys read the new value from its state. No redeploy needed.                                                           | deploys and preview teardown fail; the site works |
| 1Password service accounts | Make a new token in 1Password. **[GitHub]** Set it with the command below. No redeploy needed.                                                                                                             | deploys and preview teardown fail; the site works |
| Terraform state connection | `op://tf/tf_state/postgres_conn_str`. Other projects use it, so its owners in `immich-app/core-infra-tf` rotate it. No redeploy needed.                                                                    | deploys and preview teardown fail; the site works |
| Turnstile secret           | Replace the widget, see below.                                                                                                                                                                             | submits fail with `403`                           |
| An API key                 | Create a new key in `/admin/settings`, change the script, then delete the old key.                                                                                                                         | that script gets `401`                            |
| Staff sessions             | Sign everyone out, see below. There is no session secret to rotate.                                                                                                                                        |                                                   |

**[GitHub]** Set a service account token. The command asks for the value. `OP_TF_PROD_ENV` is for prod and belongs to the `prod` environment. `OP_TF_DEV_ENV` is for dev and previews and belongs to the repository.

```sh
gh secret set OP_TF_PROD_ENV --repo futo-org/feedback --env prod
gh secret set OP_TF_DEV_ENV --repo futo-org/feedback
```

**[1Password]** Replace the Turnstile widget. This deploys what is in your checkout, so check out the commit that runs in prod first. Forms that are already open must be reloaded.

```sh
mise exec -- pnpm install --frozen-lockfile
mise exec -- pnpm build
cd deployment/modules/cloudflare/workers/feedback
ENVIRONMENT=prod mise run tg apply -replace='cloudflare_turnstile_widget.feedback[0]'
```

**[Cloudflare]** Sign everyone out:

```sh
wr d1 execute "$RESOURCE" --remote --command "DELETE FROM session"
```

API keys do not expire, and a list of when each was last used is not built. A key that gets `429` sent more than 120 requests in 60 seconds: slow the script down, or delete a key you do not trust in `/admin/settings`.

## Remove a staff member

Taking the role away stops the next sign-in only. An open session works until 12 hours after its sign-in and can still make API keys, and a key works until it is deleted. So go in this order.

1. Take the `feedback-admin` role away from the account in the sign-in provider.

2. **[Cloudflare]** Find the person's id. `name` and `email` are in `session` only while a session is open; a key keeps the id and the name of the person who made it.

   ```sh
   wr d1 execute "$RESOURCE" --remote --command "
     SELECT DISTINCT user_id, name, email FROM session;
     SELECT created_by_id, created_by_name, id, name, created_at FROM api_key ORDER BY created_by_id"
   ```

3. **[Cloudflare]** End their sessions first, then delete every key they made. Each script that uses one of those keys gets `401` from then on, so tell its owner to make a new key.

   ```sh
   export STAFF_ID=<user id>
   wr d1 execute "$RESOURCE" --remote --command "
     DELETE FROM session WHERE user_id = '$STAFF_ID';
     DELETE FROM api_key WHERE created_by_id = '$STAFF_ID';
     SELECT (SELECT COUNT(*) FROM session WHERE user_id = '$STAFF_ID') AS sessions,
       (SELECT COUNT(*) FROM api_key WHERE created_by_id = '$STAFF_ID') AS keys"
   ```

   Both numbers must be 0.

4. A key that somebody else made and this person knows is not on that list. [Rotate it](#rotate-a-secret).

Their comments stay.

## A fresh preview

A preview starts with the 68 sample reports and the API key `Triage agent`, which has no secret. The deploy that creates its database adds them, once. Later deploys leave the data alone, so real reports stay until the pull request closes.

To start again, which deletes every report of the preview, do one of these:

- Close the pull request, wait for `destroy.yml` to finish, and reopen it.
- **[GitHub]** Run the destroy workflow, wait for it to finish, and push a commit:

  ```sh
  gh workflow run destroy.yml --repo futo-org/feedback --ref main -f pr_number=<N>
  ```

If a deploy fails at `terraform_data.seed`, run the job again. The script writes nothing when the database already has the sample, and the sample never replaces a report that is already there.

## A preview that stays

Closing a pull request runs `destroy.yml`. It empties the preview's bucket and destroys the preview.

1. Read why it failed:

   ```sh
   gh run list --repo futo-org/feedback --workflow destroy.yml --limit 5
   gh run view <run id> --repo futo-org/feedback --log-failed
   ```

2. **[GitHub]** Run it again. This is safe to repeat, and enough when a file arrived after the bucket was emptied.

   ```sh
   gh workflow run destroy.yml --repo futo-org/feedback --ref main -f pr_number=<N>
   ```

3. **[Cloudflare]** If it still says that the bucket is not empty, open `feedback-attachments-dev-pr-<N>` in the dashboard, choose Settings, then Empty Bucket. Run step 2 again.

4. If a credential is refused, see [Rotate a secret](#rotate-a-secret).

Do not delete the Worker, database or queues by hand. Terraform keeps them in its state.

**[Cloudflare]** Find previews that stayed:

```sh
wr d1 list
```

Compare the `feedback-dev-pr-<N>` names with the open pull requests. A job that removes leftover previews is not built.

## Sign-in outage

Staff cannot sign in. Submits, API keys and open sessions work. `feedback-dependency-down` fires with `dependency="issuer"` after the provider has not answered for 10 minutes. A provider that answers and refuses the login raises no alert, because a failed sign-in is a redirect and not a 5xx.

The page `/sign-in-failed?reason=<reason>` shows the cause:

| Reason         | Cause and fix                                                                                                                                                      |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `unavailable`  | The provider does not answer. Check it with the command below, tell its owners and wait. The Worker's logs have the error.                                         |
| `failed`       | The provider refuses the login. Usually the client secret or the redirect URI is wrong, or D1 fails. [Rotate the secret](#rotate-a-secret), or correct the client. |
| `no-access`    | The account does not have the `feedback-admin` role. Grant it in the provider. If it hits everybody, the role claim changed.                                       |
| `expired`      | The login took over 5 minutes, or cookies are blocked. Try again.                                                                                                  |
| `rate-limited` | Over 20 sign-in requests in 60 seconds from one address. Wait a minute.                                                                                            |

```sh
curl -sS -w '\n%{http_code}\n' https://auth.internal.futo.org/.well-known/openid-configuration
```

The redirect URI of prod is `https://feedback.futo.tech/v1/auth/callback`.

D1 also has to work, because a new session is a row there. A D1 failure shows as `failed`, with an error in the Worker's logs.

Right after the provider changes its signing key, a sign-in can show `failed` for up to a minute. The Worker reads the keys again by itself.

During an outage:

- An open session lasts until 12 hours after its sign-in. Do not sign out.
- An API key that exists can read and update reports with the [triage API](../README.md#triage-api).
- A way to sign in without the provider is not built.
