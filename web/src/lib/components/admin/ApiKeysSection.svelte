<script lang="ts">
  import SettingsSection from '#lib/components/admin/SettingsSection.svelte';
  import { toShortList } from '#lib/admin/labels.js';
  import ListRow from '#lib/components/ListRow.svelte';
  import { Constants } from '#lib/constants.js';
  import { formatRelativeTime } from '#lib/format.js';
  import ApiKeyModal from '#lib/modals/ApiKeyModal.svelte';
  import ApiKeySecretModal from '#lib/modals/ApiKeySecretModal.svelte';
  import { searchApiKeysQuery } from '#lib/queries/api-key.query.js';
  import { createPreloadedQuery } from '#lib/queries/client.js';
  import type { ApiKeyResponseDto } from '@futo-org/feedback-sdk';
  import { IconButton, modalManager, Text, type ActionItem } from '@immich/ui';
  import { mdiPencilOutline, mdiPlus } from '@mdi/js';

  const apiKeys = createPreloadedQuery(searchApiKeysQuery);

  const permissionLabels = new Map(Constants.Permissions.map(({ value, label }) => [value, label]));

  const create: ActionItem = {
    title: 'New API key',
    icon: mdiPlus,
    onAction: async () => {
      const created = await modalManager.show(ApiKeyModal, {});
      if (created) {
        await modalManager.show(ApiKeySecretModal, { name: created.name, secret: created.secret });
      }
    },
  };

  const handleEdit = (apiKey: ApiKeyResponseDto) => modalManager.show(ApiKeyModal, { apiKey });

  const toPermissionLabels = ({ permissions }: ApiKeyResponseDto) =>
    permissions.map((permission) => permissionLabels.get(permission) ?? permission);
</script>

<SettingsSection title="API keys" action={create}>
  {#if apiKeys.data.length === 0}
    <Text>No API keys yet.</Text>
  {:else}
    <ul class={Constants.Admin.ListClass} aria-label="API keys">
      {#each apiKeys.data as apiKey (apiKey.id)}
        <li>
          <ListRow title={apiKey.name}>
            {#snippet indicators()}
              {@const labels = toPermissionLabels(apiKey)}
              <Text size="tiny" color="muted" class="max-w-full truncate">
                <span class="max-sm:hidden">{labels.join(', ')}</span>
                <span class="sm:hidden">{toShortList(labels)}</span>
              </Text>
            {/snippet}
            {#snippet time()}
              <span class="max-sm:hidden">{apiKey.createdBy.name} ·</span>
              Created {formatRelativeTime(apiKey.createdAt)}
            {/snippet}
            {#snippet trailing()}
              <IconButton
                icon={mdiPencilOutline}
                aria-label="Edit {apiKey.name}"
                variant="ghost"
                color="secondary"
                shape="round"
                onclick={() => handleEdit(apiKey)}
              />
            {/snippet}
          </ListRow>
        </li>
      {/each}
    </ul>
  {/if}
</SettingsSection>
