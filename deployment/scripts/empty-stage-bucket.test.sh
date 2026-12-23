#!/usr/bin/env bash
set -euo pipefail

script="$(cd "$(dirname "$0")" && pwd)/empty-stage-bucket.sh"
stub=$(mktemp -d)
trap 'rm -rf "$stub"' EXIT

cat >"$stub/curl" <<'EOF'
#!/usr/bin/env bash
out=/dev/null method=GET
args=("$@")
for ((i = 0; i < ${#args[@]}; i++)); do
  if [ "${args[$i]}" = -o ]; then out="${args[$((i + 1))]}"; fi
  if [ "${args[$i]}" = -X ]; then method="${args[$((i + 1))]}"; fi
done
url="${args[-1]}"
echo "$method $url" >>"$STUB_LOG"
case "$method $url" in
  POST*/jobs) status="$STUB_CREATE" state="$STUB_CREATE_STATE" ;;
  GET*/jobs/job-1) status=200 state="$STUB_POLL_STATE" ;;
  GET*/r2/buckets/feedback-attachments-dev-pr-12 | GET*/r2/buckets/feedback-attachments-dev-local-jo) status="$STUB_BUCKET" state= ;;
  *) status=500 state= ;;
esac
printf '{"result":{"id":"job-1","status":"%s","prefixDelete":{"deletedObjects":3}},"errors":[]}' "$state" >"$out"
printf '%s' "$status"
EOF
chmod +x "$stub/curl"

failures=0
expect() {
  local want="$1" calls="$2" bucket="$3" code=0 got=fail made
  : >"$stub/log"
  STUB_LOG="$stub/log" STUB_BUCKET="${4:-200}" STUB_CREATE="${5:-200}" \
    STUB_CREATE_STATE="${6:-COMPLETED}" STUB_POLL_STATE="${7:-COMPLETED}" \
    CLOUDFLARE_ACCOUNT_ID=account CLOUDFLARE_API_TOKEN=token \
    MAX_POLLS=3 POLL_SECONDS=0 PATH="$stub:$PATH" \
    "$script" "$bucket" >"$stub/output" 2>&1 || code=$?
  if [ "$code" -eq 0 ]; then got=pass; fi
  made=$(wc -l <"$stub/log")
  if [ "$got" != "$want" ] || [ "$made" -ne "$calls" ]; then
    echo "FAIL: ${bucket@Q} ${*:4} should $want after $calls requests, got $got after $made: $(cat "$stub/output")"
    failures=$((failures + 1))
  else
    echo "ok: ${bucket@Q} ${*:4} -> $want, $calls requests"
  fi
}

PREVIEW=feedback-attachments-dev-pr-12

expect fail 0 feedback-attachments-dev
expect fail 0 feedback-attachments-prod
expect fail 0 feedback-attachments-prod-pr-12
expect fail 0 feedback-attachments-prod-local-jo
expect fail 0 feedback-attachments-dev-local-
expect fail 0 feedback-attachments-dev-local-j
expect fail 0 feedback-attachments-dev-local-Jo
expect fail 0 feedback-attachments-dev-local-jo-
expect fail 0 feedback-attachments-dev-local-jo/../feedback-attachments-prod
expect fail 0 feedback-attachments-dev-local-abcdefghijklmnopqrstu
expect fail 0 feedback-attachments-dev-pr-
expect fail 0 feedback-attachments-dev-pr-12x
expect fail 0 feedback-attachments-dev-pr-12/../feedback-attachments-prod
expect fail 0 "$PREVIEW"$'\n'feedback-attachments-prod
expect fail 0 feedback-attachments-prod$'\n'"$PREVIEW"
expect fail 0 other-attachments-dev-pr-12
expect fail 0 x-feedback-attachments-dev-pr-12

expect pass 1 "$PREVIEW" 404
expect pass 2 feedback-attachments-dev-local-jo 200 200 COMPLETED
expect pass 2 "$PREVIEW" 200 200 COMPLETED
expect pass 3 "$PREVIEW" 200 200 ENQUEUED COMPLETED
expect fail 3 "$PREVIEW" 200 200 RUNNING FAILED
expect fail 3 "$PREVIEW" 200 200 RUNNING CANCELLED
expect fail 5 "$PREVIEW" 200 200 RUNNING RUNNING
expect fail 1 "$PREVIEW" 403
expect fail 2 "$PREVIEW" 200 409
expect fail 2 "$PREVIEW" 200 403

if [ "$failures" -gt 0 ]; then
  echo "${failures} empty-stage-bucket case(s) failed"
  exit 1
fi
