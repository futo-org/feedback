<script lang="ts">
  import FeedbackListPage from '#lib/components/admin/FeedbackListPage.svelte';
  import type { PageProps } from './$types.js';

  const { data }: PageProps = $props();
</script>

<FeedbackListPage page={data.page} />
