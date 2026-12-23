<script lang="ts">
  import { countActiveFilters, type FeedbackFilter } from '#lib/admin/filter.js';
  import FeedbackFilterModal from '#lib/modals/FeedbackFilterModal.svelte';
  import type { ProjectResponseDto } from '@futo-org/feedback-sdk';
  import { IconButton, modalManager } from '@immich/ui';
  import { mdiTune } from '@mdi/js';

  type Props = {
    projects: ProjectResponseDto[];
    value: FeedbackFilter;
    onChange: (value: FeedbackFilter) => void;
    showProject: boolean;
  };

  const { projects, value, onChange, showProject }: Props = $props();

  const activeCount = $derived(countActiveFilters(value, { showProject }));

  const openModal = async () => {
    const choice = await modalManager.show(FeedbackFilterModal, { projects, value, showProject });
    if (choice) {
      onChange(choice);
    }
  };
</script>

<span class="relative shrink-0">
  <IconButton
    icon={mdiTune}
    aria-label={activeCount > 0 ? `Filters, ${activeCount} active` : 'Filters'}
    shape="round"
    variant="ghost"
    color="secondary"
    onclick={openModal}
  />
  {#if activeCount > 0}
    <span
      aria-hidden="true"
      class="pointer-events-none absolute -end-0.5 -top-0.5 flex size-4.5 items-center justify-center rounded-full bg-primary text-xs font-medium text-light"
    >
      {activeCount}
    </span>
  {/if}
</span>
