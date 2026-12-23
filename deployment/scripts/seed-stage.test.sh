#!/usr/bin/env bash
set -euo pipefail

scripts="$(cd "$(dirname "$0")" && pwd)"
script="${scripts}/seed-stage.sh"
server="${scripts}/../../server"
stub=$(mktemp -d)
trap 'rm -rf "$stub"' EXIT

cat >"$stub/curl" <<'EOF'
#!/usr/bin/env bash
out=/dev/null method=GET data= type=
args=("$@")
for ((i = 0; i < ${#args[@]}; i++)); do
  next="${args[$((i + 1))]:-}"
  case "${args[$i]}" in
    -o) out="$next" ;;
    -X) method="$next" ;;
    --data-binary) data="${next#@}" ;;
    -H) case "$next" in Content-Type:*) type="${next#Content-Type: }" ;; esac ;;
  esac
done
url="${args[-1]}"
path="${url#https://api.cloudflare.com/client/v4/accounts/account/}"
status=500 answer='{"success":false,"errors":[{"message":"unexpected request"}]}'
case "$method $path" in
  'POST d1/database/database-1/query')
    if [ "$(jq -r .sql "$data")" = "SELECT COUNT(*) AS samples FROM api_key WHERE id = '01940000-0000-7000-8000-000000000001'" ]; then
      path=look status="$STUB_LOOK" answer="$STUB_LOOK_ANSWER"
    else
      jq -j .sql "$data" >"$STUB_DIR/sent.sql"
      path=sql status="$STUB_SQL" answer="$STUB_SQL_ANSWER"
    fi
    ;;
  'PUT r2/buckets/feedback-attachments-dev-'*/objects/*)
    key="${path#*/objects/}"
    mkdir -p "$STUB_DIR/sent/$(dirname "$key")"
    cp "$data" "$STUB_DIR/sent/$key"
    status="$STUB_PUT" answer="$STUB_PUT_ANSWER"
    ;;
esac
echo "$method $path $type" >>"$STUB_DIR/log"
printf '%s' "$answer" >"$out"
printf '%s' "$status"
EOF
chmod +x "$stub/curl"

ok='{"success":true,"errors":[],"result":[]}'
refused='{"success":false,"errors":[{"message":"stub refusal"}]}'
samples() {
  printf '{"success":true,"errors":[],"result":[{"success":true,"results":[{"samples":%s}]}]}' "$1"
}

failures=0
report() {
  if [ "$2" = "$3" ]; then
    echo "ok: $1"
  else
    echo "FAIL: $1: expected ${2@Q}, got ${3@Q}: $(cat "$stub/output")"
    failures=$((failures + 1))
  fi
}

run() {
  local code=0 got=fail
  rm -rf "$stub/sent" "$stub/sent.sql"
  : >"$stub/log"
  STUB_DIR="$stub" \
    STUB_LOOK="${look:-200}" STUB_LOOK_ANSWER="${look_answer:-$(samples 0)}" \
    STUB_PUT="${put:-200}" STUB_PUT_ANSWER="${put_answer:-$ok}" \
    STUB_SQL="${sql:-200}" STUB_SQL_ANSWER="${sql_answer:-$ok}" \
    CLOUDFLARE_ACCOUNT_ID=account CLOUDFLARE_API_TOKEN=token PATH="$stub:$PATH" \
    "$script" database-1 "$1" "${bundle:-$stub/bundle}" >"$stub/output" 2>&1 || code=$?
  if [ "$code" -eq 0 ]; then got=pass; fi
  echo "$got after $(wc -l <"$stub/log") requests"
}

says() {
  if grep -qF -- "$1" "$stub/output"; then echo yes; else echo no; fi
}

PREVIEW=feedback-attachments-dev-pr-12

mkdir -p "$stub/bundle/objects/feedback/report-1"
printf "INSERT INTO feedback VALUES ('It''s \"5%%\"\\\\n');\nINSERT INTO comment VALUES (1);\n" >"$stub/bundle/seed.sql"
printf '{"version":1}' >"$stub/bundle/objects/feedback/report-1/data.json"
printf 'line one\nline two\n' >"$stub/bundle/objects/feedback/report-1/file-1"

