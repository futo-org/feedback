#!/usr/bin/env bash
set -euo pipefail

usage="usage: mise run stage <plan|apply|destroy|output> <name> [tofu options]"
action="${1:?$usage}"
name="${2:?$usage}"
shift 2

case "$action" in
  plan | apply | destroy | output) ;;
  *)
    echo "$usage" >&2
    exit 1
    ;;
esac

if ! [[ "$name" =~ ^[a-z][a-z0-9-]{0,18}[a-z0-9]$ ]]; then
  echo "'${name}' is not a stage name: use 2 to 20 lowercase letters, digits and dashes, starting with a letter" >&2
  exit 1
fi

root="$(cd "$(dirname "$0")/../.." && pwd)"

export ENVIRONMENT=dev
export TF_VAR_stage="local-${name}"
unset TF_VAR_empty_attachments

for key in SUBMIT_RATE_LIMIT SUBMIT_RATE_LIMIT_PERIOD API_KEY_RATE_LIMIT; do
  unset "TF_VAR_${key,,}"
  if [ -n "${!key:-}" ]; then
    export "TF_VAR_${key,,}=${!key}"
  fi
done

case "$action" in
  plan | apply)
    (cd "$root" && pnpm build)
    ;;
  destroy)
    mkdir -p "${root}/dist/feedback" "${root}/web/build"
    [ -f "${root}/dist/feedback/index.js" ] || echo >"${root}/dist/feedback/index.js"
    [ -f "${root}/web/build/index.html" ] || echo >"${root}/web/build/index.html"
    ;;
esac

cd "${root}/deployment/modules/cloudflare/workers/feedback"

if [ "$action" = destroy ]; then
  approval=()
  for option in "$@"; do
    if [ "$option" = -auto-approve ]; then
      approval=(-auto-approve)
    fi
  done
  TF_VAR_empty_attachments=true mise run tg apply "${approval[@]}" -target=terraform_data.empty_attachments
fi

exec mise run tg "$action" "$@"
