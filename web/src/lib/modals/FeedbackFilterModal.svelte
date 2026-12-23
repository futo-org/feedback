<script lang="ts">
  import { hasReasonFilter, type FeedbackFilter } from '#lib/admin/filter.js';
  import { Constants } from '#lib/constants.js';
  import { fromOption, toNamedOptions, toOptions } from '#lib/options.js';
  import { Category, CloseReason, type ProjectResponseDto } from '@futo-org/feedback-sdk';
  import { Field, FormModal, Select, Stack } from '@immich/ui';
  import { mdiTune } from '@mdi/js';
  import { untrack } from 'svelte';

  type Props = {
    projects: ProjectResponseDto[];
    value: FeedbackFilter;
    showProject: boolean;
    onClose: (choice?: FeedbackFilter) => void;
  };

  const { projects, value, showProject, onClose }: Props = $props();

  const { AnyOption } = Constants.Admin;

  const projectOptions = $derived([{ value: AnyOption, label: 'All projects' }, ...toNamedOptions(projects)]);
  const categoryOptions = [
    { value: AnyOption, label: 'All categories' },
    ...toOptions(Category, Constants.CategoryLabels),
  ];
  const reasonOptions = [
    { value: AnyOption, label: 'Any reason' },
    ...toOptions(CloseReason, Constants.CloseReasonLabels),
  ];

  let choice = $state(untrack(() => ({ ...value })));
</script>

<FormModal title="Filters" icon={mdiTune} submitText="Apply" {onClose} onSubmit={() => onClose(choice)}>
  <Stack gap={3}>
    {#if showProject}
      <Field label="Project">
        <Select
          options={projectOptions}
          value={choice.project ?? AnyOption}
          onChange={(project) => (choice.project = fromOption(project))}
        />
      </Field>
    {/if}
    <Field label="Category">
      <Select
        options={categoryOptions}
        value={choice.category ?? AnyOption}
        onChange={(category) => (choice.category = fromOption<Category>(category))}
      />
    </Field>
    {#if hasReasonFilter(choice.status)}
      <Field label="Reason">
        <Select
          options={reasonOptions}
          value={choice.closeReason ?? AnyOption}
          onChange={(reason) => (choice.closeReason = fromOption<CloseReason>(reason))}
        />
      </Field>
    {/if}
  </Stack>
</FormModal>
