variable "stage" {
  description = "Empty for dev main and prod, pr-<N> for a preview, local-<name> for a stage someone deploys from their machine"
  type        = string

  validation {
    condition     = can(regex("^(pr-[0-9]+|local-[a-z][a-z0-9-]{0,18}[a-z0-9])?$", var.stage))
    error_message = "stage must be empty, pr-<N> or local-<name>, where name is 2 to 20 lowercase letters, digits and dashes and starts with a letter."
  }

  validation {
    condition     = var.stage == "" || var.env == "dev"
    error_message = "Stages only exist in dev."
  }
}

variable "env" {
  description = "dev or prod"
  type        = string

  validation {
    condition     = contains(["dev", "prod"], var.env)
    error_message = "env must be dev or prod."
  }
}

variable "app_name" {}
variable "dist_dir" {}

variable "scripts_dir" {
  description = "Absolute path to deployment/scripts, set in terragrunt.hcl"
  type        = string
}

variable "empty_attachments" {
  description = "Delete every object in the attachments bucket during this apply, which a stage needs right before it is destroyed"
  type        = bool
  default     = false

  validation {
    condition     = !var.empty_attachments || var.stage != ""
    error_message = "Only the attachments bucket of a stage can be emptied."
  }
}

variable "web_build_dir" {
  description = "Absolute path to the static web app build served as Worker assets"
  type        = string
}

variable "zone_name" {
  description = "Zone the worker is served under, set in terragrunt.hcl"
  type        = string
}

variable "migrations_dir" {
  description = "Absolute path to D1 migration SQL files"
  type        = string
}

variable "seed_dir" {
  description = "Absolute path to the sample data bundle that pnpm build writes. Only read when a preview gets its database"
  type        = string
}

variable "oidc_issuer" {
  description = "OIDC issuer for admin sign-in"
  type        = string
  default     = "https://auth.internal.futo.org"
}

variable "oidc_client_id" {
  description = "OIDC client ID for admin sign-in in prod"
  type        = string
}

variable "oidc_client_secret" {
  description = "OIDC client secret for admin sign-in in prod"
  type        = string
  sensitive   = true
}

variable "oidc_client_id_dev" {
  description = "OIDC client ID for admin sign-in in dev and on every stage"
  type        = string
}

variable "oidc_client_secret_dev" {
  description = "OIDC client secret for admin sign-in in dev and on every stage"
  type        = string
  sensitive   = true
}

variable "o11y_vmauth_token" {
  description = "Bearer token for the o11y vmauth gateway. Required outside PR stages, unused by them"
  type        = string
  sensitive   = true
  default     = ""
}

variable "submit_rate_limit" {
  description = "Submissions one client may make per period. Only a stage can change it: dev main and prod keep the default"
  type        = number
  default     = 5

  validation {
    condition     = var.submit_rate_limit >= 1 && floor(var.submit_rate_limit) == var.submit_rate_limit
    error_message = "submit_rate_limit must be a whole number of at least 1."
  }

  validation {
    condition     = var.submit_rate_limit == 5 || var.stage != ""
    error_message = "submit_rate_limit can only differ from 5 on a stage."
  }
}

variable "submit_rate_limit_period" {
  description = "Length of the submit rate limit period in seconds. Cloudflare accepts 10 or 60"
  type        = number
  default     = 60

  validation {
    condition     = contains([10, 60], var.submit_rate_limit_period)
    error_message = "submit_rate_limit_period must be 10 or 60."
  }

  validation {
    condition     = var.submit_rate_limit_period == 60 || var.stage != ""
    error_message = "submit_rate_limit_period can only differ from 60 on a stage."
  }
}

variable "api_key_rate_limit" {
  description = "Requests one API key may make per 60 seconds. Only a stage can change it: dev main and prod keep the default"
  type        = number
  default     = 120

  validation {
    condition     = var.api_key_rate_limit >= 1 && floor(var.api_key_rate_limit) == var.api_key_rate_limit
    error_message = "api_key_rate_limit must be a whole number of at least 1."
  }

  validation {
    condition     = var.api_key_rate_limit == 120 || var.stage != ""
    error_message = "api_key_rate_limit can only differ from 120 on a stage."
  }
}
