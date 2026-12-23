<script lang="ts">
  import { Breadcrumbs, Container, type BreadcrumbItem } from '@immich/ui';
  import type { Snippet } from 'svelte';

  type Props = { breadcrumbs: BreadcrumbItem[]; actions?: Snippet; children: Snippet };

  const { breadcrumbs, actions, children }: Props = $props();
</script>

<div class="flex h-14 w-full items-center justify-between gap-2 border-b px-4 py-2 sm:px-8">
  <Breadcrumbs
    aria-label="Breadcrumbs"
    items={breadcrumbs}
    class="min-w-0 flex-nowrap *:shrink-0 max-sm:[&>*:nth-last-child(n+4)]:hidden [&_span]:truncate [&>:is(a,span)]:min-w-0 [&>:is(a,span)]:shrink-100 [&>:is(a,span):last-child]:shrink"
  />
  {#if actions}
    <div data-page-actions class="flex shrink-0 items-center gap-2">
      {@render actions()}
    </div>
  {/if}
</div>
<Container center size="large" class="flex flex-col gap-6 p-4 pb-40 sm:p-8 sm:pb-40">
  {@render children()}
</Container>
