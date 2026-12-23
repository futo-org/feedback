# Cloudflare limits for the feedback API

Fetched 2026-12-22. Workers Paid plan. "Repo" marks a fact read from this repository rather than from vendor docs. Arithmetic is estimate, nothing was measured. The queue and cron are described by ADR 1 and are not in the code yet.

## What the budget hits

Assumptions:

- A1: largest multipart body is 15.6 MiB (512 KiB + 3 × 5 MiB + 64 KiB, repo).
- A2: 3 to 5 copies of that body are alive in memory at once (repo: chunks, `Blob`, `arrayBuffer`, `FormData` file, attachment bytes).
- A3: one stored report takes 5.5 KB in D1: 2 KB of columns (1.5 KB of it description), 1.6 KB FTS5 content copy, 1.6 KB FTS5 index, 0.3 KB other indexes. `data` is in R2 (ADR 1).
- A4: one consumer D1 `batch()` of three statements takes 1 to 5 ms.
- A5: load test is 50/s × 300 s = 15,000 reports, bursts at 200/s.

| Limit                                                                                      | Value                                              | Arithmetic                                                                                                                                                                | Headroom                    |
| ------------------------------------------------------------------------------------------ | -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------- |
| [Isolate memory][w-lim], shared by concurrent requests                                     | 128 MB                                             | A2: 47 to 78 MiB per maximum upload. 2 to 3 concurrent uploads in one isolate exceed it                                                                                   | **none**                    |
| [Rate limit binding][rl], per IP per location                                              | 5 per 60 s                                         | 50/s needs at least 600 client IPs in one location, 200/s needs 2,400. A load test from one IP gets 429 from about the 6th request                                        | **none for a load test**    |
| [D1 size][d1-lim], hard                                                                    | 10 GB                                              | A3: 1M × 5.5 KB = 5.5 GB. At the 10,000-character description maximum (repo), ASCII, about 30 KB a report: 30 GB, full near 330,000 reports                               | 1.8×, or **over**           |
| [D1 single thread][d1-lim]                                                                 | 1 query at a time: 1,000/s at 1 ms, 10/s at 100 ms | A4: 200 batches/s at 200/s is 20% to 100% busy, before staff reads and triage writes                                                                                      | 1× to 5×                    |
| [D1 rows scanned][d1-lim] by list filters (repo: no index on project, kind, status)        | 300 ms p95 budget                                  | A selective filter can scan 1M rows. At 100 ms a scan, one database does 10 such queries/s                                                                                | unmeasured, likely under 3× |
| [D1 query duration][d1-lim] (repo: deploy re-runs every migration, including FTS backfill) | 30 s                                               | One statement over 1M rows. 30 s / 1M = 30 µs per row                                                                                                                     | unmeasured                  |
| [Simultaneous connections][w-lim]                                                          | 6 waiting for headers                              | 3 attachments + `data` = 4 R2 puts, then siteverify, then queue send. Parallel puts fit, a fifth and sixth file would not                                                 | 1.5×                        |
| [Queue message][q-lim]                                                                     | 128 KB                                             | Message is under 64 KB. 10,000-character description is at most about 30 KB in UTF-8                                                                                      | 2× to 4×                    |
| [Queue retention][q-price]                                                                 | 4 days default, 14 max                             | DLQ "slow retries that span days" (ADR 1). At 24 h [max delay][q-lim], 3 [default retries][q-batch] = 3 days. Retention, delay and `max_retries` all need explicit values | 1.3× default                |
| [Queue retries][q-lim] and [delay][q-lim]                                                  | 100, 24 h                                          | 14 days of retention / 100 retries = one retry per 3.4 h at the tightest                                                                                                  | fine if set                 |
| [Queue throughput][q-lim]                                                                  | 5,000 msg/s                                        | 200/s                                                                                                                                                                     | 25× (not close)             |
| [Consumer batch][q-batch]                                                                  | default 10 or 5 s, max 100                         | 200/s = 20 batches/s at 10, 2/s at 100. One consumer doing one D1 batch per message at 5 ms does 200 msg/s, so it only just keeps up                                      | 1× per consumer             |
| [D1 queries per invocation][d1-lim]                                                        | 1,000                                              | 100 messages × 3 single statements = 300. With one `batch()` per message = 100                                                                                            | 3× to 10×                   |
| [Request body by zone plan][w-lim]                                                         | 100 MB (Free, Pro)                                 | 15.6 MiB = 16.4 MB                                                                                                                                                        | 6×                          |
| [Turnstile widgets][ts-plans]                                                              | 20 per account, 10 hostnames each                  | Repo creates one widget per deployed environment. Production, dev and previews share the 20, with anything else on the account                                            | about 18 previews at most   |
| [Turnstile token][ts-verify]                                                               | single use, 300 s                                  | A load test needs 15,000 fresh tokens per 5 min, so it must use [test keys][ts-test]                                                                                      | blocks a real-key load test |

