# feedback

A feedback service for FUTO and Immich projects. People send a report with a public form, which an app can open with everything filled in. Staff read and handle reports in `/admin`, and scripts do the same with an API key.

One Cloudflare Worker at `feedback.futo.tech` serves the form, the admin pages and the API.

[GLOSSARY.md](GLOSSARY.md) defines the words used here. [docs/runbook.md](docs/runbook.md) is for the person on call. [DECISIONS.md](DECISIONS.md) and [docs/adr/](docs/adr/) say why things are as they are.

## Quick start

Install [mise](https://mise.jdx.dev) and Docker with Compose. mise installs Node and pnpm at the right versions.

```sh
git clone https://github.com/futo-org/feedback.git
cd feedback
mise trust
mise run dev
```

It is ready when the output shows `Ready on http://localhost:8790` and `Local: http://localhost:5180/`. The first start downloads tools and packages.

1. Open http://localhost:5180 and send a report. Choose a project and a category, and fill in a description. The title is optional.
2. Open http://localhost:5180/admin and choose **Admin** on the "Feedback local sign in" page.
3. Choose the card of your project. Your report is at the top of the list, above the sample reports. Click it to open it.

The form loads Cloudflare's Turnstile script with its always-pass test keys, so sending a report needs an internet connection.

`Ctrl+C` stops the Worker and the web server. The mock sign in keeps running and the data stays. To stop it and delete the local data, press `Ctrl+C` first, then:

```sh
mise run dev:reset
```

| Port | What                                                                    |
| ---- | ----------------------------------------------------------------------- |
| 5180 | web dev server, sends `/v1` and `/health` to the Worker                 |
| 8790 | the Worker                                                              |
| 9180 | mock sign in                                                            |
| 9181 | local metrics gateway, only with the [local Grafana](#local-grafana)    |
| 9182 | local VictoriaMetrics, only with the local Grafana                      |
| 9183 | local VictoriaTraces, only with the local Grafana                       |
| 9184 | the local Grafana                                                       |
| 8791 | the Worker on the scale database, see [Scale database](#scale-database) |

## How it works

```text
form ── POST /v1/submit ──> Worker ── files, typed data ──> R2
                              │
                              └── message ──> intake queue ── batch ──> Worker ──> D1
                                                   │ after 5 retries
                                                   └──> dead-letter queue ── hourly ──> Worker ──> D1
                                                                             copy in R2 until stored
```

1. Submit checks the rate limit, the body and, when there is one, the Turnstile token.
2. It writes attachments and typed data to R2, puts a message on the intake queue and answers `201` with the report id. It does not touch D1, so a D1 outage does not lose reports.
3. The queue consumer writes reports to D1 in batches of up to 100. A report is usually in the admin list a second or two after the `201`.
4. A message that fails 5 retries goes to the dead-letter queue. That lane retries every hour for 4 days and keeps a copy in R2 until the report is stored.

[ADR 1](docs/adr/0001-queue-in-front-of-submit.md) has the reasons.

| Data                                              | Where                                          |
| ------------------------------------------------- | ---------------------------------------------- |
| Reports, attachment names and sizes, search index | D1                                             |
| Comments on reports                               | D1                                             |
| Sessions, API keys (only a hash of the token)     | D1                                             |
| Attachment files                                  | R2, `feedback/<report id>/<attachment id>`     |
| Typed data                                        | R2, `feedback/<report id>/data.json`           |
| Reports in the dead-letter lane                   | R2, `dead-letter/<report id>.json`             |
| Queue messages the Worker cannot read             | R2, `dead-letter/invalid/<message id>.json`    |
| Client IP address of a report                     | D1, and R2 while it is in the dead-letter lane |

The client IP address is the `CF-Connecting-IP` header. Cloudflare sets that header itself on every request, so a client cannot choose it. The address is stored as Cloudflare writes it and lives as long as its report: a deleted report keeps it until the purge removes the row. A copy in the dead-letter lane lasts up to 90 days. A report has none when it was stored before addresses were kept, or when the header is missing or is not an IPv4 or IPv6 address. In local development every report has `127.0.0.1`. Admins see it, and so does an API key with `ip.read`. The Worker writes it to no log, metric or trace. Cloudflare's own log of each request would hold it, so that log is off.

| Path             | What                                                                                |
| ---------------- | ----------------------------------------------------------------------------------- |
| `server/`        | the Worker: itty-router, zod, Kysely on D1                                          |
| `web/`           | the form and `/admin`: a static SvelteKit app on `@immich/ui`, served by the Worker |
| `packages/sdk/`  | `@futo-org/feedback-sdk`: schemas, types and the client, for the server and apps    |
| `projects.json`  | the projects that accept reports                                                    |
| `e2e/`           | browser tests                                                                       |
| `deployment/`    | OpenTofu module, run with Terragrunt                                                |
| `o11y/`          | Grafana dashboard and alert rules                                                   |
| `load/`, `docs/` | k6 load test; runbook, decisions, measurements                                      |
| `dev/`           | config of the local mock sign in and the local Grafana                              |

### Projects and kinds

A project in `projects.json` is `{ "id", "name", "policyUrl", "repository", "kinds" }`. Add one with a pull request and check it with `mise exec -- pnpm validate:projects`. Ids match `^[a-z][a-z0-9-]{1,31}$` and are permanent, because reports are stored under them.

`policyUrl` is the https address of the project's privacy policy. The form links to it.

`repository` is optional: the GitHub repository, as `owner/name`, where staff file issues. With it, a report's page has "Create GitHub issue". That opens GitHub's own form in a new tab with the title, the description, the app version, the platform and a link to the report. Nothing is posted until staff send that form. The contact email, the IP address and the attached data are never in it.

A kind is a typed report that a project accepts. It is `{ "id", "name" }` in `projects.json` plus a definition in `packages/sdk/src/kinds/`, registered in `kindDefinitions`. The Worker does not start when one is there without the other. The definition holds the zod schema of the data, an optional sentence that describes it, and its summary. Without that sentence the reporter has to write a description. The form shows the summary, collapsed, when it compares nothing, and the raw data otherwise. Staff see the summary.

| Kind                 | Data                                                                                                                          |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `immich/datetime`    | date and time extraction report: evidence, result, verdict, optional previous and expected                                    |
| `immich/geocoding`   | correction of a place: latitude and longitude, and the actual and the expected country, state and city                        |
| `immich/diagnostics` | page, browser, window size, language, theme and build of Immich web, and the error it showed; see [decision 99](DECISIONS.md) |

`defineCorrection` makes a kind from lists of text and number fields. The form inputs, their checks and the comparison all come from those lists. A project with such a kind offers the category "Correction" in the form. `immich/datetime` and `immich/diagnostics` have no fields to type, so their reports only come from a link.

The data of a kind made with `defineCorrection` always has this shape:

```json
{
  "version": 1,
  "tool": { "name": "immich", "version": "2.4.0", "build": "cities500-2026-11" },
  "input": { "latitude": 40.7033, "longitude": -74.017 },
  "actual": { "country": "United States", "state": "New Jersey", "city": "Hoboken" },
  "expected": { "country": "United States", "state": "New York", "city": "New York" }
}
```

- `tool` is `null` when a person typed the correction. `version` and `build` can be `null`.
- Every field of `actual` and `expected` is present, with `null` for no value. All of `actual` is `null` when the tool returned nothing.
- `expected` has at least one value and differs from `actual`.

### Links that fill in the form

`/?project=<id>` preselects a project. An unknown id is ignored.

An app that has no form of its own can fill in this one, typed data included, with `https://feedback.futo.tech/#input=<payload>`. `encodeHandoff(payload)` in the SDK returns `input=<payload>`, and `decodeHandoff(fragment)` reads it back. The payload is this JSON, compressed with `deflate-raw` and written as base64url without padding:

```json
{
  "version": 1,
  "project": "immich",
  "kind": "datetime",
  "category": "bug",
  "title": "Date and time for IMG_0001.jpg",
  "description": "The previous extraction ignored the offset.",
  "appVersion": "4.0.0",
  "platform": "web",
  "data": {}
}
```

A link for a correction can be as short as this:

```json
{
  "version": 1,
  "project": "immich",
  "kind": "geocoding",
  "data": {
    "version": 1,
    "tool": { "name": "immich", "version": "2.4.0", "build": "cities500-2026-11" },
    "input": { "latitude": 40.7033, "longitude": -74.017 },
    "actual": { "country": "United States", "state": "New Jersey", "city": "Hoboken" }
  }
}
```

- Only `version` and `project` are required. The others have the same limits as submit, and `data` needs a `kind`.
- For a kind made with `defineCorrection`, the data fills in the fields of the form, where the person can change them. `expected` can be left out, and the form asks for it. The form names the tool version, the build and the app version when they have no field. Without a `category` it is `correction`.
- The fragment wins over `?project=`.
- When the payload cannot be read, is over 1 MiB decoded, or does not match its project and kind, the page says so and shows an empty form.
- Browsers do not send the fragment to the server. The page removes it after a successful submit.
- For any other kind, the form shows the attached data before it is sent. When a photo tag in the data holds coordinates or a place name it offers "Remove location", which is off by default and drops those tags.

## HTTP API

Errors are JSON: `{ "message": "..." }`, plus `"errors": [{ "path", "message" }]` for "Validation failed", at most 20 of them. JSON bodies may nest at most 32 levels.

| Route             | Caller                | Answer                                                                                                               |
| ----------------- | --------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `GET /health`     | anyone                | `200 { "status": "ok" }`                                                                                             |
| `GET /v1/config`  | anyone                | `200 { "projects": [{ "id", "name", "policyUrl", "repository", "kinds": [{ "id", "name" }] }], "turnstileSiteKey" }` |
| `POST /v1/submit` | anyone, from any site | `201 { "id" }`                                                                                                       |
| `/v1/auth/*`      | staff                 | see [Sign in](#sign-in)                                                                                              |
| `/v1/feedback*`   | admin or API key      | see [Triage API](#triage-api)                                                                                        |
| `/v1/projects`    | admin or API key      | see [Triage API](#triage-api)                                                                                        |
| `/v1/api-keys*`   | admin                 | see [API keys](#api-keys)                                                                                            |

An unknown path under `/v1` answers `404 "Not found"`. Any other path that is not a file gets the web app.

A browser keeps the answer of `GET /v1/config` for 5 minutes, so a change to the project list takes that long to reach an open form. `repository` is `null` for a project without one.

### Submit

`POST /v1/submit` takes a JSON object. Unknown fields are refused.

| Field            | Rule                                                                                                                                           |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `project`        | required, an id from `GET /v1/config`                                                                                                          |
| `category`       | required: `bug`, `feature`, `improvement`, `question`, `correction`, `thank-you` or `other`; a correction needs a `kind`                       |
| `title`          | optional, 3 to 200 characters; without it the server stores one from the category, the project and the platform, such as "Bug from immich-web" |
| `description`    | 1 to 10,000 characters; required without a `kind`, otherwise a sentence made from the data is stored when it is absent                         |
| `turnstileToken` | optional, at most 2,048 characters; the form of this site sends one                                                                            |
| `kind`, `data`   | optional, go together; `data` is JSON of at most 256 KiB that fits the kind                                                                    |
| `platform`       | optional: `web`, `android`, `ios`, `desktop`, `server` or `other`                                                                              |
| `appVersion`     | optional, at most 64 characters                                                                                                                |
| `contactEmail`   | optional email address, at most 320 characters                                                                                                 |
| `traceId`        | optional, at most 128 characters                                                                                                               |

To attach files, send `multipart/form-data`: first one part `body` with the same JSON object, then up to 3 file parts named `attachment`. In a browser, append `body` as a string: a `Blob` becomes a file, and that is refused.

```sh
printf 'upload failed\n' > app.log
curl -s http://localhost:8790/v1/submit \
  -F 'body={"project":"immich","category":"bug","title":"Upload fails","description":"The upload button does nothing."};type=application/json' \
  -F 'attachment=@app.log'
```

A file is 1 byte to 5 MiB and a PNG, JPEG, WebP or plain text file. The Worker decides the type from the bytes and ignores the declared type. Plain text is UTF-8 without NUL bytes that does not start like a PDF, XML, HTML, SVG or script. The stored name is the base name without control characters, at most 255 characters, with an extension that fits the type.

The checks run in this order. The first one that fails is the answer.

| Check                                                                        | Answer                           |
| ---------------------------------------------------------------------------- | -------------------------------- |
| more than 5 requests in 60 seconds from one IP address (IPv6: one /64)       | `429 "Too many requests"`        |
| JSON over 512 KiB, or a multipart body over 512 KiB + 3 × 5 MiB + 64 KiB     | `413 "Payload too large"`        |
| the multipart body cannot be read                                            | `400 "Invalid form data"`        |
| the first part is not `body`                                                 | `400 "Validation failed"`        |
| not a JSON object                                                            | `400 "Invalid JSON"`             |
| more than 32 levels of nesting                                               | `400 "JSON nested too deep"`     |
| a number that is not finite, such as `1e999`                                 | `400 "JSON number out of range"` |
| a field breaks its rule                                                      | `400 "Validation failed"`        |
| the project is not in `projects.json`                                        | `400 "Unknown project"`          |
| the project does not list the kind                                           | `400 "Unknown kind"`             |
| `data` does not fit the kind                                                 | `400 "Validation failed"`        |
| there is a token and Turnstile refuses it                                    | `403 "Verification failed"`      |
| there is a token and Turnstile does not answer in 10 seconds, or answers 5xx | `503 "Verification unavailable"` |
| a file or an extra part breaks its rule                                      | `400 "Validation failed"`        |
| R2 or the queue fails                                                        | `503 "Submit unavailable"`       |
| anything unexpected                                                          | `500 "Internal server error"`    |

File errors have the path `attachments` or `attachments.<index>`.

A Turnstile token works once. Get a new one before trying again after an error that comes later than the token check. In rare cases a retry after a `503` stores the report twice.

An app sends its reports straight to submit, without a token: only the rate limit holds those. A page of any site can read the answer, because submit is the one route that sends `Access-Control-Allow-Origin: *`. Submit reads no cookie.

### Sign in

Staff sign in with FUTO's OpenID Connect provider. The `feedback-admin` role, in the `role` or `roles` claim, gives the `admin` role here. Nobody else gets a session.

| Route                                | Answer                                                                                            |
| ------------------------------------ | ------------------------------------------------------------------------------------------------- |
| `GET /v1/auth/login?returnTo=<path>` | `302` to the provider; `returnTo` is a path on this site, `/admin` when absent                    |
| `GET /v1/auth/callback`              | `302` to `returnTo` with the `__Host-feedback_access_token` cookie                                |
| `GET /v1/auth/status`                | `200 { "user": { "id", "name", "email" }, "role": "admin" }`, or `401`; an API key gets `403`     |
| `POST /v1/auth/logout`               | `200`, ends the session and clears its cookie; also `200` without one, and then no cookie changes |

`prompt=select_account` on login lets the person choose another account. A session lasts 12 hours and is not extended.

A failed login or callback redirects to `/sign-in-failed?reason=<reason>`:

| Reason         | Meaning                                                                                                                                                 |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `no-access`    | signed in, without the `feedback-admin` role                                                                                                            |
| `expired`      | the login took over 5 minutes, or started in another browser                                                                                            |
| `failed`       | the provider refused, the answer does not belong to this login, the request was not a page the browser opens (`Sec-Fetch-Dest`), or anything unexpected |
| `unavailable`  | the provider cannot be reached or answers 5xx                                                                                                           |
| `rate-limited` | over 20 login and callback requests in 60 seconds from one address                                                                                      |

### Triage API

A caller is a signed-in admin, who may do everything, or an API key sent as `authorization: Bearer fbk_...`.

| Route                                            | Needs                                 | Answer                                                                                                                          |
| ------------------------------------------------ | ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `GET /v1/projects`                               | `feedback.read`                       | `200 [{ "id", "name", "openCount", "hasMoreOpen" }]`, every project in the order of `projects.json`                             |
| `GET /v1/feedback`                               | `feedback.read`                       | `200 { "items", "nextCursor", "hasMore" }`; items have `attachmentCount` and no `data`                                          |
| `GET /v1/feedback/:id`                           | `feedback.read`                       | `200` the report with `data`, `attachments` and `comments`, the oldest comment first                                            |
| `PATCH /v1/feedback/:id`                         | `feedback.read` and `feedback.update` | `200` the report                                                                                                                |
| `DELETE /v1/feedback/:id`                        | admin                                 | `204`; the report is hidden at once and removed for good 30 days later                                                          |
| `DELETE /v1/feedback?clientIp=`                  | admin                                 | `200 { "deleted", "hasMore" }`; deletes the 100 oldest reports from one address the same way; repeat until `hasMore` is `false` |
| `POST /v1/feedback/:id/comments`                 | `feedback.read` and `comment.create`  | `201` the comment                                                                                                               |
| `DELETE /v1/feedback/:id/comments/:commentId`    | admin                                 | `204`; the comment is removed for good                                                                                          |
| `GET /v1/feedback/:id/attachments/:attachmentId` | `feedback.read` and `attachment.read` | `200` the file, always as a download                                                                                            |

`contactEmail` is `null` for a key without `contact.read`, and `clientIp` for a key without `ip.read`. `clientIp` is also `null` for a report without an address.

`openCount` counts the open reports up to 1,000, and `hasMoreOpen` is `true` when there are more. `GET /v1/projects?id=` lists only the project with that id, or nothing.

| `GET /v1/feedback` parameter        | Rule                                                                                                         |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `id`, `project`, `kind`, `category` | exact match                                                                                                  |
| `status`                            | `open` or `closed`                                                                                           |
| `closeReason`                       | `resolved`, `not-planned`, `duplicate` or `spam`                                                             |
| `clientIp`                          | one IPv4 or IPv6 address, exact match; needs `ip.read` as well                                               |
| `query`                             | at most 200 characters and 10 words (`a-a-a` is three words); every word must be in the title or description |
| `order`                             | `newest` (default), or `updated`: the oldest change first                                                    |
| `limit`                             | 1 to 100, default 50                                                                                         |
| `cursor`                            | `nextCursor` of the previous page, for the same `order`                                                      |

| `PATCH` field | Rule                                                                             |
| ------------- | -------------------------------------------------------------------------------- |
| `status`      | `open` or `closed`                                                               |
| `closeReason` | `resolved`, `not-planned`, `duplicate` or `spam`; needed to close an open report |
| `isRead`      | `true` or `false`                                                                |

```json
{ "status": "closed", "closeReason": "resolved" }
```

Closing sets `closedAt`, which stays the same while the reason changes. Reopening clears `closeReason` and `closedAt`. A reason for a report that is or becomes open is a `400`. A link to the GitHub issue, pull request or commit that settles a report goes in a comment.

A `PATCH` applies to what the report is at that moment. When someone else changes it while the request runs, the server reads it again and applies the `PATCH` to the new state, so a changed reason does not close a report that was just reopened.

A new report has `isRead: false`, and `GET` does not change it. The page of a report in `/admin` sends `isRead: true` when an admin opens it. A `PATCH` that changes only `isRead` keeps `updatedAt` and the place of the report in the `updated` order, so scripts that follow that order do not see it.

A comment is a note for staff; the person who sent the report never sees it. `POST` takes `body`, plain text of 1 to 4,000 characters after trimming. The answer is `{ "id", "author": { "type", "name" }, "body", "createdAt" }`. `type` is `admin` or `api-key`, and `name` is the name of the admin or the key at that time. A report can have 200 comments from API keys; staff can always add one. The purge removes them with the report.

| Problem                                                                                                     | Answer                                                                                             |
| ----------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| more than 120 requests in 60 seconds with one API key                                                       | `429 "Too many requests"`                                                                          |
| no session or key, or one that is not valid                                                                 | `401 "Unauthenticated"`                                                                            |
| a permission is missing, such as `ip.read` for the `clientIp` parameter, or a key is used on an admin route | `403 "Forbidden"`                                                                                  |
| a write or a logout with the cookie, without an `Origin` header of this site                                | `403 "Forbidden"`                                                                                  |
| the report, file, comment or key does not exist or is deleted                                               | `404 "Feedback not found"`, `"Attachment not found"`, `"Comment not found"`, `"API key not found"` |
| other changes kept coming in while the `PATCH` was applied; send it again                                   | `409 "Feedback changed at the same time"`                                                          |
| the body is over 32 KiB                                                                                     | `413 "Payload too large"`                                                                          |
| an API key comments on a report that already has 200 comments from API keys                                 | `400 "A report can have at most 200 comments from API keys"`                                       |
| a field or parameter breaks its rule                                                                        | `400 "Validation failed"`                                                                          |

### API keys

Admins manage keys in `/admin/settings` or with these routes. A key cannot manage keys.

| Route                     | Answer                                                            |
| ------------------------- | ----------------------------------------------------------------- |
| `GET /v1/api-keys`        | `200 [{ "id", "name", "permissions", "createdAt", "createdBy" }]` |
| `POST /v1/api-keys`       | `201` the key and its `secret`, which is never shown again        |
| `PATCH /v1/api-keys/:id`  | `200` the key; the change counts from the next request            |
| `DELETE /v1/api-keys/:id` | `204`; the key stops working at once                              |

`name` is 1 to 100 characters. `permissions` is a list of at least one of `feedback.read`, `feedback.update`, `comment.create`, `contact.read`, `ip.read` and `attachment.read`. Keys do not expire. `GET /v1/api-keys?id=` lists only the key with that id.

### Follow changes

Every new report and every change moves a report to the end of the `updated` order. Adding or deleting a comment does not: it leaves `updatedAt` and the order as they are, so a script that comments on what it finds does not find the report again. A script keeps the last `nextCursor` and asks again. This needs `jq` and a key from http://localhost:5180/admin/settings with **Read reports**:

```sh
export FEEDBACK_KEY=fbk_your_key
cursor=$(curl -s -G http://localhost:8790/v1/feedback -H "authorization: Bearer $FEEDBACK_KEY" -d order=updated -d limit=100 | jq -r .nextCursor)
curl -s -G http://localhost:8790/v1/feedback -H "authorization: Bearer $FEEDBACK_KEY" -d order=updated -d limit=100 -d "cursor=$cursor"
```

Repeat the last call with each new `nextCursor` while `hasMore` is `true`, then on a timer. One key can send 120 requests per 60 seconds; after a `429`, wait a minute. An empty page returns the cursor it got. `nextCursor` is `null` only when there are no reports yet; then start without one.

## Local development

`mise run dev` runs these steps. Each is also a task.

| Task                   | Does                                                                                                  |
| ---------------------- | ----------------------------------------------------------------------------------------------------- |
| `mise run dev:prepare` | installs packages, starts the mock sign in, migrates the local D1, adds sample reports when it is new |
| `mise run dev:server`  | runs the Worker on 8790                                                                               |
| `mise run dev:web`     | runs the web dev server on 5180                                                                       |
| `mise run dev:reset`   | stops the containers and deletes the local D1, R2 and queue data                                      |

Other commands go through `mise exec --`, from the repository root:

| Command                                                  | Does                                                                                                                                                            |
| -------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `mise exec -- pnpm lint`                                 | ESLint; `lint:fix` fixes                                                                                                                                        |
| `mise exec -- pnpm format`                               | Prettier check; `format:fix` fixes                                                                                                                              |
| `mise exec -- pnpm check`                                | type check                                                                                                                                                      |
| `mise exec -- pnpm build`                                | builds `web/build`, the Worker bundle in `dist/feedback` and the sample data in `dist/seed`                                                                     |
| `mise exec -- pnpm test`                                 | tests of every package                                                                                                                                          |
| `mise exec -- pnpm --filter feedback-server test`        | server tests, in the Workers runtime with a local D1, R2 and queue                                                                                              |
| `mise exec -- pnpm --filter feedback-web test`           | web unit tests                                                                                                                                                  |
| `mise exec -- pnpm --filter @futo-org/feedback-sdk test` | SDK tests                                                                                                                                                       |
| `mise exec -- pnpm test:browser`                         | builds the app and tests it in Chromium; needs Docker and the internet                                                                                          |
| `./deployment/scripts/run-tests.sh`                      | tests of the deploy scripts                                                                                                                                     |
| `mise exec -- pnpm --filter feedback-server seed`        | replaces every local report with the 68 sample reports, one of them with files and some with comments, and adds the API key `Triage agent`, which has no secret |

Before a commit, run `lint`, `format`, `check` and `test`. CI runs the same four, the build and the browser tests.

To use the site the way production serves it, run `mise exec -- pnpm build` and open http://localhost:8790 while `mise run dev` runs.

Only one checkout can run on a machine. Every checkout uses the same ports and the same Compose project, `feedback`, so `mise run dev:reset` in one checkout also stops the mock sign in of the others.

### Sign in from a script

A script signs in as local staff without a browser. This is the **Admin** choice of the sign-in page, and it works only with the mock sign in:

```sh
authorize=$(curl -s -c cookies.txt -o /dev/null -w '%{redirect_url}' 'http://localhost:8790/v1/auth/login?returnTo=/admin')
callback=$(curl -s -o /dev/null -w '%{redirect_url}' "$authorize" \
  --data-urlencode 'username=staff-admin' \
  --data-urlencode 'claims={"email":"admin@futo.org","name":"Avery Admin","role":"feedback-admin"}')
curl -s -b cookies.txt -c cookies.txt -o /dev/null "$callback"
curl -s -b cookies.txt http://localhost:8790/v1/auth/status
```

The last call answers with the user and `"role":"admin"`. Send `-b cookies.txt` with every staff call after that.

A migration is a SQL file in `server/migrations/`. Every deploy that changes one runs all of them again, so each must be safe to repeat. When a migration that you already ran has changed, delete the local data with `mise run dev:reset`.

`server/src/query-plans.test.ts` checks the SQLite plan of every repository query, so that none scans a whole table. Add a row for each new query.

### Scale database

The scale seed writes a million reports to `server/.wrangler/scale`, apart from the development data. It takes about 3 minutes and 2.6 GB. Stop it with `Ctrl+C` in the first terminal.

```sh
mise exec -- pnpm --filter feedback-server seed:scale
mise exec -- pnpm --filter feedback-server dev:scale
```

`dev:scale` runs the Worker on 8791 with the limit of 120 requests per API key raised to 1,000,000. In a second terminal:

```sh
mise exec -- k6 run --quiet load/read-path.js
```

`measure:rows` and `measure:intake` in `feedback-server` count the rows each request reads and the reports stored per second. [docs/perf/scale.md](docs/perf/scale.md) has the results.

### Load test

`load:submit` sends 50 reports per second for 5 minutes and then 200 per second for 30 seconds. `load:mixed` adds 49 reads per second, one for each read scenario, on a copy of the scale database, so run `seed:scale` once before it.

```sh
mise run load:submit
mise run load:mixed
```

A run fails when the p95 of submit is over 500 ms in either phase, when the p95 of a read is over 300 ms, when a request is refused, fails or is not sent, or when a report that got a `201` is not stored exactly once.

Each run starts its own Worker on port 8792 with state in `server/.wrangler/load`, and deletes that state at the end. The submit limit and the API key limit are 1,000,000 per minute for this Worker only, and a stub on port 8793 stands in for Turnstile's verification and the metrics gateway. [docs/perf/submit.md](docs/perf/submit.md) has the results, the settings and the run on a private stage.

## Deployment

| Environment   | Host                                  | Deployed by                         |
| ------------- | ------------------------------------- | ----------------------------------- |
| prod          | `feedback.futo.tech`                  | a merge to `main`, after dev        |
| dev           | `feedback.dev.futo.tech`              | a merge to `main`                   |
| preview       | `feedback.pr-<N>.dev.futo.tech`       | a pull request from this repository |
| private stage | `feedback.local-<name>.dev.futo.tech` | a developer                         |

Each has its own Worker, D1 database, R2 bucket, two queues and custom domain. Names are `feedback-prod`, `feedback-dev`, `feedback-dev-pr-<N>` and so on; buckets are `feedback-attachments-<the same suffix>`. dev and prod have their own Turnstile widget. Previews and private stages use Turnstile's test keys and send no metrics.

The API answers every request with `500` when its settings are not safe: a test key of Turnstile in prod, or an `http:` sign-in provider anywhere but in local development. The Worker's logs name the setting.

A Worker answers only on its custom domain. Its `workers.dev` address and its preview addresses are off, so no request skips the zone the domain is in.

### What CI does

| Event               | `build.yml` does                                                                                |
| ------------------- | ----------------------------------------------------------------------------------------------- |
| pull request        | builds, tests, deploys the preview, comments its URL and smoke tests it; a fork gets no preview |
| merge to `main`     | builds, tests, deploys and smoke tests dev, then prod                                           |
| run with a `commit` | the same as a merge, with the code of an earlier commit on `main`                               |

The deploy jobs take only `dist` and `web/build` from the build job. Every other file comes from the checkout.

A preview gets the same sample reports as local development, once, when its database is created. After that it keeps every report sent to it, and later pushes neither remove nor change them. For a fresh preview, see the [runbook](docs/runbook.md#a-fresh-preview).

Closing the pull request runs `destroy.yml`, which empties the preview's bucket and deletes the preview. `security.yml` audits all dependencies and scans the history for secrets, `zizmor.yml` checks the workflows, and `o11y.yml` publishes the dashboard and alerts.

The secret scan knows this project's API keys and Postgres addresses with a password through `.gitleaks.toml`. It takes that file from `main`, so a pull request cannot switch the scan off with it, and a new rule or exception counts after the merge.

### Roll back

Redeploy an earlier commit, then revert the bad one on `main`:

```sh
gh workflow run build.yml --repo futo-org/feedback --ref main -f commit=<full sha>
```

This changes the Worker code and the web app only. Migrations, reports, files and queued messages stay. The [runbook](docs/runbook.md#roll-back-a-release) has the details.

### Credentials

Deploys read their credentials from 1Password, the same way locally and in CI. `deployment/.env` is committed and holds only `op://` references. The Terraform tasks run Terragrunt through `op run`, which fills them in.

| Credential                             | Comes from                                                                                           |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Terraform state connection             | `op://tf/tf_state/postgres_conn_str`                                                                 |
| Cloudflare account id and deploy token | remote state of `immich-app/core-infra-tf`, output `feedback_deploy_token` for the token             |
| OIDC client, prod                      | `op://tf/FUTO_ZITADEL_OAUTH_CLIENT_ID_FEEDBACK`, `op://tf/FUTO_ZITADEL_OAUTH_CLIENT_SECRET_FEEDBACK` |
| OIDC client, dev, previews and stages  | the same two names with `_DEV` at the end                                                            |
| Metrics gateway token                  | `op://tf_$ENVIRONMENT/O11Y_VICTORIAMETRICS_VMAUTH_PASSWORD/password`                                 |
| Turnstile secret                       | made by Terraform with the widget                                                                    |

CI signs in to 1Password with a service account. Its tokens are the only secrets on GitHub. `OP_TF_DEV_ENV` is a repository secret. `OP_TF_PROD_ENV` is a secret of the `prod` environment, which only a job on `main` can use, so a workflow on another branch cannot read it.

mise installs the 1Password CLI. To plan from your machine, sign in to `immich.1password.com` with it in the terminal you plan from. Without the 1Password app, the sign in holds only in that terminal and ends after 30 minutes without use:

```sh
eval "$(op signin --account immich.1password.com)"
mise exec -- pnpm build
cd deployment
ENVIRONMENT=dev mise run tf:plan
```

### Private stage

A private stage is a full copy of the service on Cloudflare for one developer. It needs the same 1Password sign in and nothing else. The name is 2 to 20 lowercase letters, digits and dashes.

```sh
mise run stage plan <name>
mise run stage apply <name>
mise run stage output <name>
mise run stage destroy <name>
```

A stage is deployed like a preview: the same Terraform, the dev sign-in client, and state in the shared state database under the stage's name. `destroy` first empties the stage's bucket and then removes the stage, and it asks before each of the two. Options after the name go to OpenTofu, such as `-auto-approve`.

To raise the submit limit of a stage for a load test, set `SUBMIT_RATE_LIMIT` and `SUBMIT_RATE_LIMIT_PERIOD` (10 or 60 seconds) in front of `mise run stage apply`. `API_KEY_RATE_LIMIT` raises the limit per API key, always per 60 seconds.

## Observability

Every API response has a `Server-Timing` header with the total time and the time of each operation, such as a D1 query or the Turnstile check. The browser's network panel shows it.

The Worker sends metrics and traces to FUTO's o11y stack. Locally it logs them instead, as lines that start with `o11y: not sent to`.

| Metric                                      | Counts                                                                | Labels                                                                         |
| ------------------------------------------- | --------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| `feedback_http_response`                    | responses                                                             | `method`, `path`, `status`                                                     |
| `feedback_http_request_duration`            | response time, as a histogram                                         | `method`, `path`                                                               |
| `feedback_operation_duration`               | time of one D1, R2, queue or HTTP operation                           | `operation`                                                                    |
| `feedback_submit`                           | submits with a well-formed body, accepted or not                      | `feedback_project`                                                             |
| `feedback_intake_message`                   | queue messages handled                                                | `queue`: `intake`, `dead_letter`; `outcome`: `stored`, `retried`, `unreadable` |
| `feedback_intake_delay`                     | time from submit to stored, as a histogram                            | `queue`: `intake`, `dead_letter`                                               |
| `feedback_heartbeat`                        | the cron ran, every 5 minutes                                         |                                                                                |
| `feedback_dependency_up`                    | 1 when the dependency answered its check, 0 when not, every 5 minutes | `dependency`: `d1`, `r2`, `queue`, `issuer`                                    |
| `feedback_dead_letter_objects`              | files under `dead-letter/` in R2, counted up to 1,000                 |                                                                                |
| `feedback_database_size_bytes`              | size of the D1 database                                               |                                                                                |
| `feedback_queue_backlog_messages`           | reports waiting in the intake queue, every 5 minutes                  | `queue`: `intake`                                                              |
| `feedback_queue_oldest_message_age_seconds` | age of the oldest of them, 0 when the queue is empty                  | `queue`: `intake`                                                              |
| `feedback_purged`                           | reports and files the purge removed                                   | `resource`: `report`, `object`                                                 |

A trace is one request to an API route, with a span for each operation. dev and prod trace one request in ten and every request that answers `5xx`; a local Worker traces them all. Any other path is traced only when it answers `5xx`. A request with a `traceparent` header joins that trace.

The dashboard is "Feedback overview", uid `feedback-overview`. Alerts are in `o11y/alerts/` and arrive in Zulip. [o11y/README.md](o11y/README.md) says how to change them, and the [runbook](docs/runbook.md#alerts) what to do when one fires.

### Local Grafana

```sh
docker compose --profile o11y up --detach
cp server/.dev.vars.example server/.dev.vars
mise run dev
```

Open http://localhost:9184/d/feedback-overview. Delete `server/.dev.vars` to go back to logging. The cron does not run by itself locally; this runs it once:

```sh
curl http://localhost:8790/cdn-cgi/local/scheduled
```

## Limits

| What                             | Limit                                                                           |
| -------------------------------- | ------------------------------------------------------------------------------- |
| Submits                          | 5 in 60 seconds per IP address and Cloudflare location                          |
| Sign-in requests                 | 20 in 60 seconds per IP address and Cloudflare location                         |
| Attachments                      | 3 per report, 5 MiB each                                                        |
| Typed data                       | 256 KiB per report                                                              |
| Session                          | 12 hours                                                                        |
| Database                         | 10 GB, a hard D1 limit; about 3.8 million ordinary, or 154,000 very big reports |
| Queue messages                   | kept 14 days                                                                    |
| Files under `dead-letter/` in R2 | deleted after 90 days                                                           |
| Deletes by address               | 100 reports per call                                                            |
| Deleted reports                  | removed for good after 30 days, up to 250 every 5 minutes                       |

Deleting a report hides it at once. 30 days later the cron removes it for good: its files, attachments, search entry and row. One row stays longer: the purge never removes the deleted report that was the last change of all, so its text, contact email and address stay until another report is added or changed. The same cron removes the sessions that have ended, and writes the heartbeat and the dependency, queue, dead-letter and database-size metrics.

[docs/research/cloudflare-limits.md](docs/research/cloudflare-limits.md) has every platform limit with its source.
