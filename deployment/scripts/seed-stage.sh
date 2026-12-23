#!/usr/bin/env bash
set -euo pipefail

sample_key_id=01940000-0000-7000-8000-000000000001
usage="usage: seed-stage.sh <database id> <bucket name> <bundle directory>"
database="${1:?$usage}"
bucket="${2:?$usage}"
bundle="${3:?$usage}"

if ! [[ "$bucket" =~ ^feedback-attachments-dev-(pr-[0-9]+|local-[a-z][a-z0-9-]{0,18}[a-z0-9])$ ]]; then
  echo "::error::Refusing to seed '${bucket}': only a stage with a feedback-attachments-dev-pr-<N> or feedback-attachments-dev-local-<name> bucket can be seeded"
  exit 1
fi

: "${CLOUDFLARE_ACCOUNT_ID:?is required}"
: "${CLOUDFLARE_API_TOKEN:?is required}"

if ! [ -s "${bundle}/seed.sql" ] || ! [ -d "${bundle}/objects" ]; then
  echo "::error::${bundle} has no seed.sql or no objects, run pnpm build first"
  exit 1
fi

account="https://api.cloudflare.com/client/v4/accounts/${CLOUDFLARE_ACCOUNT_ID}"
query="${account}/d1/database/${database}/query"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
body="${work}/answer.json"

request() {
  local content_type="$1"
  shift
  curl -sS -o "$body" -w '%{http_code}' \
    --connect-timeout 10 --max-time 60 --retry 5 --retry-delay 5 \
    -H @<(printf 'Authorization: Bearer %s' "$CLOUDFLARE_API_TOKEN") \
    -H "Content-Type: ${content_type}" \
    "$@"
}

require_ok() {
  if [ "$2" != 200 ] || ! jq -e '.success' "$body" >/dev/null 2>&1; then
    echo "::error::$1 returned $2: $(jq -r '[.errors[]?.message] | join("; ")' "$body" 2>/dev/null || true)"
    exit 1
  fi
}

jq -n --arg id "$sample_key_id" '{sql: "SELECT COUNT(*) AS samples FROM api_key WHERE id = \u0027\($id)\u0027"}' >"${work}/look.json"
jq -Rs '{sql: .}' "${bundle}/seed.sql" >"${work}/seed.json"

status=$(request application/json -X POST --data-binary "@${work}/look.json" "$query")
require_ok "Looking for the sample in ${database}" "$status"
if ! samples=$(jq -er '.result[0].results[0].samples | numbers' "$body"); then
  echo "::error::Looking for the sample in ${database} returned no number"
  exit 1
fi

if [ "$samples" -gt 0 ]; then
  echo "${database} already has the sample, nothing to seed"
  exit 0
fi

find "${bundle}/objects" -type f | sort >"${work}/objects"
mapfile -t files <"${work}/objects"
for file in "${files[@]}"; do
  key="${file#"${bundle}/objects/"}"
  case "$key" in
    */data.json) content_type=application/json ;;
    *) content_type=text/plain ;;
  esac
  status=$(request "$content_type" -X PUT --data-binary "@${file}" "${account}/r2/buckets/${bucket}/objects/${key}")
  require_ok "Uploading ${key} to ${bucket}" "$status"
done

status=$(request application/json -X POST --data-binary "@${work}/seed.json" "$query")
require_ok "Seeding ${database}" "$status"
echo "Seeded ${database} and ${bucket}: ${#files[@]} objects"
