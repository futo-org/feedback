resource "terraform_data" "seed" {
  count            = startswith(var.stage, "pr-") ? 1 : 0
  triggers_replace = cloudflare_d1_database.feedback.id

  provisioner "local-exec" {
    command = "${var.scripts_dir}/seed-stage.sh ${cloudflare_d1_database.feedback.id} ${cloudflare_r2_bucket.attachments.name} ${var.seed_dir}"

    environment = {
      CLOUDFLARE_ACCOUNT_ID = nonsensitive(local.account_id)
      CLOUDFLARE_API_TOKEN  = nonsensitive(local.api_token)
    }
  }

  depends_on = [null_resource.d1_migrations]
}
