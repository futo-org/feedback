#!/usr/bin/env bash
set -euo pipefail

script="$(cd "$(dirname "$0")" && pwd)/smoke-test.sh"
stub=$(mktemp -d)
trap 'rm -rf "$stub"' EXIT

cat >"$stub/curl" <<'EOF'
#!/usr/bin/env bash
out=/dev/null data= head=/dev/null
args=("$@")
for ((i = 0; i < ${#args[@]}; i++)); do
  if [ "${args[$i]}" = -o ]; then out="${args[$((i + 1))]}"; fi
  if [ "${args[$i]}" = -d ]; then data="${args[$((i + 1))]}"; fi
  if [ "${args[$i]}" = -D ]; then head="${args[$((i + 1))]}"; fi
done
case "${args[-1]}" in
  */health) status="$STUB_HEALTH" body="$STUB_HEALTH_BODY" ;;
  */v1/config) status="$STUB_CONFIG" body="$STUB_CONFIG_BODY" ;;
  */v1/submit) status="$STUB_SUBMIT" body= && echo "$data" >>"$STUB_LOG" ;;
  */) status="$STUB_INDEX" body="$STUB_INDEX_BODY" && printf '%s' "$STUB_INDEX_HEADERS" >"$head" ;;
  *) status=000 body= ;;
esac
if [ "$status" = fail ]; then
  echo "curl: (7) Failed to connect" >&2
  exit 7
fi
printf '%s' "$body" >"$out"
printf '%s' "$status"
EOF
chmod +x "$stub/curl"

OK='{"status":"ok"}'
REAL='{"projects":[{"id":"immich"}],"turnstileSiteKey":"0x4AAAAAAA"}'
TEST='{"projects":[{"id":"immich"}],"turnstileSiteKey":"1x00000000000000000000AA"}'
APP='<title>Feedback</title><link href="/_app/immutable/entry/start.js" />'
OTHER='<!doctype html><html></html>'
CSP=$'content-security-policy: default-src \'self\'; frame-ancestors \'none\'\r\n'
NOSNIFF=$'x-content-type-options: nosniff\r\n'
HSTS=$'strict-transport-security: max-age=31536000\r\n'

PROD=https://feedback.futo.tech
DEV=https://feedback.dev.futo.tech
PREVIEW=https://feedback.pr-12.dev.futo.tech
LOCAL=https://feedback.local-jo.dev.example.com

failures=0
expect() {
  local want="$1" submits="$2" url="$3" code=0 got=fail sent
  shift 3
  : >"$stub/log"
  env STUB_LOG="$stub/log" STUB_HEALTH=200 STUB_HEALTH_BODY="$OK" STUB_CONFIG=200 STUB_CONFIG_BODY="$REAL" \
    STUB_INDEX=200 STUB_INDEX_BODY="$APP" STUB_INDEX_HEADERS="$CSP$NOSNIFF$HSTS" STUB_SUBMIT=201 "$@" PATH="$stub:$PATH" \
    "$script" "$url" >"$stub/output" 2>&1 || code=$?
  if [ "$code" -eq 0 ]; then got=pass; fi
  sent=$(jq -s 'map(select(.project == "immich" and .turnstileToken == "XXXX.DUMMY.TOKEN.XXXX")) | length' "$stub/log")
  if [ "$got" != "$want" ] || [ "$sent" -ne "$submits" ] || { [ "$got" = fail ] && ! grep -q '^::error::' "$stub/output"; }; then
    echo "FAIL: $url $* should $want with $submits submits, got $got with $sent: $(cat "$stub/output")"
    failures=$((failures + 1))
  else
    echo "ok: $url $* -> $want, $submits submits"
  fi
}

expect pass 0 "$PROD"
expect pass 0 "$DEV"
expect pass 0 "$PROD" STUB_HEALTH_BODY='{"status": "ok"}'
expect fail 0 "$PROD" STUB_HEALTH_BODY="$OTHER"
expect fail 0 "$PROD" STUB_HEALTH=204
expect fail 0 "$PROD" STUB_HEALTH=301
expect fail 0 "$PROD" STUB_HEALTH=500
expect fail 0 "$PROD" STUB_HEALTH=fail
expect fail 0 "$PROD" STUB_CONFIG_BODY="$OTHER"
expect fail 0 "$PROD" STUB_CONFIG_BODY='{"projects":[],"turnstileSiteKey":"0x4AAAAAAA"}'
expect fail 0 "$PROD" STUB_CONFIG_BODY='{"projects":[{"id":"immich"}]}'
expect fail 0 "$PROD" STUB_CONFIG=404
expect fail 0 "$PROD" STUB_CONFIG=502
expect fail 0 "$PROD" STUB_CONFIG=fail
expect fail 0 "$PROD" STUB_INDEX_BODY="$OTHER"
expect fail 0 "$PROD" STUB_INDEX=404
expect fail 0 "$PROD" STUB_INDEX=fail
expect pass 0 "$PROD" STUB_INDEX_HEADERS="${HSTS^^}${NOSNIFF^^}$CSP"
expect fail 0 "$PROD" STUB_INDEX_HEADERS=
expect fail 0 "$PROD" STUB_INDEX_HEADERS="$NOSNIFF$HSTS"
expect fail 0 "$PROD" STUB_INDEX_HEADERS="$CSP$HSTS"
expect fail 0 "$PROD" STUB_INDEX_HEADERS="$CSP$NOSNIFF"
expect fail 0 "$PROD" STUB_INDEX_HEADERS=$'content-security-policy: default-src *\r\n'"$NOSNIFF$HSTS"

expect pass 1 "$PREVIEW" STUB_CONFIG_BODY="$TEST"
expect pass 1 "$LOCAL" STUB_CONFIG_BODY="$TEST"
expect fail 1 "$PREVIEW" STUB_CONFIG_BODY="$TEST" STUB_SUBMIT=403
expect fail 1 "$PREVIEW" STUB_CONFIG_BODY="$TEST" STUB_SUBMIT=200
expect fail 1 "$PREVIEW" STUB_CONFIG_BODY="$TEST" STUB_SUBMIT=fail
expect fail 0 "$PREVIEW"
expect fail 0 "$PROD" STUB_CONFIG_BODY="$TEST"
expect fail 0 "$DEV" STUB_CONFIG_BODY="$TEST"
expect fail 0 https://feedback.futo.tech/pr-12.dev.futo.tech STUB_CONFIG_BODY="$TEST"

if [ "$failures" -gt 0 ]; then
  echo "${failures} smoke-test case(s) failed"
  exit 1
fi