## 1. Workers

- CPU: "5 min (default: 30 seconds)" per request; raise with `limits.cpu_ms` up to 300,000. Over it: Error 1102. [limits][w-lim]
- Memory: 128 MB. "This limit is per-isolate, not per-invocation. A single isolate can handle many concurrent requests." [limits][w-lim]
- When exceeded, the page says both: "the Workers runtime lets in-flight requests complete and creates a new isolate for subsequent requests. During extremely high load, the runtime may cancel some incoming requests to maintain stability", and, under errors, Error 1102 with outcome `exceededMemory`. [limits][w-lim]
- Request body by zone plan: Free 100 MB, Pro 100 MB, Business 200 MB, Enterprise up to 5 GB (self-serve). Over it: 413. [limits][w-lim]
- Subrequests: 10,000 per invocation, configurable up to 10M. R2 and D1 calls count. [limits][w-lim]
- Simultaneous outgoing connections: 6 waiting for response headers; fetch, R2 and Queues send count; a 7th queues. [limits][w-lim]
- `waitUntil`: 30 seconds after the response or disconnect, shared by all calls, then cancelled. [context][w-ctx]
- Cron: 1,000 triggers per account. CPU 30 s for intervals under 1 h, 15 min for 1 h or more; wall 15 min. [limits][w-lim]
- Cron changes "may take several minutes (up to 15 minutes) to propagate"; runs can be missed meanwhile. [cron][w-cron]
- Queue consumer: 15 min wall; CPU 30 s default, up to 5 min. [limits][w-lim]
- Script: 64 MiB uncompressed, no compressed limit, 1 s startup. 500 Workers per account. [limits][w-lim]
- Vars and secrets: 128 per Worker, 5 KB each. [limits][w-lim]
- Routes: 1,000 per zone. Custom domains: 100 per zone. Log data per request: 256 KB. [limits][w-lim]
- A [spending limit](https://developers.cloudflare.com/workers/platform/spend-management/) "can reject new invocations once its threshold is reached". Matters for "no 5xx". [limits][w-lim]
- Raisable: dashboard "Request increase"; "If Cloudflare can increase the limit, we will contact you". The page does not list which Workers limits qualify. [limits][w-lim]
- Price: $5 per month minimum per account; 10M requests included then $0.30 per million; 30M CPU-ms included then $0.02 per million CPU-ms; no duration or egress charge; subrequests not billed. [pricing][w-price]

## 2. Queues

- Message size: 128 KB (1 KB = 1,000 bytes), about 100 bytes of it metadata. [limits][q-lim]
- Consumer batch: 100 messages max. Batch wait: 60 s max. [limits][q-lim] Defaults 10 messages and 5 s. [batching][q-batch]
- `sendBatch`: 100 messages or 256 KB total. [limits][q-lim] Each item up to 128 KB. [JavaScript APIs][q-js]
- Throughput: 5,000 messages/s per queue; above it `send()` throws `Too Many Requests`. [limits][q-lim]
- Backlog: 25 GB per queue; then send fails with `Storage Limit Exceeded`. [limits][q-lim]
- Retention: "4 days default, configurable up to 14 days". [pricing][q-price] Expired messages are deleted. [limits][q-lim]
- Retries: 100 max. [limits][q-lim] Default 3. [batching][q-batch]
- Delay on send or retry: 24 hours max. [limits][q-lim]
- Consumer concurrency: up to 250, on by default, scales on backlog growth and failed invocations, re-evaluated only after a batch finishes. `retry()` does not count as failure. Docs recommend leaving `max_concurrency` unset. [concurrency][q-conc]
- One failed message retries the whole batch unless the others are acked. [batching][q-batch] A throwing `queue()` or rejected `waitUntil` fails the batch. [JavaScript APIs][q-js]
- Delivery: at least once; "in rare occasions, may be delivered more than once". [delivery][q-deliv]
- Ordering: not guaranteed. [how Queues works][q-how]
- Retries exhausted, no DLQ: "messages that reach the retry limit are deleted permanently". With a DLQ: written to the DLQ. [DLQ][q-dlq]
- A DLQ "is like any other queue, and can be produced to and consumed from independently". "Messages delivered to a DLQ without an active consumer will persist for four (4) days". [DLQ][q-dlq] A DLQ with no DLQ of its own deletes what exhausts its retries (same rule as any queue).
- Queues: 10,000 per account. [limits][q-lim]
- Raisable: through the "Request increase" form; which limits is not listed. [limits][q-lim]
- Price: per operation, per 64 KB written, read or deleted, per message not per batch. 1M per month included then $0.40 per million. About 3 operations per delivery; each retry adds a read; a DLQ write adds a write. [pricing][q-price] A5: 15,000 reports ≈ 45,000 operations.

## 3. D1

- Database: 10 GB, "cannot be further increased". Account: 1 TB, raisable on request. [limits][d1-lim]
- String, BLOB or row: 2,000,000 bytes. SQL statement: 100,000 bytes. Bound parameters: 100 per query. Columns: 100. `LIKE` or `GLOB` pattern: 50 bytes. [limits][d1-lim]
- Queries per Worker invocation: 1,000. "a `db.batch()` call counts as a single query". [limits][d1-lim]
- Statements per `batch()`: no maximum stated; the page's example uses 2,000. [limits][d1-lim]
- Query duration: 30 s, applying to the entire batch call. [limits][d1-lim]
- Query result: 50 MB, taking effect 2026-11-04. 6 connections per invocation. [limits][d1-lim]
- Writes: "Each individual D1 database is inherently single-threaded, and processes queries one at a time." [limits][d1-lim]
- Guidance: "If your average query takes 1 ms, you can run at most 1,000 queries per second", at 100 ms at most 10, less with per-request overhead. A full queue returns "overloaded". Batch large changes in about 1,000 rows. [limits][d1-lim]
- `batch()` is a transaction: "If a statement fails or D1 cannot commit the transaction, none of the changes in the batch take effect." [D1 database API][d1-api]
- D1 retries read-only queries up to two more times by itself; writes are yours. [retries][d1-retry]
- Read replication: only through the Sessions API, else every query goes to the primary. Sequential consistency via bookmarks; a replica "may be arbitrarily out of date" without one. Writes go to the primary. No extra cost. Not available on the REST API. Disabling takes up to 24 h. [read replication][d1-repl]
- Status: release notes say "D1 read replication is available in public beta" (2025 entry) [release notes][d1-notes]; the feature page does not say beta.
- Time Travel: restore to any minute of the last 30 days, always on, no extra cost. Restore "is a destructive operation, and overwrites the database in place" and cancels in-flight queries. No clone or fork. 10 restores per 10 min. [Time Travel][d1-tt] Snapshot backups exist only for legacy alpha databases. [backups][d1-back]
- Import: `wrangler d1 execute --remote --file` or the REST import API, 5 GB max. SQL only, not a raw SQLite file; remove `BEGIN`/`COMMIT`; keep each `INSERT` under 100,000 bytes. [import and export][d1-io]
- Export: "Export is not supported for virtual tables, including databases with virtual tables." Workaround: drop them, export, recreate. "A running export will block other database requests." So the FTS5 table rules out plain `d1 export`. [import and export][d1-io]
- FTS5: supported, "including fts5vocab" [SQL statements][d1-sql], and blocks export as above. Performance and size: not documented.
- Location hints: `wnam enam weur eeur apac oc`, best effort. Jurisdictions: `eu`, `fedramp`, `us`. Set only at creation; jurisdiction overrides hint; default is near the creating request. Repo sets neither. [data location][d1-loc]
- Price: 25 billion rows read per month then $0.001 per million; 50M rows written then $1.00 per million; 5 GB stored then $0.75 per GB-month. Rows read are rows scanned; each indexed write adds a row written. [pricing][d1-price]

## 4. R2

- Object: 5 TiB (4.995 TiB). Single PUT: 5 GiB. Multipart: parts of 5 MiB to 5 GiB, 10,000 parts. A Worker's inbound body is still bound by the Workers request limit. [limits][r2-lim], [uploads][r2-up]
- "Maximum concurrent writes to the same object name (key)": 1 per second, else 429. [limits][r2-lim]
- Per-bucket object request rate: not documented. Stated: REST API 1,200 requests per 5 min across the account, `r2.dev` throttled at "hundreds of requests/second", bandwidth 100 Gbps each way per account. [limits][r2-lim]
- Other: key 1,024 bytes, metadata 8,192 bytes, unlimited objects, 1M buckets. [limits][r2-lim]
- Raisable: upload and download bandwidth, by request. [limits][r2-lim]
- Consistency: strong for read-after-write, metadata, delete and list; last writer wins. IAM changes are eventual; a cached custom domain relaxes it. [consistency][r2-cons]
- Price (Standard): storage "changing from $0.015 / GB-month to $0.0185 / GB-month" (new subscriptions 2027-01-01, existing 2027-03-15); Class A $4.50 per million; Class B $0.36 per million; egress free; 10 GB-month, 1M A and 10M B free. `PutObject` and `ListObjects` are A, get and head are B. [pricing][r2-price]
- Delete is free: "Free operations include DeleteObject, DeleteBucket and AbortMultipartUpload." [pricing][r2-price]
- Lifecycle: expire by prefix after N days or on a date, 1,000 rules, objects "typically" removed within 24 h. Incomplete multipart uploads abort after 7 days by default. [lifecycles][r2-life] Provider: `cloudflare_r2_bucket_lifecycle` with `conditions.prefix` and `delete_objects_transition` `Age` in seconds. [provider][tf-life]
- Deleting a bucket: "A bucket must be completely empty before it can be deleted." Empty it with the dashboard, a lifecycle rule, a prefix delete job or a script. [delete buckets][r2-del]
- `cloudflare_r2_bucket` has no force-destroy argument, so destroying an environment with attachments fails. [provider][tf-r2]
- Location hints: `wnam enam weur eeur apac oc`, best effort, honoured only the first time a bucket name is created; jurisdictions restrict where objects live. [data location][r2-loc]

## 5. Rate Limiting binding

- `period`: "Must be either `10` or `60`". [binding][rl]
- Scope: "Rate limits are approximate and apply separately in each Cloudflare location. Requests can exceed your configured limit while counts update in the background." [binding][rl]
- Counters are cached locally and eventually consistent; for strict limits use Durable Objects. [binding][rl]
- Same `namespace_id` shares counters, per location, across Workers. The id is a positive integer unique to the account. So environments in one account need different ids. [binding][rl]
- Keys: docs say "It is not recommended to use IP addresses or locations". Repo keys on client IP. [binding][rl]
- Bindings do not show in the dashboard; needs wrangler 4.36.0 or later. [binding][rl]
- Cost, limit on number of namespaces, raisable limits: not documented.

## 6. Turnstile

- Siteverify: `POST https://challenges.cloudflare.com/turnstile/v0/siteverify`. [server-side validation][ts-verify]
- Token: 2,048 characters max, valid 300 seconds, single use. [server-side validation][ts-verify]
- "token-reuse detection is eventually consistent": the stated objective is to "reject at least 99% of repeat validation requests received five seconds or more after the first successful validation". Near-simultaneous replays may both pass. [server-side validation][ts-verify]
- `idempotency_key` makes retries safe; retry `internal-error`. Docs advise rate limiting before validation. [server-side validation][ts-verify]
- Siteverify latency, availability and rate limit: not documented.
- Free: 20 widgets per account, 10 hostnames per widget, "Unlimited challenges (traffic or verification requests)", 7 days of analytics. Enterprise: unlimited widgets, 200 hostnames. Free plan price is zero. [plans][ts-plans]
- Test sitekeys: `1x00000000000000000000AA` pass, `2x00000000000000000000AB` fail, `1x00000000000000000000BB` and `2x00000000000000000000BB` invisible pass and fail, `3x00000000000000000000FF` forced interaction. [testing][ts-test]
- Test secrets: `1x0000000000000000000000000000000AA` pass, `2x0000000000000000000000000000000AA` fail, `3x0000000000000000000000000000000AA` "token already spent". Dummy token `XXXX.DUMMY.TOKEN.XXXX`; real secrets reject it. A test secret returns hostname `example.com` and no `action` or `cdata`. [testing][ts-test]
- Hostnames: at least one, no wildcards; a hostname also authorises its subdomains; "any hostname" is Enterprise. So a preview under a listed parent is covered. [hostname management][ts-host]

## 7. Static assets

- 100,000 files per Worker version on Paid (wrangler 4.34.0 or later), 25 MiB per file. [limits][w-lim]
- `run_worker_first`: default `false` serves a matching asset without running the Worker; `true` always runs it; or up to 100 glob patterns with `*` and `!`. [binding][sa-bind]
- "Requests to static assets are free and unlimited." Requests that run the Worker are billed. No storage charge. [billing and limitations][sa-bill]
- After a deployment, HTML and asset requests may hit different versions and asset requests can fail. [billing and limitations][sa-bill]
- Raisable: not documented.

## 8. Deployments

- A version captures code, assets, bindings and compatibility settings. "State changes for associated storage resources such as KV, R2, Durable Objects, and D1 are not tracked with versions." [versions][dep-ver]
- Kept: 30 days, and the 100 most recent always. A deployment holds 1 or 2 versions. [versions][dep-ver]
- Rollback: `wrangler rollback [VERSION_ID]` or dashboard; makes a new deployment at 100%; only the last 100 versions. [rollbacks][dep-roll], [wrangler][dep-wr]
- "Resources connected to your Worker will not be changed during a rollback." So D1 schema and data stay. [rollbacks][dep-roll]
- A rollback can be refused when a bound R2 bucket, KV namespace or queue no longer exists, or after a Durable Object migration. [rollbacks][dep-roll]
- API: `POST /accounts/{account_id}/workers/scripts/{script_name}/deployments` with `versions[{version_id, percentage}]`. `force`: "the deployment will be created even if normally blocked by something such rolling back to an older version when a secret has changed". [API][dep-api]
- Provider: `cloudflare_workers_deployment`, `strategy = "percentage"`, percentages total 100, optional `force`. No rollback resource: roll back by pointing it at an old `version_id`. [provider][tf-dep]
- Repo: the deployment is bound to the version Terraform just built (`cloudflare_worker_version`), so the next apply undoes a manual rollback (inference). [provider][tf-ver]
- `wrangler secret put` creates a version and deploys it at once; `versions secret put` only creates it. [secrets][dep-sec]
- Gradual: `wrangler versions upload` then `versions deploy` by percentage; chosen per request unless version affinity, so mind version skew. [gradual deployments][dep-grad]
- Automatic health-based rollback: no docs page describes it. A 2024 post lists "Roll back deployments automatically when the error rate spikes" as planned. [blog](https://blog.cloudflare.com/workers-production-safety)
- Custom domain: Cloudflare creates the DNS record and a certificate per hostname (hostname appears in CT logs). Fails on a hostname with an existing CNAME; taking over from another Worker needs `override_existing_origin`; deleting the domain keeps the certificate. 100 per zone. [custom domains][dep-dom] Time to a working certificate on first deploy: not documented.
- Price and raisable limits: none stated.

## 9. Observability

- Workers Logs: 7-day retention, 256 KB per log, 5 TB a day on Paid, `head_sampling_rate` default 1. `observability.enabled` turns on logs only. [Workers Logs][obs-logs]
- Price, shared by logs and traces: 50 GB ingest and 10 GB-month stored included, then $0.25 per GB ingested and $0.10 per GB-month; 7-day default retention. [Observability pricing][obs-price]
- Traces: "Workers tracing is currently in open beta" [known limitations][obs-known]; the overview also says "While automatic tracing is in early beta". Enable with `observability.traces.enabled`; head sampling, default 1. [traces][obs-tr]
- Automatic spans: fetch, binding calls (KV, R2, D1 and so on), handlers (fetch, scheduled, queue), plus custom spans. [traces][obs-tr] D1 spans carry rows read and written; R2 spans and `queue_send`, `queue_sendBatch` exist. [spans][obs-span]
- Limits: no trace context propagation to non-Cloudflare services; span and attribute names not final; non-I/O spans show 0 ms. [known limitations][obs-known]
- OTLP export: destination has an endpoint and custom headers; separate ones for traces and logs; created in the dashboard. [export][obs-exp]
- Encoding: "Cloudflare does not support the binary format for OTLP ingestion." "A custom receiver must accept OTLP over HTTP with JSON encoding." [export][obs-exp]
- Delivery "may take several minutes". "Workers infrastructure metrics and custom metrics cannot be exported through OpenTelemetry". [OTel export][obs-otel]
- Custom resource attributes on a destination: not documented. Provider 5.27 lists no destination resource; `cloudflare_worker` only names destinations. [provider][tf-worker]
- Analytics Engine: per data point 20 blobs (16 KB total), 20 doubles, 1 index (96 bytes); 250 points per invocation; 3 months retention. [limits][ae-lim] 10M points then $0.25 per million, 1M queries then $1.00 per million; "Currently, you will not be billed". [pricing][ae-price]
- Queue metrics, GraphQL: `queuesBacklogAdaptiveGroups` (the page's example query spells it `queueBacklogAdaptiveGroups`), `queueConsumerMetricsAdaptiveGroups`, `queueMessageOperationsAdaptiveGroups` (lag, retries, outcome `success`, `dlq`, `fail`). Dead letters: DLQ backlog, or outcome `dlq`. Live `backlog_count`, `backlog_bytes`, oldest message time via REST and `env.QUEUE.metrics()`. [metrics][q-met]
- Health Checks: a zone plan feature; number of checks Free 0, Pro 10, Business 50, Enterprise 1,000. [Health Checks][health] Provider: `cloudflare_healthcheck`, `GET` or `HEAD`. [provider][tf-health] Whether it can probe a Worker custom domain: not documented.

## 10. VictoriaTraces

- OTLP/HTTP endpoint: `/insert/opentelemetry/v1/traces`, port 10428. The page names no encoding. [ingestion][vt-ing]
- It does parse JSON: v0.8.2 (2026-04-27) has "fix parsing error for OTLP/JSON when numeric values are passed as numbers instead of strings". So use v0.8.2 or later. [changelog][vt-log]

## Not documented

- Siteverify latency, availability and rate limit.
- R2 request rate per bucket.
- Rate Limiting binding: cost, namespace count limit.
- D1: maximum statements per `batch()`; FTS5 performance and size; whether read replication is still beta.
- Queues: whether delayed retries count against retention (only "messages that reach the maximum message retention are deleted"); effective retention of a DLQ that has a consumer.
- Which Workers, Queues and D1 limits can actually be raised, beyond D1 account storage.
- Automatic health-based rollback (announced as planned, not documented as shipped).
- First-deploy certificate time for a custom domain.
- Custom resource attributes on an OTLP destination.
- Health Checks against a Worker custom domain.
- VictoriaTraces: a statement of accepted OTLP/HTTP encodings (only the changelog fix).

[w-lim]: https://developers.cloudflare.com/workers/platform/limits/
[w-price]: https://developers.cloudflare.com/workers/platform/pricing/
[w-ctx]: https://developers.cloudflare.com/workers/runtime-apis/context/
[w-cron]: https://developers.cloudflare.com/workers/configuration/cron-triggers/
[q-lim]: https://developers.cloudflare.com/queues/platform/limits/
[q-price]: https://developers.cloudflare.com/queues/platform/pricing/
[q-batch]: https://developers.cloudflare.com/queues/configuration/batching-retries/
[q-js]: https://developers.cloudflare.com/queues/configuration/javascript-apis/
[q-conc]: https://developers.cloudflare.com/queues/configuration/consumer-concurrency/
[q-dlq]: https://developers.cloudflare.com/queues/configuration/dead-letter-queues/
[q-deliv]: https://developers.cloudflare.com/queues/reference/delivery-guarantees/
[q-how]: https://developers.cloudflare.com/queues/reference/how-queues-works/
[q-met]: https://developers.cloudflare.com/queues/observability/metrics/
[d1-lim]: https://developers.cloudflare.com/d1/platform/limits/
[d1-price]: https://developers.cloudflare.com/d1/platform/pricing/
[d1-notes]: https://developers.cloudflare.com/d1/platform/release-notes/
[d1-api]: https://developers.cloudflare.com/d1/worker-api/d1-database/
[d1-retry]: https://developers.cloudflare.com/d1/best-practices/retry-queries/
[d1-repl]: https://developers.cloudflare.com/d1/best-practices/read-replication/
[d1-io]: https://developers.cloudflare.com/d1/best-practices/import-export-data/
[d1-tt]: https://developers.cloudflare.com/d1/reference/time-travel/
[d1-back]: https://developers.cloudflare.com/d1/reference/backups/
[d1-sql]: https://developers.cloudflare.com/d1/sql-api/sql-statements/
[d1-loc]: https://developers.cloudflare.com/d1/configuration/data-location/
[r2-lim]: https://developers.cloudflare.com/r2/platform/limits/
[r2-up]: https://developers.cloudflare.com/r2/objects/upload-objects/
[r2-cons]: https://developers.cloudflare.com/r2/reference/consistency/
[r2-price]: https://developers.cloudflare.com/r2/pricing/
[r2-life]: https://developers.cloudflare.com/r2/buckets/object-lifecycles/
[r2-del]: https://developers.cloudflare.com/r2/buckets/delete-buckets/
[r2-loc]: https://developers.cloudflare.com/r2/reference/data-location/
[rl]: https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/
[ts-verify]: https://developers.cloudflare.com/turnstile/get-started/server-side-validation/
[ts-plans]: https://developers.cloudflare.com/turnstile/plans/
[ts-test]: https://developers.cloudflare.com/turnstile/troubleshooting/testing/
[ts-host]: https://developers.cloudflare.com/turnstile/additional-configuration/hostname-management/
[sa-bind]: https://developers.cloudflare.com/workers/static-assets/binding/
[sa-bill]: https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/
[dep-ver]: https://developers.cloudflare.com/workers/versions-and-deployments/
[dep-roll]: https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/
[dep-grad]: https://developers.cloudflare.com/workers/versions-and-deployments/gradual-deployments/
[dep-wr]: https://developers.cloudflare.com/workers/wrangler/commands/workers/
[dep-api]: https://developers.cloudflare.com/api/resources/workers/subresources/scripts/subresources/deployments/methods/create/
[dep-sec]: https://developers.cloudflare.com/workers/configuration/secrets/
[dep-dom]: https://developers.cloudflare.com/workers/configuration/routing/custom-domains/
[obs-logs]: https://developers.cloudflare.com/workers/observability/logs/workers-logs/
[obs-price]: https://developers.cloudflare.com/observability/pricing/
[obs-tr]: https://developers.cloudflare.com/workers/observability/traces/
[obs-known]: https://developers.cloudflare.com/workers/observability/traces/known-limitations/
[obs-span]: https://developers.cloudflare.com/workers/observability/traces/spans-and-attributes/
[obs-exp]: https://developers.cloudflare.com/observability/export/opentelemetry/
[obs-otel]: https://developers.cloudflare.com/workers/observability/opentelemetry-export/
[ae-lim]: https://developers.cloudflare.com/analytics/analytics-engine/limits/
[ae-price]: https://developers.cloudflare.com/analytics/analytics-engine/pricing/
[health]: https://developers.cloudflare.com/health-checks/
[tf-life]: https://registry.terraform.io/providers/cloudflare/cloudflare/5.27.0/docs/resources/r2_bucket_lifecycle
[tf-r2]: https://registry.terraform.io/providers/cloudflare/cloudflare/5.27.0/docs/resources/r2_bucket
[tf-dep]: https://registry.terraform.io/providers/cloudflare/cloudflare/5.27.0/docs/resources/workers_deployment
[tf-ver]: https://registry.terraform.io/providers/cloudflare/cloudflare/5.27.0/docs/resources/worker_version
[tf-worker]: https://registry.terraform.io/providers/cloudflare/cloudflare/5.27.0/docs/resources/worker
[tf-health]: https://registry.terraform.io/providers/cloudflare/cloudflare/5.27.0/docs/resources/healthcheck
[vt-ing]: https://docs.victoriametrics.com/victoriatraces/data-ingestion/opentelemetry/
[vt-log]: https://docs.victoriametrics.com/victoriatraces/changelog/
