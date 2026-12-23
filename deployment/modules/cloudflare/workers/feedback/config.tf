terraform {
  backend "pg" {}
  required_version = "~> 1.9"

  required_providers {
    cloudflare = {
      source  = "cloudflare/cloudflare"
      version = ">= 5.22.0, < 5.28.0"
    }
    null = {
      source  = "hashicorp/null"
      version = ">= 3"
    }
  }
}
