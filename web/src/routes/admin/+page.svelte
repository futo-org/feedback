<script lang="ts">
  import { toOpenCountLabel } from '#lib/admin/labels.js';
  import BreadcrumbPage from '#lib/components/BreadcrumbPage.svelte';
  import { Constants } from '#lib/constants.js';
  import { createPreloadedQuery } from '#lib/queries/client.js';
  import { searchProjectsQuery } from '#lib/queries/project.query.js';
  import { ActionButton, Text, type ActionItem } from '@immich/ui';
  import { mdiFormatListBulleted } from '@mdi/js';

  const projects = createPreloadedQuery(searchProjectsQuery);

  const showAll: ActionItem = {
    title: 'All feedback',
    icon: mdiFormatListBulleted,
    href: Constants.Admin.FeedbackPath,
  };
</script>

<svelte:head>
  <title>Projects - Feedback</title>
</svelte:head>

<BreadcrumbPage breadcrumbs={[{ title: 'Projects' }]}>
  {#snippet actions()}
    <ActionButton action={showAll} type="button" shape="round" />
  {/snippet}

  <ul class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-label="Projects">
    {#each projects.data as project (project.id)}
      <li>
        <a
          href="{Constants.Admin.ProjectsPath}/{project.id}"
          class="flex h-full flex-col gap-1 rounded-2xl bg-light-100 p-6 outline-offset-2 hover:bg-light-200 focus-visible:outline-2 focus-visible:outline-primary"
        >
          <Text size="large" fontWeight="medium" class="wrap-break-word">{project.name}</Text>
          <Text color="muted">{toOpenCountLabel(project)}</Text>
        </a>
      </li>
    {/each}
  </ul>
</BreadcrumbPage>
