# o11y bundle

The feedback Worker's Grafana dashboard and alert rules, shipped to FUTO's o11y stack ([immich-app/futo-o11y-platform](https://github.com/immich-app/futo-o11y-platform)) as one signed OCI artifact, `ghcr.io/futo-org/feedback/o11y-manifests:main`. This is Model A in that repository's `docs/06-dashboards-and-alerts-guide.md`.

| Source                  | Becomes                                                        |
| ----------------------- | -------------------------------------------------------------- |
| (generated)             | `GrafanaFolder` `feedback`, the project's folder in Grafana    |
| `dashboards/<uid>.json` | a `GrafanaDashboard` with the JSON embedded as `spec.gzipJson` |
| `alerts/*.yaml`         | `GrafanaAlertRuleGroup`s, shipped as they are                  |

`render-manifests.sh` builds the bundle into `build/o11y` and rejects anything o11y would apply wrongly. `.github/workflows/o11y.yml` runs it on every pull request that touches this directory. On `main` it also pushes the result with `flux push artifact` and signs it with cosign, without a key.

```bash
# renders build/o11y, checks that kustomize assembles it and validates it with kubeconform
MISE_ENV=o11y mise run o11y:render
```

The tools (jq, yq, kustomize, kubeconform, flux2, cosign) and the task are in `.mise/config.o11y.toml`, locked in `.mise/mise.o11y.lock`. Only `MISE_ENV=o11y` loads them, so no other job installs them. After you change a version there, run `MISE_ENV=o11y mise lock`.

## Work on the dashboard

```bash
docker compose --profile o11y up -d
```

Open http://localhost:9184/d/feedback-overview. Grafana reads `o11y/dashboards/` directly and has the same data source names and uids as production. `server/.dev.vars.example` already points the Worker at the local gateway, so `wrangler dev` with a copy of it fills the dashboard. Local data has `env="dev"`.

To change a panel, edit it in Grafana, then use **Export**, replace the file here with the JSON and run `pnpm format:fix`. Grafana cannot save over the file. A changed file shows up within ten seconds.

- Counters arrive as one-minute sums, `<name>:1m_sum_samples`. Read them with `sum_over_time`, not `rate`.
- Durations arrive as `vmrange` buckets. Sum them by `vmrange` before `histogram_quantile`.
- Gauges arrive every 5 minutes. Read them with `last_over_time` over 15 minutes or more.
- `feedback_dependency_up` covers `d1`, `r2`, `queue` and `issuer`, each with 3 seconds to answer. Turnstile is left out: its only check is a verification, and a fake token counts as a failed one.
- `feedback_queue_backlog_messages` and `feedback_queue_oldest_message_age_seconds` come from the `queue` check, so they stop while `feedback_dependency_up{dependency="queue"}` is 0. Only the intake queue is measured.
- `feedback_dead_letter_objects` stops counting at 1,000. Read 1,000 as "1,000 or more".
- `feedback_purged:1m_sum_samples` counts what the 30-day purge removed, by `resource`: `report` or `object`. Every run that finishes writes it, also at 0. No panel shows it, and `feedback-purge-stopped` reads its absence.
- Give every panel a title and a description that says what bad looks like.

## Alerts

Every rule has `project: feedback` and a `severity`. The platform routes on `project` to Rootly, which turns `critical` into high urgency and `warning` into medium. Rootly posts every alert that fires or resolves to the Zulip channel `feedback-alerts`, in the topic `feedback-<env>` of that o11y stack.

| Rule                         | Severity | Fires when                                                                 |
| ---------------------------- | -------- | -------------------------------------------------------------------------- |
| `feedback-heartbeat`         | critical | no heartbeat for 15 minutes                                                |
| `feedback-submit-errors`     | critical | over 5% of submits, and at least 3, answer 5xx in 15 minutes               |
| `feedback-dead-letter-stuck` | critical | the dead-letter prefix has held objects for a day                          |
| `feedback-errors`            | warning  | over 5% of all requests, and at least 3, answer 5xx in 15 minutes          |
| `feedback-submit-slow`       | warning  | submit p95 is over 500 ms for 15 minutes                                   |
| `feedback-dependency-down`   | warning  | a dependency check fails for 10 minutes                                    |
| `feedback-intake-stalled`    | warning  | the oldest report in the intake queue is over 10 minutes old for 7 minutes |
| `feedback-intake-slow`       | warning  | p95 from submit to stored is over 5 minutes in the last 15                 |
| `feedback-dead-letter-lane`  | warning  | a report reached the dead-letter lane in the last 90 minutes               |
| `feedback-submit-flood`      | warning  | over 900 submits are accepted in 15 minutes, 1 per second                  |
| `feedback-database-size`     | warning  | D1 is over 70% of its 10 GB cap                                            |
| `feedback-purge-stopped`     | warning  | the heartbeat arrives but no purge count has for an hour, for 15 minutes   |

- The error rules need 3 failures, so one failure on a quiet night is not a 100% error ratio.
- `feedback-intake-stalled` covers reports that wait, `feedback-intake-slow` covers reports that were stored late. The cron measures the queue every 5 minutes, so a stall alerts 17 to 22 minutes after its first report. The 7 minutes let one more measurement arrive: a report whose fast retries end after 13 minutes has then left the queue, and `feedback-dead-letter-lane` has fired instead.
- With few reports, p95 is the slowest one. A single report that took over 5 minutes is enough for `feedback-intake-slow`.
- The dead-letter lane retries every hour. The 90-minute window keeps the alert steady between retries.
- `feedback-submit-flood` counts only `201`, because a refused submit stores nothing. A test in `server/src/telemetry.test.ts` fails when its query no longer matches what the Worker sends. Another does the same for `feedback-intake-slow`.
- `feedback-purge-stopped` is silent while the heartbeat is missing, so a Worker that is down raises one alert and not two.
- `feedback-heartbeat` also fires when the metric has never arrived. Deploy the Worker with its gateway settings before the platform picks up this bundle.
- Write `$__interval`, never `${...}`, in `alerts/`. Flux substitutes `${...}` when it applies the bundle, and the render script rejects it.

## No recording rules

The Worker already aggregates each metric to one-minute sums at the gateway, and nothing here looks back further than two days. Raw queries are fast enough, so there is no `rules/` directory and the project does not need its own `vmalert`. Add both when a query over 30 days or more becomes slow.

## The platform's side

The platform repository holds the Flux `OCIRepository` that pulls the artifact, the tenant for `project=feedback, cluster=feedback`, and the Rootly route. It accepts only a signature from `.github/workflows/o11y.yml` on `main` of `futo-org/feedback`. If the repository, the workflow file or the branch is renamed, change the platform first.

The GHCR package has to be public, because the clusters pull it without credentials. GHCR creates it as private on the first publish, so an organization admin changes it once. To check a published artifact:

```bash
cosign verify ghcr.io/futo-org/feedback/o11y-manifests:main \
  --certificate-oidc-issuer https://token.actions.githubusercontent.com \
  --certificate-identity https://github.com/futo-org/feedback/.github/workflows/o11y.yml@refs/heads/main
```
