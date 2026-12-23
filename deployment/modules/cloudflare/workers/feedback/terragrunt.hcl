terraform {
  source = "."

  extra_arguments custom_vars {
    commands = get_terraform_commands_that_need_vars()
  }
}

include {
  path = find_in_parent_folders("state.hcl")
}

locals {
  env       = get_env("TF_VAR_env")
  stage     = get_env("TF_VAR_stage", "")
  app_name  = "feedback"
  zone_name = "futo.tech"
}

inputs = {
  app_name    = local.app_name
  zone_name   = local.zone_name
  stage       = local.stage
  scripts_dir = "${get_repo_root()}/deployment/scripts"
}

remote_state {
  backend = "pg"

  config = {
    conn_str    = get_env("TF_VAR_tf_state_postgres_conn_str")
    schema_name = "cloudflare_workers_futo_${local.app_name}_${local.env}${local.stage}"
  }
}
