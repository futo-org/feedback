<script lang="ts">
  import { ActionButton, Heading, type ActionItem } from '@immich/ui';
  import type { Snippet } from 'svelte';

  type Props = { title: string; action?: ActionItem; children: Snippet };

  const { title, action, children }: Props = $props();

  const id = $props.id();
</script>

<section aria-labelledby={id} class="flex flex-col gap-4">
  <div class="flex min-h-10 items-center justify-between gap-2">
    <Heading {id} tag="h2" size="small">{title}</Heading>
    {#if action}
      <ActionButton {action} type="button" shape="round" />
    {/if}
  </div>
  {@render children()}
</section>
