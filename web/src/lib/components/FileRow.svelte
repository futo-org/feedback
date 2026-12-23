<script lang="ts">
  import { Constants } from '#lib/constants.js';
  import { FormatBytes, Icon, Text } from '@immich/ui';
  import { mdiAlertCircleOutline, mdiDownload, mdiFileDocumentOutline } from '@mdi/js';
  import type { Snippet } from 'svelte';

  type Props = {
    name: string;
    size: number;
    error?: string | null;
    errorId?: string;
    href?: string | null;
    trailing?: Snippet;
  };

  const { name, size, error = null, errorId, href = null, trailing }: Props = $props();

  const head = $derived(name.slice(0, -Constants.FileName.TailLength));
  const tail = $derived(name.slice(-Constants.FileName.TailLength));
</script>

<svelte:element
  this={href ? 'a' : 'div'}
  {href}
  download={href ? name : undefined}
  class={[
    'flex min-w-0 items-center gap-3 rounded-lg border px-3 py-2',
    error ? 'border-danger' : 'border-light-300',
    href && 'hover:bg-light-100',
  ]}
>
  <Icon
    icon={error ? mdiAlertCircleOutline : mdiFileDocumentOutline}
    class={error ? 'shrink-0 text-danger' : 'shrink-0 text-muted'}
    aria-hidden
  />
  <span class="flex min-w-0 flex-1 flex-col">
    <Text size="small" fontWeight="medium" class="flex min-w-0" title={name}>
      <span class="overflow-hidden text-ellipsis whitespace-pre">{head}</span>
      <span class="shrink-0 whitespace-pre">{tail}</span>
    </Text>
    <Text size="tiny" color={error ? 'danger' : 'muted'}>
      {#if error}<span id={errorId}>{error}</span>{:else}<FormatBytes bytes={size} />{/if}
    </Text>
  </span>
  {#if trailing}
    {@render trailing()}
  {:else if href}
    <Icon icon={mdiDownload} size="20" class="shrink-0 text-muted" aria-hidden />
  {/if}
</svelte:element>
