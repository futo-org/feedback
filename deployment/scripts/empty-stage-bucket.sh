#!/usr/bin/env bash
set -euo pipefail

bucket="${1:?usage: empty-stage-bucket.sh <bucket name>}"

if ! [[ "$bucket" =~ ^feedback-attachments-dev-(pr-[0-9]+|local-[a-z][a-z0-9-]{0,18}[a-z0-9])$ ]]; then
  echo "::error::Refusing to empty '${bucket}': only the feedback-attachments-dev-pr-<N> and feedback-attachments-dev-local-<name> buckets of a stage can be emptied"
  exit 1
fi

: "${CLOUDFLARE_ACCOUNT_ID:?is required}"
: "${CLOUDFLARE_API_TOKEN:?is required}"

api="https://api.cloudflare.com/client/v4/accounts/${CLOUDFLARE_ACCOUNT_ID}/r2/buckets/${bucket}"
body=$(mktemp)
trap 'rm -f "$body"' EXIT

request() {
  curl -sS -o "$body" -w '%{http_code}' \
    --connect-timeout 10 --max-time 60 --retry 5 --retry-delay 5 \
    -H @<(printf 'Authorization: Bearer %s' "$CLOUDFLARE_API_TOKEN") \
    -H 'Content-Type: application/json' \
    "$@"
}

require_ok() {
  if [ "$2" != 200 ]; then
    echo "::error::$1 ${bucket} returned $2: $(jq -r '[.errors[]?.message] | join("; ")' "$body" 2>/dev/null || true)"
    exit 1
  fi
}

status=$(request "$api")
if [ "$status" = 404 ]; then
  echo "${bucket} does not exist, nothing to empty"
  exit 0
fi
require_ok "Reading" "$status"

status=$(request -X POST -d '{"jobType":"prefixDelete","prefix":""}' "${api}/jobs")
require_ok "Emptying" "$status"
job=$(jq -r '.result.id' "$body")

for ((poll = 0; poll < ${MAX_POLLS:-120}; poll++)); do
  state=$(jq -r '.result.status' "$body")
  case "$state" in
    COMPLETED)
      echo "Emptied ${bucket}: $(jq -r '.result.prefixDelete.deletedObjects' "$body") objects deleted"
      exit 0
      ;;
    FAILED | CANCELLED)
      echo "::error::Emptying ${bucket} ended as ${state}"
      exit 1
      ;;
  esac
  sleep "${POLL_SECONDS:-5}"
  status=$(request "${api}/jobs/${job}")
  require_ok "Checking the empty job of" "$status"
done

echo "::error::Emptying ${bucket} did not finish in time, run this job again"
exit 1
