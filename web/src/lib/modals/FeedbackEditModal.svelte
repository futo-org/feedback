<script lang="ts">
  import { getFieldErrors, type FieldErrors } from '#lib/admin/errors.js';
  import { toFeedbackEditForm, toFeedbackUpdate } from '#lib/admin/feedback-edit.js';
  import FormField from '#lib/components/FormField.svelte';
  import { Constants } from '#lib/constants.js';
  import { toOptions } from '#lib/options.js';
  import { executeMutation } from '#lib/queries/client.js';
  import { updateFeedbackMutation } from '#lib/queries/feedback.query.js';
  import { CloseReason, FeedbackStatus, type FeedbackResponseDto } from '@futo-org/feedback-sdk';
  import { FormModal, Select, Stack } from '@immich/ui';
  import { mdiPencilOutline } from '@mdi/js';
  import { untrack } from 'svelte';

  type Props = { feedback: FeedbackResponseDto; onClose: () => void };

  const { feedback, onClose }: Props = $props();

  let form = $state(untrack(() => toFeedbackEditForm(feedback)));
  let errors = $state<FieldErrors>({});

  const statusOptions = toOptions(FeedbackStatus, Constants.StatusLabels);
  const reasonOptions = toOptions(CloseReason, Constants.CloseReasonLabels);

  const onSubmit = async () => {
    const update = toFeedbackUpdate(feedback, form);
    if (!update) {
      onClose();
      return;
    }

    await executeMutation(updateFeedbackMutation, [feedback.id, update], {
      onSuccess: onClose,
      onError: (error) => (errors = getFieldErrors(error)),
    });
  };
</script>

<FormModal title="Edit report" icon={mdiPencilOutline} submitText="Save" {onClose} {onSubmit}>
  <Stack gap={4}>
    <FormField label="Status" error={errors.status}>
      <Select options={statusOptions} bind:value={form.status} />
    </FormField>
    {#if form.status === FeedbackStatus.Closed}
      <FormField label="Reason" error={errors.closeReason}>
        <Select options={reasonOptions} bind:value={form.closeReason} />
      </FormField>
    {/if}
  </Stack>
</FormModal>
