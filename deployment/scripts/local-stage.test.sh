#!/usr/bin/env bash
set -euo pipefail

unset ENVIRONMENT SUBMIT_RATE_LIMIT SUBMIT_RATE_LIMIT_PERIOD API_KEY_RATE_LIMIT TF_VAR_submit_rate_limit TF_VAR_submit_rate_limit_period TF_VAR_api_key_rate_limit TF_VAR_empty_attachments

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir -p "$work/bin" "$work/deployment/scripts" "$work/deployment/modules/cloudflare/workers/feedback"
cp "$(dirname "$0")/local-stage.sh" "$work/deployment/scripts/"

cat >"$work/bin/mise" <<'STUB'
#!/usr/bin/env bash
echo "mise $* env=${ENVIRONMENT} stage=${TF_VAR_stage} limit=${TF_VAR_submit_rate_limit:-unset}${TF_VAR_api_key_rate_limit:+ key_limit=$TF_VAR_api_key_rate_limit} empty=${TF_VAR_empty_attachments:-unset} in=${PWD#"$STUB_ROOT"/}" >>"$STUB_LOG"
case " $* " in
  *" -target=terraform_data.empty_attachments "*) exit "${STUB_EMPTY_STATUS:-0}" ;;
esac
STUB
cat >"$work/bin/pnpm" <<'STUB'
#!/usr/bin/env bash
echo "pnpm $*" >>"$STUB_LOG"
STUB
chmod +x "$work/bin/"*

failures=0
report() {
  if [ "$2" = "$3" ]; then
    echo "ok: $1"
  else
    echo "FAIL: $1: expected '$2', got '$3'"
    failures=$((failures + 1))
  fi
}

run() {
  : >"$work/log"
  rm -rf "$work/dist" "$work/web"
  if STUB_LOG="$work/log" STUB_ROOT="$work" PATH="$work/bin:$PATH" \
    "$work/deployment/scripts/local-stage.sh" "$@" >"$work/output" 2>&1; then
    echo pass
  else
    echo fail
  fi
}

calls() { wc -l <"$work/log"; }
first_call() { head -1 "$work/log"; }
last_call() { tail -1 "$work/log"; }
placeholders() { if [ -f "$work/dist/feedback/index.js" ] && [ -f "$work/web/build/index.html" ]; then echo written; else echo missing; fi; }
module=deployment/modules/cloudflare/workers/feedback

for name in '' j 1jo -jo jo- Jo jo.x ../jo 'jo x' abcdefghijklmnopqrstu; do
  report "refuses the name '$name'" 'fail 0' "$(run plan "$name") $(calls)"
done
report 'refuses an unknown action' 'fail 0' "$(run import jo) $(calls)"

for name in dev prod pr-12; do
  report "prefixes the name '$name'" "pass mise run tg plan env=dev stage=local-$name limit=unset empty=unset in=$module" "$(run plan "$name") $(last_call)"
done

report 'always deploys to dev' "pass mise run tg plan env=dev stage=local-jo limit=unset empty=unset in=$module" \
  "$(ENVIRONMENT=prod run plan jo) $(last_call)"
report 'passes the rate limit on' "pass mise run tg plan env=dev stage=local-jo limit=600 empty=unset in=$module" \
  "$(SUBMIT_RATE_LIMIT=600 run plan jo) $(last_call)"
report 'passes the API key rate limit on' "pass mise run tg plan env=dev stage=local-jo limit=unset key_limit=6000 empty=unset in=$module" \
  "$(API_KEY_RATE_LIMIT=6000 run plan jo) $(last_call)"
report 'ignores a stray Terraform variable' "pass mise run tg plan env=dev stage=local-jo limit=unset empty=unset in=$module" \
  "$(TF_VAR_submit_rate_limit=9 run plan jo) $(last_call)"
report 'ignores a stray emptying flag' "pass mise run tg plan env=dev stage=local-jo limit=unset empty=unset in=$module" \
  "$(TF_VAR_empty_attachments=true run plan jo) $(last_call)"
report 'passes tofu options on' "pass mise run tg apply -auto-approve env=dev stage=local-jo limit=unset empty=unset in=$module" \
  "$(run apply jo -auto-approve) $(last_call)"

for action in plan apply; do
  report "builds before $action" 'pass pnpm build 2' "$(run "$action" jo) $(first_call) $(calls)"
done
report 'reads outputs without a build' 'pass 1 missing' "$(run output jo) $(calls) $(placeholders)"
report 'destroys without a build' 'pass 2 written' "$(run destroy jo) $(calls) $(placeholders)"

emptying='-target=terraform_data.empty_attachments env=dev stage=local-jo limit=unset empty=true'
report 'empties the bucket before a destroy' "pass mise run tg apply $emptying in=$module" "$(run destroy jo) $(first_call)"
report 'destroys after the bucket is empty' "pass mise run tg destroy env=dev stage=local-jo limit=unset empty=unset in=$module" \
  "$(run destroy jo) $(last_call)"
report 'empties without a prompt when the destroy has none' "pass mise run tg apply -auto-approve $emptying in=$module" \
  "$(run destroy jo -auto-approve) $(first_call)"
report 'keeps the stage when the bucket cannot be emptied' 'fail 1' "$(STUB_EMPTY_STATUS=1 run destroy jo) $(calls)"

if [ "$failures" -gt 0 ]; then
  echo "${failures} local-stage case(s) failed"
  exit 1
fi
