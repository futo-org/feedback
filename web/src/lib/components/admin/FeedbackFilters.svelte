<script lang="ts">
  import { getQueryError, withStatus, type FeedbackFilter } from '#lib/admin/filter.js';
  import FormField from '#lib/components/FormField.svelte';
  import { Constants } from '#lib/constants.js';
  import { fromOption, toOptions } from '#lib/options.js';
  import { FeedbackStatus } from '@futo-org/feedback-sdk';
  import { Input, Select } from '@immich/ui';
  import { mdiMagnify } from '@mdi/js';

  type Props = { value: FeedbackFilter; onChange: (value: FeedbackFilter) => void };

  const { value, onChange }: Props = $props();

  const { AnyOption } = Constants.Admin;

  const statusOptions = [
    ...toOptions(FeedbackStatus, Constants.StatusLabels),
    { value: AnyOption, label: 'Any status' },
  ];

  let query = $derived(value.query ?? '');
  let error = $state<string>();

  const applyQuery = (event: SubmitEvent) => {
    event.preventDefault();
    error = getQueryError(query);
    if (!error) {
      onChange({ ...value, query: query.trim() || null });
    }
  };

  const changeQuery = () => {
    error = undefined;
    if (query === '' && value.query !== null) {
      onChange({ ...value, query: null });
    }
  };
</script>

<div class="flex flex-wrap items-start gap-2">
  <Select
    class="sm:w-40"
    shape="round"
    placeholder="Status"
    options={statusOptions}
    value={value.status ?? AnyOption}
    onChange={(status) => onChange(withStatus(value, fromOption<FeedbackStatus>(status)))}
  />
  <form role="search" class="min-w-0 flex-1" onsubmit={applyQuery}>
    <FormField {error}>
      <Input
        type="search"
        bind:value={query}
        oninput={changeQuery}
        leadingIcon={mdiMagnify}
        placeholder="Search titles and descriptions"
        aria-label="Search"
        shape="round"
      />
    </FormField>
  </form>
</div>
