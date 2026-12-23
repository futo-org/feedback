<script lang="ts">
  import { Icon, Text, type FontWeight } from '@immich/ui';
  import { mdiChevronRight } from '@mdi/js';
  import type { Snippet } from 'svelte';

  type Props = {
    title: string;
    description?: string;
    href?: string;
    isUnread?: boolean;
    leading?: Snippet;
    indicators?: Snippet;
    time?: Snippet;
    trailing?: Snippet;
  };

  const { title, description, href, isUnread, leading, indicators, time, trailing }: Props = $props();

  const descriptionId = $props.id();

  const titleWeight = $derived.by((): FontWeight => {
    if (isUnread === undefined) {
      return 'medium';
    }

    return isUnread ? 'bold' : 'normal';
  });
</script>

<div
  class="relative flex items-center gap-3 bg-light-100 py-3 pe-3 sm:rounded-md {leading ? 'ps-19' : 'ps-4'} {href
    ? 'hover:bg-light-200'
    : ''}"
>
  <span class="flex min-w-0 flex-1 flex-col gap-1">
    <svelte:element
      this={href ? 'a' : 'span'}
      {href}
      aria-describedby={description ? descriptionId : undefined}
      class="flex min-w-0 items-start {href ? 'after:absolute after:inset-0' : ''}"
    >
      {#if leading}
        <span class="absolute inset-y-0 start-4 z-1 flex items-center">{@render leading()}</span>
      {/if}
      {#if isUnread}
        <span
          role="img"
          aria-label="Unread"
          title="Unread"
          class="absolute inset-y-0 start-0 z-1 w-1 bg-primary sm:rounded-s-md"
        ></span>
      {/if}
      <Text fontWeight={titleWeight} class="line-clamp-2 wrap-break-word sm:line-clamp-1">{title}</Text>
    </svelte:element>
    {#if description}
      <Text size="small" color="muted" class="truncate" id={descriptionId}>{description}</Text>
    {/if}
    <span class="flex h-6 min-w-0 items-center gap-2 overflow-hidden">
      <span
        class="flex h-6 min-w-0 flex-1 flex-wrap content-start items-center gap-x-2 overflow-hidden before:-me-2 before:h-6 before:content-['']"
      >
        {@render indicators?.()}
      </span>
      {#if time}
        <Text size="tiny" color="muted" class="shrink-0">{@render time()}</Text>
      {/if}
    </span>
  </span>
  {#if trailing}
    <span class="relative shrink-0">{@render trailing()}</span>
  {:else if href}
    <Icon icon={mdiChevronRight} size="20" class="shrink-0 text-muted" aria-hidden />
  {/if}
</div>
