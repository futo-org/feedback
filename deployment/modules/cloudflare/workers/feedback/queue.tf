locals {
  message_retention_seconds = 14 * 24 * 60 * 60
}

resource "cloudflare_queue" "intake" {
  account_id = local.account_id
  queue_name = "${local.resource_name}-intake"

  settings = {
    message_retention_period = local.message_retention_seconds
  }
}

resource "cloudflare_queue" "dead_letter" {
  account_id = local.account_id
  queue_name = "${local.resource_name}-intake-dead-letter"

  settings = {
    message_retention_period = local.message_retention_seconds
  }
}

resource "cloudflare_queue_consumer" "intake" {
  account_id        = local.account_id
  queue_id          = cloudflare_queue.intake.queue_id
  type              = "worker"
  script_name       = cloudflare_worker.worker.name
  dead_letter_queue = cloudflare_queue.dead_letter.queue_name

  settings = {
    batch_size       = 100
    max_wait_time_ms = 1000
    max_retries      = 5
    max_concurrency  = 1
    retry_delay      = 30
  }

  depends_on = [cloudflare_workers_deployment.worker]
}

resource "cloudflare_queue_consumer" "dead_letter" {
  account_id  = local.account_id
  queue_id    = cloudflare_queue.dead_letter.queue_id
  type        = "worker"
  script_name = cloudflare_worker.worker.name

  settings = {
    batch_size       = 10
    max_wait_time_ms = 1000
    max_retries      = 96
    max_concurrency  = 1
    retry_delay      = 3600
  }

  depends_on = [cloudflare_workers_deployment.worker]
}
