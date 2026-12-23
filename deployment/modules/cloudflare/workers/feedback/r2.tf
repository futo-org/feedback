locals {
  attachments_bucket = "${var.app_name}-attachments${local.resource_suffix}"
  seconds_per_day    = 24 * 60 * 60
}

resource "cloudflare_r2_bucket" "attachments" {
  account_id = local.account_id
  name       = local.attachments_bucket
}

resource "terraform_data" "empty_attachments" {
  count            = var.empty_attachments ? 1 : 0
  triggers_replace = plantimestamp()

  provisioner "local-exec" {
    command = "${var.scripts_dir}/empty-stage-bucket.sh ${local.attachments_bucket}"

    environment = {
      CLOUDFLARE_ACCOUNT_ID = nonsensitive(local.account_id)
      CLOUDFLARE_API_TOKEN  = nonsensitive(local.api_token)
    }
  }
}

resource "cloudflare_r2_bucket_lifecycle" "attachments" {
  account_id  = local.account_id
  bucket_name = cloudflare_r2_bucket.attachments.name

  rules = [
    {
      id         = "Expire dead letters"
      enabled    = true
      conditions = { prefix = "dead-letter/" }
      delete_objects_transition = {
        condition = {
          type    = "Age"
          max_age = 90 * local.seconds_per_day
        }
      }
    },
    {
      id         = "Default Multipart Abort Rule"
      enabled    = true
      conditions = { prefix = "" }
      abort_multipart_uploads_transition = {
        condition = {
          type    = "Age"
          max_age = 7 * local.seconds_per_day
        }
      }
    },
  ]
}
