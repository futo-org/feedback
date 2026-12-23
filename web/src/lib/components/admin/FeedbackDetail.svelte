<script lang="ts">
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import { toAddressFilter, toFeedbackHref } from '#lib/admin/filter.js';
  import { toGitHubIssueHref } from '#lib/admin/github-issue.js';
  import { getKindName, getProjectName } from '#lib/admin/labels.js';
  import FeedbackComments from '#lib/components/admin/FeedbackComments.svelte';
  import StatusBadge from '#lib/components/admin/StatusBadge.svelte';
  import KindSummary from '#lib/components/admin/KindSummary.svelte';
  import BreadcrumbPage from '#lib/components/BreadcrumbPage.svelte';
  import DataBlock from '#lib/components/DataBlock.svelte';
  import DetailList from '#lib/components/DetailList.svelte';
  import FileRow from '#lib/components/FileRow.svelte';
  import { Constants } from '#lib/constants.js';
  import { formatDateTime } from '#lib/format.js';
  import CommentModal from '#lib/modals/CommentModal.svelte';
  import FeedbackEditModal from '#lib/modals/FeedbackEditModal.svelte';
  import FeedbackResolveModal from '#lib/modals/FeedbackResolveModal.svelte';
  import { api } from '#lib/queries/api.js';
  import { createPreloadedQuery, executeMutation } from '#lib/queries/client.js';
  import {
    deleteFeedbackMutation,
    getConfigQuery,
    getFeedbackQuery,
    setFeedbackReadMutation,
  } from '#lib/queries/feedback.query.js';
  import { FeedbackStatus, findKind } from '@futo-org/feedback-sdk';
  import {
    ActionButton,
    Badge,
    Button,
    Card,
    CardBody,
    CardHeader,
    ContextMenuButton,
    Heading,
    modalManager,
    Stack,
    Text,
    type ActionItem,
  } from '@immich/ui';
  import { mdiCommentPlusOutline, mdiGithub, mdiPencilOutline, mdiTrashCanOutline } from '@mdi/js';
  import { onMount } from 'svelte';
  import { MediaQuery } from 'svelte/reactivity';

  type Props = { id: string; listHref: string };

  const { id, listHref }: Props = $props();

  const isWide = new MediaQuery(Constants.Admin.WideScreenQuery);
  const config = createPreloadedQuery(getConfigQuery);
  const feedback = createPreloadedQuery(() => getFeedbackQuery(id));
  const item = $derived(feedback.data);
  const projects = $derived(config.data.projects);

  const summary = $derived(item.kind ? (findKind(item.project, item.kind)?.summarize(item.data) ?? null) : null);

  const category = $derived(Constants.CategoryVisuals[item.category]);
  const projectName = $derived(getProjectName(projects, item.project));
  const kindName = $derived(item.kind && getKindName(projects, item.project, item.kind));

  const rows = $derived([
    { label: 'Platform', value: item.platform && Constants.PlatformLabels[item.platform] },
    { label: 'App version', value: item.appVersion },
    { label: 'Contact email', value: item.contactEmail, href: item.contactEmail && `mailto:${item.contactEmail}` },
    {
      label: 'IP address',
      value: item.clientIp,
      href: item.clientIp && toFeedbackHref(toAddressFilter(item.clientIp)),
    },
    { label: 'Created', value: formatDateTime(item.createdAt) },
    { label: 'Trace id', value: item.traceId },
  ]);

  const closedText = $derived(item.closedAt && `Closed ${formatDateTime(item.closedAt)}`);

  const edit: ActionItem = {
    title: 'Edit',
    icon: mdiPencilOutline,
    onAction: () => modalManager.show(FeedbackEditModal, { feedback: item }),
  };

  const comment: ActionItem = {
    title: 'Comment',
    icon: mdiCommentPlusOutline,
    onAction: () => modalManager.show(CommentModal, { feedbackId: id }),
  };

  const repository = $derived(projects.find((project) => project.id === item.project)?.repository);
  const reportHref = $derived(`${page.url.origin}${Constants.Admin.FeedbackPath}/${id}`);
  const frequentActions: ActionItem[] = $derived([
    comment,
    ...(repository
      ? [{ title: 'Create GitHub issue', icon: mdiGithub, href: toGitHubIssueHref(repository, item, reportHref) }]
      : []),
  ]);

  const remove: ActionItem = {
    title: 'Delete',
    icon: mdiTrashCanOutline,
    color: 'danger',
    onAction: () =>
      executeMutation(deleteFeedbackMutation, [id], {
        confirm: {
          title: 'Delete report',
          icon: mdiTrashCanOutline,
          prompt: `This deletes “${item.title}” for everyone. This cannot be undone.`,
          confirmText: 'Delete',
        },
        onSuccess: () => goto(listHref),
      }),
  };

  onMount(() => {
    if (!item.isRead) {
      void executeMutation(setFeedbackReadMutation, [id, true]);
    }
  });
