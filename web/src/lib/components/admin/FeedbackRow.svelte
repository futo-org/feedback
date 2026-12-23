<script lang="ts">
  import { toExcerpt } from '#lib/admin/excerpt.js';
  import type { FeedbackFilter } from '#lib/admin/filter.js';
  import { getKindName, getProjectName } from '#lib/admin/labels.js';
  import StatusBadge from '#lib/components/admin/StatusBadge.svelte';
  import ListRow from '#lib/components/ListRow.svelte';
  import { Constants } from '#lib/constants.js';
  import { formatRelativeTime } from '#lib/format.js';
  import type { FeedbackSummaryResponseDto, ProjectResponseDto } from '@futo-org/feedback-sdk';
  import { Icon, Text } from '@immich/ui';

  type Props = {
    feedback: FeedbackSummaryResponseDto;
    href: string;
    filter: FeedbackFilter;
    projects: ProjectResponseDto[];
    showProject: boolean;
  };

  const { feedback, href, filter, projects, showProject }: Props = $props();

  const category = $derived(Constants.CategoryLabels[feedback.category]);
  const { icon, color } = $derived(Constants.CategoryVisuals[feedback.category]);
</script>

<ListRow {href} title={feedback.title} description={toExcerpt(feedback.description)} isUnread={!feedback.isRead}>
  {#snippet leading()}
    <span
      class="flex size-10 items-center justify-center rounded-lg {Constants.BlockColorClasses[color]} {Constants
        .IconColorClasses[color]}"
    >
      <Icon {icon} size="24" aria-hidden />
    </span>
  {/snippet}
  {#snippet indicators()}
    {#if feedback.status !== filter.status || feedback.closeReason !== filter.closeReason}
      <StatusBadge {feedback} compact showStatus={feedback.status !== filter.status} />
    {/if}
    {#if showProject}
      <Text size="tiny" color="muted" class="truncate">{getProjectName(projects, feedback.project)}</Text>
    {/if}
    <Text size="tiny" color="muted" class="truncate">{category}</Text>
    {#if feedback.kind}
      <Text size="tiny" color="muted" class="truncate">
        {getKindName(projects, feedback.project, feedback.kind)}
      </Text>
    {/if}
  {/snippet}
  {#snippet time()}
    {formatRelativeTime(feedback.createdAt)}
  {/snippet}
</ListRow>
