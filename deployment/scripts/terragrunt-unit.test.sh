#!/usr/bin/env bash
set -euo pipefail

unset TF_VAR_stage

unit="$(cd "$(dirname "$0")/../modules/cloudflare/workers/feedback" && pwd)"

failures=0
report() {
  if [ "$2" = "$3" ]; then
    echo "ok: $1"
  else
    echo "FAIL: $1: expected '$2', got '$3'"
    failures=$((failures + 1))
  fi
}

render() {
  (
    cd "$unit"
    env "$@" TF_VAR_tf_state_postgres_conn_str=postgres://nowhere mise exec -- terragrunt render --format json 2>/dev/null
  ) | jq -r '"\(.remote_state.config.schema_name) stage=\(.inputs.stage)"' || echo "render failed"
}

report "dev without a stage" "cloudflare_workers_futo_feedback_dev stage=" "$(render TF_VAR_env=dev)"
report "prod without a stage" "cloudflare_workers_futo_feedback_prod stage=" "$(render TF_VAR_env=prod)"
report "a preview" "cloudflare_workers_futo_feedback_devpr-7 stage=pr-7" "$(render TF_VAR_env=dev TF_VAR_stage=pr-7)"

if [ "$failures" -gt 0 ]; then
  echo "${failures} terragrunt-unit case(s) failed"
  exit 1
fi