</script>

<svelte:head>
  <title>{item.title} - Feedback</title>
</svelte:head>

<BreadcrumbPage
  breadcrumbs={[
    { title: 'Projects', href: Constants.Admin.BasePath },
    { title: projectName, href: listHref },
    { title: id.slice(-Constants.Admin.ShortIdLength) },
  ]}
>
  {#snippet actions()}
    {#if isWide.current}
      {#each frequentActions as action (action.title)}
        <ActionButton {action} type="button" shape="round" />
      {/each}
    {/if}
    <ContextMenuButton
      aria-label="More actions"
      items={isWide.current ? [edit, remove] : [...frequentActions, edit, remove]}
    />
  {/snippet}

  <Stack gap={2}>
    <Heading tag="h1" size="large" class="wrap-break-word">{item.title}</Heading>
    <Text color="muted">{projectName}</Text>
    <div class="flex flex-wrap items-center gap-2">
      <StatusBadge feedback={item} />
      <Badge color={category.color} leadingIcon={category.icon}>{Constants.CategoryLabels[item.category]}</Badge>
    </div>
    {#if closedText}
      <Text size="small" color="muted">{closedText}</Text>
    {/if}
  </Stack>

  <div class="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_20rem]">
    <div class="flex min-w-0 flex-col gap-6">
      <Card color="secondary">
        <CardBody>
          <Text class="whitespace-pre-wrap wrap-break-word">{item.description}</Text>
        </CardBody>
      </Card>

      {#if item.status === FeedbackStatus.Open}
        <Button
          class="max-sm:w-full sm:self-start"
          shape="round"
          onclick={() => modalManager.show(FeedbackResolveModal, { feedbackId: id })}
        >
          Resolve
        </Button>
      {/if}

      {#if kindName && summary}
        <KindSummary name={kindName} {summary} />
      {/if}

      {#if item.attachments.length > 0}
        <Stack gap={2}>
          <Heading tag="h2" size="tiny">{Constants.Attachments.Label}</Heading>
          <ul class="flex flex-col gap-2">
            {#each item.attachments as attachment (attachment.id)}
              <li>
                <FileRow
                  name={attachment.fileName}
                  size={attachment.size}
                  href={api.getAttachmentUrl(item.id, attachment.id)}
                />
              </li>
            {/each}
          </ul>
        </Stack>
      {/if}

      {#if kindName}
        <Card expandable expanded={false}>
          <CardHeader class="text-start">
            <Text fontWeight="medium">Attached data</Text>
            {#if !summary}
              <Text size="small" color="muted">{kindName}</Text>
            {/if}
          </CardHeader>
          <CardBody class="min-w-0">
            <DataBlock data={item.data} />
          </CardBody>
        </Card>
      {/if}

      {#if item.comments.length > 0}
        <FeedbackComments feedbackId={item.id} comments={item.comments} />
      {/if}
    </div>

    <DetailList {rows} />
  </div>
</BreadcrumbPage>
