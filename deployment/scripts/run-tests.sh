#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"

failed=()
for test in *.test.sh; do
  echo "== ${test}"
  "./${test}" || failed+=("$test")
done

if [ "${#failed[@]}" -gt 0 ]; then
  echo "::error::Deploy script tests failed: ${failed[*]}"
  exit 1
fi
