<script lang="ts">
  import { Button, Text } from '@immich/ui';
  import { mdiChevronLeft, mdiChevronRight } from '@mdi/js';

  type Props = { page: number; previousHref: string | null; nextHref: string | null };

  const { page, previousHref, nextHref }: Props = $props();
</script>

{#if previousHref !== null || nextHref !== null}
  <nav aria-label="Pages" class="flex items-center justify-between gap-2">
    <Button
      size="small"
      shape="round"
      variant="ghost"
      color="secondary"
      leadingIcon={mdiChevronLeft}
      href={previousHref ?? undefined}
      disabled={previousHref === null}
    >
      Previous
    </Button>
    <Text size="small" color="muted">Page {page}</Text>
    <Button
      size="small"
      shape="round"
      variant="ghost"
      color="secondary"
      trailingIcon={mdiChevronRight}
      href={nextHref ?? undefined}
      disabled={nextHref === null}
    >
      Next
    </Button>
  </nav>
{/if}
