<script lang="ts">
  import FileRow from '#lib/components/FileRow.svelte';
  import { Constants } from '#lib/constants.js';
  import type { AttachmentItem } from '#lib/feedback/feedback-form.svelte.js';
  import { AttachmentType } from '@futo-org/feedback-sdk';
  import { Button, IconButton, Label, Text } from '@immich/ui';
  import { mdiClose, mdiPaperclip } from '@mdi/js';

  type Props = {
    attachments: AttachmentItem[];
    error?: string;
    onAdd: (files: File[]) => void;
    onRemove: (item: AttachmentItem) => void;
  };

  const { attachments, error, onAdd, onRemove }: Props = $props();
  const id = $props.id();

  const accept = [...Object.values(AttachmentType), ...Constants.Attachments.TextExtensions].join(',');

  let input = $state<HTMLInputElement>();
  let dragging = $state(false);

  const hasFiles = (event: DragEvent) => event.dataTransfer?.types.includes('Files') ?? false;

  const handleDragOver = (event: DragEvent) => {
    if (!hasFiles(event)) {
      return;
    }

    event.preventDefault();
    dragging = true;
  };

  const handleDrop = (event: DragEvent) => {
    dragging = false;
    if (!hasFiles(event)) {
      return;
    }

    event.preventDefault();
    onAdd([...(event.dataTransfer?.files ?? [])]);
  };

  const handleChange = () => {
    onAdd([...(input?.files ?? [])]);
    if (input) {
      input.value = '';
    }
  };
</script>

<div class="flex w-full flex-col gap-2">
  <div class="flex flex-col gap-1">
    <Label
      id={`label-${id}`}
      for={`input-${id}`}
      label={Constants.OptionalLabel(Constants.Attachments.Label)}
      size="small"
    />
    <Text color="muted" size="small" class="text-pretty" id={`description-${id}`}>
      {Constants.Attachments.Description}
    </Text>
  </div>
  <input
    bind:this={input}
    id={`input-${id}`}
    type="file"
    multiple
    {accept}
    class="hidden"
    aria-hidden="true"
    tabindex="-1"
    onchange={handleChange}
  />
  <div
    role="group"
    data-invalid={error ? '' : undefined}
    aria-labelledby={`label-${id}`}
    aria-describedby={`description-${id}`}
    class={[
      'flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border-2 border-dashed px-4 py-3',
      dragging ? 'border-primary bg-primary/10' : 'border-light-300',
    ]}
    ondragover={handleDragOver}
    ondragleave={() => (dragging = false)}
    ondrop={handleDrop}
  >
    <Button
      size="small"
      shape="round"
      variant="outline"
      color="secondary"
      leadingIcon={mdiPaperclip}
      aria-describedby={error ? `error-${id}` : undefined}
      onclick={() => input?.click()}
    >
      {Constants.Attachments.Choose}
    </Button>
    <Text size="small" color="muted" class="max-sm:hidden">{Constants.Attachments.Drop}</Text>
  </div>
  {#if attachments.length > 0}
    <ul class="flex flex-col gap-2">
      {#each attachments as item, index (item.file)}
        {@const errorId = `error-${id}-${index}`}
        <li data-invalid={item.error ? '' : undefined}>
          <FileRow name={item.file.name} size={item.file.size} error={item.error} {errorId}>
            {#snippet trailing()}
              <IconButton
                icon={mdiClose}
                size="small"
                shape="round"
                variant="ghost"
                color="secondary"
                aria-label={`${Constants.Attachments.Remove} ${item.file.name}`}
                aria-describedby={item.error ? errorId : undefined}
                onclick={() => onRemove(item)}
              />
            {/snippet}
          </FileRow>
        </li>
      {/each}
    </ul>
  {/if}
  {#if error}<Text color="danger" size="small" id={`error-${id}`}>{error}</Text>{/if}
</div>
