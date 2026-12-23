<script lang="ts">
  import FeedbackDetail from '#lib/components/admin/FeedbackDetail.svelte';
  import type { PageProps } from './$types.js';

  const { data }: PageProps = $props();
</script>

{#key data.id}
  <FeedbackDetail id={data.id} listHref={data.listHref} />
{/key}
