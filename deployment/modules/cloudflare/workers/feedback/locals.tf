locals {
  resource_stage  = var.stage != "" ? "-${var.stage}" : ""
  resource_env    = "-${var.env}"
  resource_suffix = "${local.resource_env}${local.resource_stage}"
  resource_name   = "${var.app_name}${local.resource_suffix}"

  is_production      = var.env == "prod"
  o11y_gateway       = local.is_production ? "https://vmauth.futostatus.com" : "https://vmauth.staging.futostatus.com"
  oidc_client_id     = local.is_production ? var.oidc_client_id : var.oidc_client_id_dev
  oidc_client_secret = local.is_production ? var.oidc_client_secret : var.oidc_client_secret_dev
}
