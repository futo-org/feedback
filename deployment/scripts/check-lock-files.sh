#!/usr/bin/env bash
set -euo pipefail

cd "$(git rev-parse --show-toplevel)"

mapfile -t modules < <(git grep -l 'required_providers' -- 'deployment' \
  | grep '\.tf$' \
  | xargs -r -n1 dirname \
  | sort -u)

if [ "${#modules[@]}" -eq 0 ]; then
  echo "No Terraform modules with required_providers found." >&2
  exit 0
fi

missing=0
for dir in "${modules[@]}"; do
  lock="$dir/.terraform.lock.hcl"
  if ! git ls-files --error-unmatch "$lock" >/dev/null 2>&1; then
    echo "::error file=$dir/config.tf::Missing committed lock file: $lock"
    missing=1
  elif ! grep -q 'provider "' "$lock"; then
    echo "::error file=$lock::Lock file has no provider entries: $lock"
    missing=1
  else
    echo "ok: $lock"
  fi
done

if [ "$missing" -ne 0 ]; then
  cat >&2 <<'EOT'

One or more modules are missing a committed .terraform.lock.hcl.
Generate it from the module directory with:

  tofu init -backend=false
  tofu providers lock \
    -platform=linux_amd64 -platform=linux_arm64 \
    -platform=darwin_amd64 -platform=darwin_arm64 -platform=windows_amd64
  rm -rf .terraform

Then commit the generated .terraform.lock.hcl.
EOT
  exit 1
fi

echo "All Terraform modules have a committed lock file."
