<script lang="ts">
  import { getFieldErrors, type FieldErrors } from '#lib/admin/errors.js';
  import FormField from '#lib/components/FormField.svelte';
  import { executeMutation } from '#lib/queries/client.js';
  import { createCommentMutation } from '#lib/queries/comment.query.js';
  import { Constants as SdkConstants } from '@futo-org/feedback-sdk';
  import { FormModal, Textarea } from '@immich/ui';
  import { mdiCommentPlusOutline } from '@mdi/js';

  type Props = { feedbackId: string; onClose: () => void };

  const { feedbackId, onClose }: Props = $props();

  let body = $state('');
  let errors = $state<FieldErrors>({});

  const onSubmit = async () => {
    await executeMutation(createCommentMutation, [feedbackId, { body }], {
      onSuccess: onClose,
      onError: (error) => (errors = getFieldErrors(error)),
    });
  };
</script>

<FormModal
  title="Add comment"
  icon={mdiCommentPlusOutline}
  submitText="Comment"
  disabled={body.trim() === ''}
  {onClose}
  {onSubmit}
>
  <FormField label="Comment" description="The person who sent the report never sees it" error={errors.body}>
    <Textarea bind:value={body} rows={6} maxlength={SdkConstants.Comment.BodyMaxLength} />
  </FormField>
</FormModal>
