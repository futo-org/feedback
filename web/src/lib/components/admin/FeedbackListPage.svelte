<script lang="ts">
  import { goto } from '$app/navigation';
  import { toDeletePrompt } from '#lib/admin/delete-by-address.js';
  import {
    defaultFeedbackFilter,
    toFeedbackHref,
    toFeedbackSearch,
    toFeedbackSearchQuery,
    toPagerLinks,
    type FeedbackFilter,
    type FeedbackPage,
  } from '#lib/admin/filter.js';
  import { getProjectName } from '#lib/admin/labels.js';
  import BreadcrumbPage from '#lib/components/BreadcrumbPage.svelte';
  import FeedbackFilterButton from '#lib/components/admin/FeedbackFilterButton.svelte';
  import FeedbackFilters from '#lib/components/admin/FeedbackFilters.svelte';
  import FeedbackRow from '#lib/components/admin/FeedbackRow.svelte';
  import Pager from '#lib/components/Pager.svelte';
  import { Constants } from '#lib/constants.js';
  import { createPreloadedQuery, executeMutation, queryClient } from '#lib/queries/client.js';
  import { deleteFeedbackByAddressMutation, getConfigQuery, searchFeedbackQuery } from '#lib/queries/feedback.query.js';
  import { QueryKeys } from '#lib/queries/query-keys.js';
  import { ContextMenuButton, Link, Text, type ActionItem } from '@immich/ui';
  import { mdiTrashCanOutline } from '@mdi/js';
  import { useIsMutating } from '@tanstack/svelte-query';

  type Props = { page: FeedbackPage };

  const { page }: Props = $props();

  const config = createPreloadedQuery(getConfigQuery);
  const results = createPreloadedQuery(() => searchFeedbackQuery(toFeedbackSearchQuery(page)));
  const { projectId, filter, cursors } = $derived(page);
  const pager = $derived(toPagerLinks(page, results.data));
  const detailSearch = $derived(toFeedbackSearch(filter, { projectId, cursors }));
  const firstPageHref = $derived(toFeedbackHref(filter, { projectId }));
  const openHref = $derived(toFeedbackHref(defaultFeedbackFilter, { projectId }));
  const name = $derived(projectId === null ? 'All feedback' : getProjectName(config.data.projects, projectId));

  const breadcrumbs = $derived([
    { title: 'Projects', href: Constants.Admin.BasePath },
    ...(filter.clientIp === null
      ? [{ title: name }]
      : [
          { title: name, href: toFeedbackHref({ ...filter, clientIp: null }, { projectId }) },
          { title: filter.clientIp },
        ]),
  ]);
  const removalPrompt = $derived(
    filter.clientIp === null || projectId !== null
      ? null
      : toDeletePrompt(filter.clientIp, page, { count: results.data.items.length, hasMore: results.data.hasMore }),
  );

  const deleting = useIsMutating({ mutationKey: QueryKeys.feedbackDeleteByAddress() }, queryClient);

  const toDeleteAll = (clientIp: string, prompt: string): ActionItem => ({
    title: 'Delete all from this address',
    icon: mdiTrashCanOutline,
    color: 'danger',
    onAction: () =>
      executeMutation(deleteFeedbackByAddressMutation, [clientIp], {
        confirm: { title: 'Delete all from this address', icon: mdiTrashCanOutline, prompt, confirmText: 'Delete all' },
        onSuccess: () => goto(firstPageHref),
      }),
  });

  const navigate = (next: FeedbackFilter) => goto(toFeedbackHref(next, { projectId }), { reset: false });
</script>

<svelte:head>
  <title>{filter.clientIp ?? name} - Feedback</title>
</svelte:head>

{#snippet actions()}
  <FeedbackFilterButton
    projects={config.data.projects}
    value={filter}
    showProject={projectId === null}
    onChange={navigate}
  />
  {#if deleting.current > 0}
    <Text size="small" color="muted" role="status">Deleting…</Text>
  {:else if filter.clientIp !== null && removalPrompt !== null}
    <ContextMenuButton aria-label="More actions" items={[toDeleteAll(filter.clientIp, removalPrompt)]} />
  {/if}
{/snippet}

<BreadcrumbPage {breadcrumbs} {actions}>
  <FeedbackFilters value={filter} onChange={navigate} />

  {#if results.data.items.length === 0}
    {#if pager.page > 1}
      <Text>There are no more reports. <Link href={firstPageHref}>Back to the first page</Link></Text>
    {:else if firstPageHref !== openHref}
      <Text>
        No reports match these filters.
        <Link href={openHref}>Show open reports</Link>
      </Text>
    {:else}
      <Text>No open reports. New feedback shows up here.</Text>
    {/if}
  {:else}
    <ul class={Constants.Admin.ListClass} aria-label="Reports">
      {#each results.data.items as item (item.id)}
        <li>
          <FeedbackRow
            feedback={item}
            href="{Constants.Admin.FeedbackPath}/{item.id}{detailSearch}"
            {filter}
            projects={config.data.projects}
            showProject={projectId === null}
          />
        </li>
      {/each}
    </ul>
  {/if}

  <Pager {...pager} />
</BreadcrumbPage>
