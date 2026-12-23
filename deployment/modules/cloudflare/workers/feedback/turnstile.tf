locals {
  owns_turnstile_widget = var.stage == ""

  turnstile_test_keys = {
    sitekey = "1x00000000000000000000AA"
    secret  = "1x0000000000000000000000000000000AA"
  }

  turnstile = local.owns_turnstile_widget ? {
    sitekey = cloudflare_turnstile_widget.feedback[0].sitekey
    secret  = cloudflare_turnstile_widget.feedback[0].secret
  } : local.turnstile_test_keys
}

resource "cloudflare_turnstile_widget" "feedback" {
  count = local.owns_turnstile_widget ? 1 : 0

  account_id = local.account_id
  name       = local.resource_name
  domains    = [module.domain.fqdn]
  mode       = "managed"
}