for bucket in \
  feedback-attachments-dev \
  feedback-attachments-prod \
  feedback-attachments-prod-pr-12 \
  feedback-attachments-prod-local-jo \
  feedback-attachments-dev-local- \
  feedback-attachments-dev-local-Jo \
  feedback-attachments-dev-pr- \
  feedback-attachments-dev-pr-12x \
  "$PREVIEW/../feedback-attachments-prod" \
  "$PREVIEW"$'\n'feedback-attachments-prod \
  feedback-attachments-prod$'\n'"$PREVIEW" \
  "x-$PREVIEW"; do
  report "refuses ${bucket@Q}" "fail after 0 requests" "$(run "$bucket")"
  report "says that it refuses ${bucket@Q}" yes "$(says 'Refusing to seed')"
done

report "needs a bundle" "fail after 0 requests" "$(bundle="$stub/missing" run "$PREVIEW")"
report "says that the bundle is missing" yes "$(says 'has no seed.sql')"

report "keeps a stage that has the sample" "pass after 1 requests" "$(look_answer=$(samples 1) run "$PREVIEW")"
report "says that the stage has the sample" yes "$(says 'already has the sample')"
report "only looks at a stage that has the sample" "POST look application/json" "$(cat "$stub/log")"

report "seeds a private stage" "pass after 4 requests" "$(run feedback-attachments-dev-local-jo)"
report "seeds a preview" "pass after 4 requests" "$(run "$PREVIEW")"
report "uploads every object, then sends the statements" "POST look application/json
PUT r2/buckets/${PREVIEW}/objects/feedback/report-1/data.json application/json
PUT r2/buckets/${PREVIEW}/objects/feedback/report-1/file-1 text/plain
POST sql application/json" "$(cat "$stub/log")"
report "sends the objects unchanged" "" "$(diff -r "$stub/bundle/objects" "$stub/sent" 2>&1)"
report "sends the statements unchanged" "" "$(diff "$stub/bundle/seed.sql" "$stub/sent.sql" 2>&1)"

report "fails when the look is refused" "fail after 1 requests" "$(look=403 look_answer=$refused run "$PREVIEW")"
report "shows why the look was refused" yes "$(says 'stub refusal')"
report "fails when the look is no success" "fail after 1 requests" "$(look_answer=$refused run "$PREVIEW")"
report "fails when the look has no number" "fail after 1 requests" "$(look_answer=$ok run "$PREVIEW")"
report "fails when an upload is refused" "fail after 2 requests" "$(put=403 put_answer=$refused run "$PREVIEW")"
report "shows why the upload was refused" yes "$(says 'stub refusal')"
report "fails when the statements are refused" "fail after 4 requests" "$(sql=400 sql_answer=$refused run "$PREVIEW")"
report "shows why the statements were refused" yes "$(says 'stub refusal')"
report "fails when the statements are no success" "fail after 4 requests" "$(sql_answer=$refused run "$PREVIEW")"

(cd "$server" && mise exec -- node scripts/seed-bundle.ts "$stub/built") >"$stub/output" 2>&1 || true
report "seeds from the built bundle" "pass after 18 requests" "$(bundle="$stub/built" run "$PREVIEW")"
report "sends 14 data files of the built bundle" 14 "$(grep -c '/data.json application/json$' "$stub/log" || true)"
report "sends 2 text files of the built bundle" 2 "$(grep -c '^PUT .* text/plain$' "$stub/log" || true)"
report "sends 68 reports of the built bundle" 68 "$(grep -c '^INSERT INTO feedback ' "$stub/sent.sql" || true)"
report "sends the row it looks for with the built bundle" 1 "$(grep -c "^INSERT OR REPLACE INTO api_key .*'01940000-0000-7000-8000-000000000001'" "$stub/sent.sql" || true)"

if [ "$failures" -gt 0 ]; then
  echo "${failures} seed-stage case(s) failed"
  exit 1
fi
