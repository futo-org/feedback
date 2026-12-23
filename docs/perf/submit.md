# Submit under load

`load:submit` was measured 2026-12-23 at commit `5ffd370`, `load:mixed` 2026-12-22 and not again since. Both on one machine (Intel i9-12900H, 20 threads, 94 GB RAM, ZFS) with local workerd, D1, R2 and queue. Load generator, Worker and stubs share the machine.

**Submit alone meets its p95 budget locally in both runs, but the second run still fails**: k6 could not send 49 of 21,008 reports, and the threshold is 0. Every report that was sent got a `201` and was stored.

**Submit with reads did not meet its budget on 2026-12-22**: both mixed runs exit 99. The cause was the 14.4 MiB reports in the burst, which local workerd cannot copy fast enough. The same load without them passed.

## Commands

```sh
mise run load:submit
mise exec -- pnpm --filter feedback-server seed:scale
mise run load:mixed
```

`load:submit` takes about 6 minutes. `load:mixed` needs `seed:scale` once and works on a copy of that database.

The command starts the Worker with its own state in `server/.wrangler/load`, runs k6, waits for the queue, compares stored rows with accepted reports, and deletes the state. It exits with k6's code when a threshold is missed, or 1 when a report is lost, doubled or dead-lettered.

| variable                              | default                                                                         |
| ------------------------------------- | ------------------------------------------------------------------------------- |
| `SUSTAINED_RATE`, `SUSTAINED_SECONDS` | 50, 300                                                                         |
| `BURST_RATE`, `BURST_SECONDS`         | 200, 30                                                                         |
| `SUBMIT_BUDGET_MS`                    | 500                                                                             |
| `REPORT_MIX`                          | `text=79,typed=10,screenshot=10,three-files=1`                                  |
| `READ_RATE`                           | 1 per second for each of the read scenarios (20 when this was measured, 49 now) |
| `BASE_URL`                            | none: starts a local Worker. Set it for a stage                                 |

## Setup

- Rate limits: the submit limit and the API key limit are raised to 1,000,000 per minute for this command only. The client address is not varied. `wrangler.jsonc` keeps 5 and 120 per 60 seconds.
- Turnstile: always-pass test keys. The siteverify call goes to a stub on port 8793, and the load entrypoint refuses every other outside address.
- Telemetry: on, sent to the same stub, which counts it.
- Wrangler's local trace collector is off (`X_LOCAL_OBSERVABILITY=false`). It is not part of the product, and with it a text-only burst had a p95 of 100 to 234 ms instead of 11 ms.

## Payload mix

The mix is an assumption, not taken from real reports.

| share | report                                                                        |
| ----- | ----------------------------------------------------------------------------- |
| 79%   | text only, description median 600 characters, up to 10,000                    |
| 10%   | typed `immich`/`datetime` report with 80 tags                                 |
| 10%   | one screenshot, 200 to 500 KiB                                                |
| 1%    | three files of 4.8 MiB, 14.4 MiB in all, close to the largest accepted report |

