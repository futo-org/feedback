<script lang="ts">
  import { page } from '$app/state';
  import FeedbackFormView from '#lib/components/FeedbackFormView.svelte';
  import { readHandoff } from '#lib/feedback/handoff.js';
  import { createPreloadedQuery } from '#lib/queries/client.js';
  import { getConfigQuery } from '#lib/queries/feedback.query.js';

  const config = createPreloadedQuery(getConfigQuery);
  const handoff = readHandoff(page.url.hash, config.data.projects);
</script>

<svelte:head>
  <title>Send feedback - Feedback</title>
</svelte:head>

{#await handoff then read}
  <FeedbackFormView config={config.data} handoff={read} />
{/await}
