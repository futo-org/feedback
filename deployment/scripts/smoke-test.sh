#!/usr/bin/env bash
set -euo pipefail

url="${1:?usage: smoke-test.sh <base url>}"
retries="${SMOKE_TEST_RETRIES:-5}"
turnstile_test_site_key=1x00000000000000000000AA
turnstile_test_token=XXXX.DUMMY.TOKEN.XXXX
body=$(mktemp)
headers=$(mktemp)
trap 'rm -f "$body" "$headers"' EXIT

request() {
  curl -sS -o "$body" -w '%{http_code}' \
    --connect-timeout 10 --max-time 30 \
    --retry "$retries" --retry-delay 10 --retry-max-time "$((retries * 20))" --retry-all-errors \
    "$@"
}

fail() {
  echo "::error::$1"
  exit 1
}

health=$(request "${url}/health") || fail "GET ${url}/health did not answer"
if [ "$health" != 200 ] || ! grep -qE '"status": ?"ok"' "$body"; then
  fail "GET ${url}/health returned ${health}, expected 200 with {\"status\":\"ok\"}"
fi
echo "GET /health: ${health}"

config=$(request "${url}/v1/config") || fail "GET ${url}/v1/config did not answer"
if [ "$config" != 200 ] || ! site_key=$(jq -er '.turnstileSiteKey | strings' "$body" 2>/dev/null) ||
  ! project=$(jq -er '.projects[0].id | strings' "$body" 2>/dev/null); then
  fail "GET ${url}/v1/config returned ${config}, expected 200 with a Turnstile site key and a project"
fi
echo "GET /v1/config: ${config}"

index=$(request -D "$headers" "${url}/") || fail "GET ${url}/ did not answer"
if [ "$index" != 200 ] || ! grep -q '<title>Feedback</title>' "$body" || ! grep -q '/_app/immutable/' "$body"; then
  fail "GET ${url}/ returned ${index}, expected 200 with the web app"
fi
for header in "content-security-policy: .*frame-ancestors 'none'" 'x-content-type-options: nosniff' 'strict-transport-security: max-age='; do
  if ! grep -qiE "^${header}" "$headers"; then
    fail "GET ${url}/ did not send the header ${header}"
  fi
done
echo "GET /: ${index}"

stage=false
if [[ "$url" =~ ^https://feedback\.(pr-[0-9]+|local-[a-z0-9-]+)\.dev\.[a-z0-9.-]+$ ]]; then
  stage=true
fi

if [ "$site_key" != "$turnstile_test_site_key" ]; then
  if [ "$stage" = true ]; then
    fail "${url} is a stage and must use the Turnstile test keys, its site key is ${site_key}"
  fi
  echo "POST /v1/submit: skipped, ${url} uses a real Turnstile widget"
  exit 0
fi

if [ "$stage" != true ]; then
  fail "${url} uses the Turnstile test keys, so its form has no spam check"
fi

submission=$(jq -n --arg project "$project" --arg token "$turnstile_test_token" \
  '{project: $project, category: "bug", title: "Smoke test", description: "Sent by smoke-test.sh", turnstileToken: $token}')
submit=$(request -X POST -H 'content-type: application/json' -d "$submission" "${url}/v1/submit") ||
  fail "POST ${url}/v1/submit did not answer"
if [ "$submit" != 201 ]; then
  fail "POST ${url}/v1/submit returned ${submit}, expected 201: $(head -c 500 "$body")"
fi
echo "POST /v1/submit: ${submit}"
