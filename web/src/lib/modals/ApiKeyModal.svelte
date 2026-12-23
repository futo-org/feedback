<script lang="ts">
  import { getApiKeyFormErrors, toApiKeyCreate, toApiKeyForm, toApiKeyUpdate } from '#lib/admin/api-key-form.js';
  import { getFieldErrors, type FieldErrors } from '#lib/admin/errors.js';
  import FormField from '#lib/components/FormField.svelte';
  import { Constants } from '#lib/constants.js';
  import { createApiKeyMutation, deleteApiKeyMutation, updateApiKeyMutation } from '#lib/queries/api-key.query.js';
  import { executeMutation } from '#lib/queries/client.js';
  import {
    Constants as SdkConstants,
    type ApiKeyCreateResponseDto,
    type ApiKeyResponseDto,
    type Permission,
  } from '@futo-org/feedback-sdk';
  import { Button, Checkbox, FormModal, Input, Label, Stack, Text } from '@immich/ui';
  import { mdiKeyPlus, mdiKeyRemove, mdiKeyVariant } from '@mdi/js';
  import { untrack } from 'svelte';

  type Props = { apiKey?: ApiKeyResponseDto; onClose: (created?: ApiKeyCreateResponseDto) => void };

  const { apiKey, onClose }: Props = $props();

  const labels = $derived(
    apiKey
      ? { title: 'Edit API key', icon: mdiKeyVariant, submitText: 'Save' }
      : { title: 'New API key', icon: mdiKeyPlus, submitText: 'Create' },
  );
  let form = $state(untrack(() => toApiKeyForm(apiKey ?? { name: '', permissions: [] })));
  let isSubmitted = $state(false);
  let serverErrors = $state<FieldErrors>({});
  const formErrors = $derived(isSubmitted ? getApiKeyFormErrors(form) : {});
  const errors = $derived<FieldErrors>({ ...formErrors, ...serverErrors });

  const setPermission = (permission: Permission, checked: boolean) => {
    form.permissions = checked
      ? [...form.permissions, permission]
      : form.permissions.filter((item) => item !== permission);
  };

  const onSubmit = async () => {
    isSubmitted = true;
    serverErrors = {};
    await (apiKey ? update(apiKey) : create());
  };

  const create = async () => {
    const dto = toApiKeyCreate(form);
    if (dto) {
      await executeMutation(createApiKeyMutation, [dto], { onSuccess: (created) => onClose(created), onError });
    }
  };

  const update = async (key: ApiKeyResponseDto) => {
    const dto = toApiKeyUpdate(key, form);
    if (dto && Object.keys(dto).length === 0) {
      onClose();
    } else if (dto) {
      await executeMutation(updateApiKeyMutation, [key.id, dto], { onSuccess: () => onClose(), onError });
    }
  };

  const onError = (error: Error) => (serverErrors = getFieldErrors(error));

  const handleDelete = async (key: ApiKeyResponseDto) => {
    await executeMutation(deleteApiKeyMutation, [key.id], {
      confirm: {
        title: 'Delete key',
        icon: mdiKeyRemove,
        prompt: `Automation using ${key.name} stops working immediately. This cannot be undone.`,
        confirmText: 'Delete',
      },
      onSuccess: () => onClose(),
    });
  };
</script>

<FormModal {...labels} {onClose} {onSubmit}>
  <Stack gap={4}>
    <FormField label="Name" required error={errors.name}>
      <Input bind:value={form.name} maxlength={SdkConstants.ApiKey.NameMaxLength} autocomplete="off" />
    </FormField>
    <fieldset class="flex flex-col gap-3">
      <legend class="mb-2 text-sm font-medium">
        Permissions <span aria-hidden="true" class="text-danger">*</span>
      </legend>
      {#each Constants.Permissions as { value, label, description } (value)}
        <div class="flex items-start gap-3">
          <Checkbox
            id="permission-{value}"
            aria-describedby="permission-{value}-description"
            class="mt-0.5"
            checked={form.permissions.includes(value)}
            onCheckedChange={(checked) => setPermission(value, checked)}
          />
          <div class="flex flex-col">
            <Label for="permission-{value}" {label} size="small" />
            <Text id="permission-{value}-description" color="muted" size="small">{description}</Text>
          </div>
        </div>
      {/each}
      {#if errors.permissions}
        <Text color="danger" size="small">{errors.permissions}</Text>
      {/if}
    </fieldset>
    {#if apiKey}
      <Button
        color="danger"
        variant="outline"
        shape="round"
        size="small"
        leadingIcon={mdiKeyRemove}
        class="self-start"
        onclick={() => void handleDelete(apiKey)}
      >
        Delete key
      </Button>
    {/if}
  </Stack>
</FormModal>
