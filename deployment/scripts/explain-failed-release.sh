#!/usr/bin/env bash
set -euo pipefail

url="${1:?usage: explain-failed-release.sh <base url> [previous commit]}"
previous="${2:-<last good commit>}"

echo "::error title=Production is failing its smoke test::${url} serves the new release and it is broken. The run summary says how to roll back."

cat >>"${GITHUB_STEP_SUMMARY:-/dev/stdout}" <<EOF
## Production is failing its smoke test

${url} already serves this release. Nothing rolls it back on its own.

1. Read the failed "Smoke test" step. If the site works again, rerun this job.
2. Redeploy the last good commit, full SHA:

   \`\`\`
   gh workflow run build.yml --ref main -f commit=${previous}
   \`\`\`

3. Revert the bad commit on main, or the next merge ships it again.

A redeploy only changes code. Database migrations, stored reports, attachments and queued messages stay as they are.
EOF
