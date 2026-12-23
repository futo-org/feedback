resource "cloudflare_d1_database" "feedback" {
  account_id = local.account_id
  name       = local.resource_name

  lifecycle {
    ignore_changes = [read_replication]
  }
}

resource "null_resource" "d1_migrations" {
  triggers = {
    database_id     = cloudflare_d1_database.feedback.id
    migrations_hash = sha256(join("", [for f in fileset(var.migrations_dir, "*.sql") : filesha256("${var.migrations_dir}/${f}")]))
  }

  provisioner "local-exec" {
    interpreter = ["/bin/bash", "-c"]
    environment = {
      CLOUDFLARE_ACCOUNT_ID = nonsensitive(local.account_id)
      CLOUDFLARE_API_TOKEN  = nonsensitive(local.api_token)
    }

    command = <<-EOT
      set -eo pipefail
      for f in $(ls ${var.migrations_dir}/*.sql | sort); do
        echo "Applying migration: $f"
        response=$(curl -sS -X POST \
          "https://api.cloudflare.com/client/v4/accounts/$CLOUDFLARE_ACCOUNT_ID/d1/database/${cloudflare_d1_database.feedback.id}/query" \
          -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" \
          -H "Content-Type: application/json" \
          -d "{\"sql\": $(cat "$f" | jq -Rs .)}")

        success=$(echo "$response" | jq -r '.success // false')
        if [ "$success" = "true" ]; then
          continue
        fi

        errors=$(echo "$response" | jq -r '.errors // [] | map(.message) | join("; ")')
        if echo "$errors" | grep -qiE "already exists|duplicate column"; then
          echo "  (already applied): $errors"
          continue
        fi

        echo "Migration $f failed:" >&2
        echo "$response" | jq . >&2
        exit 1
      done
    EOT
  }

  depends_on = [cloudflare_d1_database.feedback]
}
