<script lang="ts">
  import { getFieldErrors, type FieldErrors } from '#lib/admin/errors.js';
  import type { FeedbackResolveForm } from '#lib/admin/feedback-resolve.js';
  import FormField from '#lib/components/FormField.svelte';
  import { Constants } from '#lib/constants.js';
  import { toOptions } from '#lib/options.js';
  import { executeMutation } from '#lib/queries/client.js';
  import { resolveFeedbackMutation } from '#lib/queries/feedback.query.js';
  import { CloseReason, Constants as SdkConstants } from '@futo-org/feedback-sdk';
  import { FormModal, Select, Stack, Textarea } from '@immich/ui';

  type Props = { feedbackId: string; onClose: () => void };

  const { feedbackId, onClose }: Props = $props();

  const form = $state<FeedbackResolveForm>({ closeReason: CloseReason.Resolved, comment: '' });
  let errors = $state<FieldErrors>({});

  const reasonOptions = toOptions(CloseReason, Constants.CloseReasonLabels);

  const onSubmit = async () => {
    await executeMutation(resolveFeedbackMutation, [feedbackId, $state.snapshot(form)], {
      onSuccess: onClose,
      onError: (error) => (errors = getFieldErrors(error)),
    });
  };
</script>

<FormModal
  title="Resolve report"
  icon={Constants.CloseReasonVisuals[CloseReason.Resolved].icon}
  submitText="Resolve"
  {onClose}
  {onSubmit}
>
  <Stack gap={4}>
    <FormField label="Reason" error={errors.closeReason}>
      <Select options={reasonOptions} bind:value={form.closeReason} />
    </FormField>
    <FormField label={Constants.OptionalLabel('Comment')} error={errors.body}>
      <Textarea bind:value={form.comment} rows={4} maxlength={SdkConstants.Comment.BodyMaxLength} />
    </FormField>
  </Stack>
</FormModal>