Every title is unique. Reports without files are sent as JSON, as the SDK does; the rest as multipart. The first draft had 2% three-file reports. That missed the burst budget, see [Limit](#limit).

## Submit

| run                  | measured   | phase     | rate reached | p50 ms | p95 ms | p99 ms | errors | not sent | budget     |
| -------------------- | ---------- | --------- | ------------ | ------ | ------ | ------ | ------ | -------- | ---------- |
| 1                    | 2026-12-23 | sustained | 50.0/s       | 10.8   | 36.0   | 177.2  | 0      | 0        | pass       |
| 1                    | 2026-12-23 | burst     | 200.1/s      | 74.1   | 195.5  | 311.3  | 0      | 0        | pass       |
| 2                    | 2026-12-23 | sustained | 49.9/s       | 12.2   | 41.8   | 427.6  | 0      | **49**   | **missed** |
| 2                    | 2026-12-23 | burst     | 200.1/s      | 63.7   | 143.4  | 292.1  | 0      | 0        | pass       |
| no three-file report | 2026-12-22 | sustained | 50.0/s       | 7.2    | 21.0   | 28.7   | 0      | 0        | pass       |
| no three-file report | 2026-12-22 | burst     | 200.1/s      | 5.7    | 22.0   | 43.9   | 0      | 0        | pass       |

| run                  | measured   | accepted | stored | files stored | dead letters | drain    | workerd peak memory | load average before, after | exit |
| -------------------- | ---------- | -------- | ------ | ------------ | ------------ | -------- | ------------------- | -------------------------- | ---- |
| 1                    | 2026-12-23 | 21,008   | 21,008 | 2,738        | 0            | 1,095 ms | 1,030 MiB           | 1.4, 2.6                   | 0    |
| 2                    | 2026-12-23 | 20,959   | 20,959 | 2,737        | 0            | 609 ms   | 1,044 MiB           | 2.5, 1.5                   | 99   |
| no three-file report | 2026-12-22 | 21,006   | 21,006 | 2,102        | 0            | 1,008 ms | 974 MiB             | 1.9, 4.5                   | 0    |

- Run 2 stalled in the sustained phase: its slowest answer took 4.3 s. k6 had all 80 of its virtual users for text reports waiting and could not start 49 more. The p95 stayed at 41.8 ms. What stalled is not known.
- The third run, without three-file reports, was stopped on 2026-12-23 before it had a result. Its rows are from 2026-12-22.
- The p95 covers all report types of a phase. The three-file reports alone are over 500 ms in the burst: p95 2.2 s in run 1 and 1.4 s in run 2.
- On 2026-12-22 the two runs with the full mix had a burst p95 of 344 and 346 ms, and none was missed. Two runs a day are too few to say why the burst is faster now.

Drain is the time from the last `201` until every report is in D1. The budget is 25 s, below the 30 s delay of the first retry.

Two short runs on 2026-12-22 (20 s, then a 10 s burst) reached a burst p95 of 410 ms and 550 ms, and the second one failed. They were not repeated.

## Submit with reads

**Measured 2026-12-22, before the changes up to `5ffd370`, and not run again.** The same submit load plus 20 reads per second on a copy of the 1,000,000 report database. `load:mixed` sends 49 reads per second now, so these numbers do not say what it would show today.

| run                  | sustained p95 ms | burst p95 ms | burst rate | not sent | slowest read p95 ms            | reads over 300 ms | drain    | workerd peak memory | load average before, after | exit |
| -------------------- | ---------------- | ------------ | ---------- | -------- | ------------------------------ | ----------------- | -------- | ------------------- | -------------------------- | ---- |
| 1                    | 71.3             | **631.9**    | 199.7/s    | **92**   | **346.0** list by kind         | **3 of 20**       | 5,155 ms | 1,556 MiB           | 2.3, 2.1                   | 99   |
| 2                    | 64.6             | **625.0**    | 199.6/s    | **99**   | **311.9** updated, common term | **1 of 20**       | 5,026 ms | 1,564 MiB           | 2.1, 1.9                   | 99   |
| no three-file report | 65.7             | 190.9        | 200.1/s    | 0        | 126.6 updated, common term     | 0 of 20           | 2,204 ms | 1,297 MiB           | 4.5, 3.5                   | 0    |

No run had a 4xx, a 5xx, a lost report or a dead letter: 20,994, 20,990 and 21,006 accepted and stored.

The read p95 covers the whole run, and the burst is only 9% of it. In runs 1 and 2 most scenarios stay under 300 ms at p95 while the p99 of every scenario is 6.4 to 9.7 s, so reads do stall during the burst.

## Limit

The limit is local workerd copying uploads, not the Worker's own code. All numbers here are from 2026-12-22.

- 1% of 200/s is two 14.4 MiB reports per second, about 29 MB/s. Without them, everything passes. At 50/s the full mix passes in a short mixed run too, with 104 ms as the slowest read p95.
- Local workerd runs the Worker and the D1, R2 and queue simulators in one process, and one thread did most of the work: about 55% busy with a text-only burst, about 90% with 2% three-file reports.
- The Worker itself used 14% of a CPU with text only and 25% with 2% three-file reports, about 28 ms per 14.4 MiB upload. The rest is simulators, byte copying and disk.
- With 2% three-file reports the burst p95 was 749 to 1,351 ms and 65 to 309 reports were not sent, in three short runs.

These profiles come from short runs with a slightly different mix, not from the runs in the tables.

## Outbound requests

Counted by the stub over runs 1 and 2 of 2026-12-23, per accepted report:

| request                              | per submit |
| ------------------------------------ | ---------- |
| Turnstile siteverify                 | 1.00       |
| gateway, request metrics             | 1.00       |
| gateway, trace                       | 1.00       |
| gateway, consumer metrics, per batch | 0.02       |
| **total**                            | **3.02**   |
| **to the gateway**                   | **2.02**   |

A submit sends 2.8 kB to the gateway. At 200 submits per second the gateway gets about 400 requests and 0.55 MB per second. Reads add two gateway requests each. The local Worker traces every request. dev and prod trace one in ten, which makes it about 220 requests per second.

## On a deployed stage

Not run yet. It needs the 1Password CLI signed in to `immich.1password.com`.

```sh
SUBMIT_RATE_LIMIT=20000 mise run stage apply load
BASE_URL="$(mise run stage output load -raw url)" mise run load:submit
mise run stage destroy load
```

- Set `SUBMIT_RATE_LIMIT` in the environment of the `mise run stage` command. All requests come from one address, which cannot be faked on Cloudflare, and 200/s is 12,000 per 60 seconds. Only a stage accepts a limit other than 5.
- The load command counts rows through the D1 API, so it also needs `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` in its environment: the id of the FUTO account and an API token of your own with D1 read. The deploy token stays inside Terraform, so it is not there to reuse. The command stops before sending anything when they are missing or when the host is not a `local-<name>` stage.
- It cannot see the dead-letter queue there. All reports stored within 25 s means none was dead-lettered. Memory and outbound requests are not reported either.
- The upload needs about 40 MB/s of bandwidth in the burst.
- `load mixed` also needs `API_KEY`, a stage applied with `API_KEY_RATE_LIMIT=20000` because the key sends about 2,400 requests per 60 seconds, and reports in the stage's database. Only previews get sample data; a private stage starts empty.

## Not proven

- Anything about Cloudflare's speed: R2, D1, queue, Turnstile and the network are local or stubbed, and answer in about no time.
- Cloudflare's 128 MB limit per isolate. The memory above is one process with the Worker and every simulator.
- More than one isolate or location. Locally there is one of each.
- That the rate limiter counts correctly at 20,000 per minute.
- The gateway at 400 requests per second.
- Longer than 5.5 minutes, or real report sizes.
