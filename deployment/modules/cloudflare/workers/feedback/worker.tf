resource "cloudflare_worker" "worker" {
  account_id = local.account_id
  name       = local.resource_name

  observability = {
    enabled = true
    logs = {
      enabled         = true
      invocation_logs = false
    }
  }

  subdomain = {
    enabled          = false
    previews_enabled = false
  }
}

locals {
  rate_limit_namespace_id         = tostring(parseint(substr(sha256(local.resource_name), 0, 7), 16))
  sign_in_rate_limit_namespace_id = tostring(parseint(substr(sha256("${local.resource_name}-sign-in"), 0, 7), 16))
  api_key_rate_limit_namespace_id = tostring(parseint(substr(sha256("${local.resource_name}-api-key"), 0, 7), 16))
  worker_first_paths              = ["/v1/*", "/health"]

  ship_telemetry = var.stage == ""
  o11y_identity = {
    O11Y_PROJECT  = "feedback"
    O11Y_CLUSTER  = "feedback"
    O11Y_PROVIDER = "cloudflare"
    O11Y_REGION   = "world"
  }
}

resource "terraform_data" "source_hash" {
  input = {
    bundle = filesha256("${var.dist_dir}/${var.app_name}/index.js")
    web    = sha256(join("\n", [for file in sort(fileset(var.web_build_dir, "**")) : "${file}:${filesha256("${var.web_build_dir}/${file}")}"]))
  }
}

resource "cloudflare_worker_version" "worker" {
  account_id = local.account_id
  worker_id  = cloudflare_worker.worker.id
  bindings = concat([
    {
      name = "ENVIRONMENT"
      type = "plain_text"
      text = var.env
    },
    {
      name = "DB"
      type = "d1"
      id   = cloudflare_d1_database.feedback.id
    },
    {
      name        = "ATTACHMENTS"
      type        = "r2_bucket"
      bucket_name = cloudflare_r2_bucket.attachments.name
    },
    {
      name       = "INTAKE_QUEUE"
      type       = "queue"
      queue_name = cloudflare_queue.intake.queue_name
    },
    {
      name = "DEAD_LETTER_QUEUE"
      type = "plain_text"
      text = cloudflare_queue.dead_letter.queue_name
    },
    {
      name         = "SUBMIT_RATE_LIMITER"
      type         = "ratelimit"
      namespace_id = local.rate_limit_namespace_id
      simple = {
        limit  = var.submit_rate_limit
        period = var.submit_rate_limit_period
      }
    },
    {
      name         = "SIGN_IN_RATE_LIMITER"
      type         = "ratelimit"
      namespace_id = local.sign_in_rate_limit_namespace_id
      simple = {
        limit  = 20
        period = 60
      }
    },
    {
      name         = "API_KEY_RATE_LIMITER"
      type         = "ratelimit"
      namespace_id = local.api_key_rate_limit_namespace_id
      simple = {
        limit  = var.api_key_rate_limit
        period = 60
      }
    },
    {
      name = "TURNSTILE_SITE_KEY"
      type = "plain_text"
      text = local.turnstile.sitekey
    },
    {
      name = "TURNSTILE_SECRET_KEY"
      type = "secret_text"
      text = local.turnstile.secret
    },
    {
      name = "OIDC_ISSUER"
      type = "plain_text"
      text = var.oidc_issuer
    },
    {
      name = "OIDC_CLIENT_ID"
      type = "plain_text"
      text = local.oidc_client_id
    },
    {
      name = "OIDC_CLIENT_SECRET"
      type = "secret_text"
      text = local.oidc_client_secret
    },
    ], [
    for name, value in local.o11y_identity : {
      name = name
      type = "plain_text"
      text = value
    }
    ], local.ship_telemetry ? [
    {
      name = "O11Y_GATEWAY_URL"
      type = "plain_text"
      text = local.o11y_gateway
    },
    {
      name = "O11Y_TOKEN"
      type = "secret_text"
      text = var.o11y_vmauth_token
    },
    {
      name = "O11Y_TRACE_SAMPLE_RATE"
      type = "plain_text"
      text = "0.1"
    },
  ] : [])
  compatibility_date  = "2026-12-16"
  compatibility_flags = ["nodejs_compat"]
  main_module         = "index.js"
  modules = [
    {
      content_file = "${var.dist_dir}/${var.app_name}/index.js"
      content_type = "application/javascript+module"
      name         = "index.js"
    },
    {
      content_file = "${var.web_build_dir}/_headers"
      content_type = "text/plain"
      name         = "_headers"
    }
  ]
  assets = {
    directory = var.web_build_dir
    config = {
      not_found_handling = "single-page-application"
      run_worker_first   = local.worker_first_paths
    }
  }
  lifecycle {
    replace_triggered_by = [
      terraform_data.source_hash
    ]

    precondition {
      condition     = !local.ship_telemetry || nonsensitive(var.o11y_vmauth_token != "")
      error_message = "TF_VAR_o11y_vmauth_token is required outside PR stages: dev main and prod always ship telemetry to o11y."
    }
  }

  depends_on = [null_resource.d1_migrations]
}

resource "cloudflare_workers_deployment" "worker" {
  account_id  = local.account_id
  script_name = cloudflare_worker.worker.name
  strategy    = "percentage"
  versions = [
    {
      percentage = 100
      version_id = cloudflare_worker_version.worker.id
    }
  ]
}

resource "cloudflare_workers_cron_trigger" "heartbeat" {
  account_id  = local.account_id
  script_name = cloudflare_worker.worker.name
  schedules   = [{ cron = "*/5 * * * *" }]
  depends_on  = [cloudflare_workers_deployment.worker]
}

resource "cloudflare_workers_custom_domain" "worker" {
  account_id = local.account_id
  hostname   = module.domain.fqdn
  service    = cloudflare_worker.worker.name
  zone_name  = var.zone_name
  depends_on = [cloudflare_workers_deployment.worker]
}

module "domain" {
  source = "git::https://github.com/immich-app/devtools.git//tf/shared/modules/domain?ref=629baec27565830046eb5b8ae70fbed4724ee3f5"

  app_name = var.app_name
  stage    = var.stage
  env      = var.env
  domain   = var.zone_name
}

output "url" {
  description = "Base URL the worker serves on in this env and stage (dev main, prod or a pr-<N> preview)"
  value       = "https://${module.domain.fqdn}"
}
