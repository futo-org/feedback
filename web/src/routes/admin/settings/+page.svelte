<script lang="ts">
  import { buildInfo, toBuildRows } from '#lib/build-info.js';
  import ApiKeysSection from '#lib/components/admin/ApiKeysSection.svelte';
  import SettingsSection from '#lib/components/admin/SettingsSection.svelte';
  import BreadcrumbPage from '#lib/components/BreadcrumbPage.svelte';
  import DetailList from '#lib/components/DetailList.svelte';
  import { Constants } from '#lib/constants.js';
  import { toOptions } from '#lib/options.js';
  import { getAuthStatusQuery } from '#lib/queries/auth.query.js';
  import { createPreloadedQuery } from '#lib/queries/client.js';
  import { Field, Select, themeManager, ThemePreference } from '@immich/ui';

  const status = createPreloadedQuery(getAuthStatusQuery);

  const profile = $derived([
    { label: 'Name', value: status.data.user.name },
    { label: 'Email', value: status.data.user.email },
    { label: 'Role', value: Constants.RoleLabels[status.data.role] },
  ]);
</script>

<svelte:head>
  <title>Settings - Feedback</title>
</svelte:head>

<BreadcrumbPage breadcrumbs={[{ title: 'Settings' }]}>
  <div class="flex flex-col gap-10">
    <SettingsSection title="Profile">
      <DetailList rows={profile} />
    </SettingsSection>

    <ApiKeysSection />

    <SettingsSection title="Theme">
      <Field label="Color scheme" class="sm:max-w-xs">
        <Select
          options={toOptions(ThemePreference, Constants.ThemeLabels)}
          value={themeManager.preference}
          onChange={(preference) => themeManager.setPreference(preference)}
        />
      </Field>
    </SettingsSection>

    <SettingsSection title="About">
      <DetailList rows={toBuildRows(buildInfo)} />
    </SettingsSection>
  </div>
</BreadcrumbPage>
