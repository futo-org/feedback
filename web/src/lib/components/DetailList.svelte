<script lang="ts">
  import { Link, Text } from '@immich/ui';

  export type DetailRow = { label: string; value: string | null; href?: string | null };

  type Props = { rows: DetailRow[] };

  const { rows }: Props = $props();
</script>

<dl class="grid grid-cols-[8rem_minmax(0,1fr)] gap-x-4 gap-y-2">
  {#each rows as { label, value, href } (label)}
    {#if value !== null}
      <dt><Text size="small" color="muted">{label}</Text></dt>
      <dd class="min-w-0">
        {#if href}
          <Link {href} class="text-sm break-all">{value}</Link>
        {:else}
          <Text size="small" class="wrap-break-word whitespace-pre-line">{value}</Text>
        {/if}
      </dd>
    {/if}
  {/each}
</dl>
