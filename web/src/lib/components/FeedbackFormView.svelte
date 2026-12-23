<script lang="ts">
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import AttachmentField from '#lib/components/AttachmentField.svelte';
  import BreadcrumbPage from '#lib/components/BreadcrumbPage.svelte';
  import DataBlock from '#lib/components/DataBlock.svelte';
  import FormField from '#lib/components/FormField.svelte';
  import TurnstileWidget from '#lib/components/TurnstileWidget.svelte';
  import { Constants } from '#lib/constants.js';
  import { HandoffStatus } from '#lib/enums.js';
  import { FeedbackForm, toValuePath } from '#lib/feedback/feedback-form.svelte.js';
  import type { HandoffRead } from '#lib/feedback/handoff.js';
  import { findProjectId } from '#lib/feedback/project.js';
  import { toNamedOptions, toOptions } from '#lib/options.js';
  import { queryClient } from '#lib/queries/client.js';
  import { submitFeedbackMutation } from '#lib/queries/feedback.query.js';
  import {
    Category,
    CorrectionPart,
    FieldType,
    Platform,
    requiresDescription,
    type ConfigResponseDto,
    type SubmitRequestDto,
  } from '@futo-org/feedback-sdk';
  import {
    Alert,
    Button,
    Card,
    CardBody,
    CardDescription,
    CardHeader,
    CardTitle,
    Code,
    Field,
    Heading,
    HelperText,
    Input,
    Link,
    Select,
    Stack,
    Switch,
    Text,
    Textarea,
  } from '@immich/ui';
  import { mdiPlus, mdiSend } from '@mdi/js';
  import { createMutation } from '@tanstack/svelte-query';
  import { tick, untrack } from 'svelte';

  type Props = { config: ConfigResponseDto; handoff: HandoffRead };

  let { config, handoff }: Props = $props();

  const mutation = createMutation(submitFeedbackMutation, () => queryClient);

  const send = async (dto: SubmitRequestDto, attachments: File[]) => {
    const response = await mutation.mutateAsync([dto, { attachments }]);
    if (page.url.hash !== '') {
      void goto(`${page.url.pathname}${page.url.search}`, { state: page.state, shallow: true, replace: true });
    }

    return response;
  };

  const form = untrack(
    () =>
      new FeedbackForm({
        send,
        projects: config.projects,
        project: findProjectId(config.projects, page.url.searchParams),
        prefill: handoff.status === HandoffStatus.Valid ? handoff.prefill : null,
      }),
  );

  const isProjectLocked = $derived(handoff.status === HandoffStatus.Valid);
  const project = $derived(config.projects.find(({ id }) => id === form.project));
  const breadcrumbs = $derived([{ title: 'Send feedback' }, ...(project ? [{ title: project.name }] : [])]);

  const projectOptions = $derived(toNamedOptions(config.projects));
  const categoryOptions = $derived(
    toOptions(Category, Constants.CategoryLabels).filter(({ value }) => form.categories.includes(value)),
  );
  const kindOptions = $derived(toNamedOptions(form.kinds));
  const platformOptions: { value: Platform | typeof Constants.UnsetOption; label: string }[] = [
    { value: Constants.UnsetOption, label: 'Not specified' },
    ...toOptions(Platform, Constants.PlatformLabels),
  ];

  const isDescriptionRequired = $derived(requiresDescription(form.project, form.kind));
  const source = $derived(form.tool?.name ?? 'the app');
  const expectedError = $derived(form.errors[Constants.Correction.ExpectedPath]);
  const expectedErrorId = $props.id();

  let formElement = $state<HTMLFormElement>();

  const handleSubmit = async (event: SubmitEvent) => {
    event.preventDefault();
    await form.submit();
    await tick();
    showFirstError();
  };

  const showFirstError = () => {
    const field = formElement?.querySelector<HTMLElement>('[data-invalid]');
    if (!field) {
      return;
    }

    field.scrollIntoView({ block: 'center' });
    field.querySelector<HTMLElement>('input, textarea, button')?.focus({ preventScroll: true });
  };
</script>

<BreadcrumbPage {breadcrumbs}>
  {#if form.sentId}
    <Stack gap={4} class="max-w-2xl">
      <Heading tag="h1" size="small">Thanks for your feedback</Heading>
      <Text>Your report was sent. Mention this reference if you contact the team about it.</Text>
      <Code class="self-start break-all">{form.sentId}</Code>
      <Button class="self-start" shape="round" leadingIcon={mdiPlus} onclick={() => form.reset()}>
        Send more feedback
      </Button>
    </Stack>
  {:else}
    {#if handoff.status === HandoffStatus.Invalid}
      <Alert class="max-w-2xl" color="warning" shape="rectangle">{Constants.Handoff.Invalid}</Alert>
    {:else if handoff.status === HandoffStatus.Valid}
      <Alert class="max-w-2xl" color="info" shape="rectangle">
        {Constants.Handoff.FilledIn(source, form.correction !== null)}
        {#if form.hiddenValues.length > 0}
          <Text size="small" color="muted" class="wrap-anywhere">
            {Constants.Handoff.HiddenValues(form.hiddenValues)}
          </Text>
        {/if}
      </Alert>
    {/if}
    {#if form.failure}
      <Alert class="max-w-2xl" color="danger" shape="rectangle">{form.failure}</Alert>
    {/if}
    <form bind:this={formElement} class="flex max-w-2xl flex-col gap-4" novalidate onsubmit={handleSubmit}>
      <div class={['grid grid-cols-1 gap-4', !isProjectLocked && 'sm:grid-cols-2']}>
        {#if !isProjectLocked}
          <FormField label="Project" required error={form.errors.project}>
            <Select
              options={projectOptions}
              value={form.project ?? undefined}
              placeholder="Choose a project"
              onChange={(value) => (form.project = value)}
            />
          </FormField>
        {/if}
        <FormField label="Category" required error={form.errors.category}>
          <Select
            options={categoryOptions}
            value={form.category ?? undefined}
            placeholder="Choose a category"
            onChange={(value) => (form.category = value)}
          />
          {#if !isProjectLocked}
            <HelperText>{Constants.CategoryHint}</HelperText>
          {/if}
        </FormField>
      </div>
      {#if form.isKindShown}
        <FormField label="What to correct" required error={form.errors.kind}>
          <Select
            options={kindOptions}
            value={form.kind ?? undefined}
            placeholder="Choose a result"
            onChange={(value) => (form.kind = value)}
          />
        </FormField>
      {/if}
      {#if form.correction}
        <div class="grid grid-cols-1 gap-6 sm:grid-cols-2 sm:gap-4">
          {#each form.correction.form.groups as { part, label, fields } (part)}
            {@const description = Constants.Correction.GroupDescriptions[part]}
            {@const isInput = part === CorrectionPart.Input}
            {@const isExpected = part === CorrectionPart.Expected}
            {@const error = isExpected ? expectedError : undefined}
            <fieldset class={['min-w-0', isInput && 'sm:col-span-2']} data-invalid={error ? '' : undefined}>
              <legend class="mb-2 font-semibold">
                {label}
                {#if isExpected}<span aria-hidden="true" class="text-danger">*</span>{/if}
              </legend>
              {#if error}
                <Text size="small" color="danger" class="mb-3" id={expectedErrorId}>{error}</Text>
              {:else if description}
                <Text size="small" color="muted" class="mb-3">{description}</Text>
              {/if}
              <div class={['grid grid-cols-1 gap-4', isInput && 'sm:grid-cols-2']}>
                {#each fields as field, index (field.id)}
                  {@const path = toValuePath(part, field)}
                  <FormField label={field.label} required={field.isRequired} error={form.errors[path]}>
                    <Input
                      bind:value={form.values[path]}
                      inputmode={field.type === FieldType.Number ? 'decimal' : undefined}
                      aria-describedby={error && index === 0 ? expectedErrorId : undefined}
                    />
                  </FormField>
                {/each}
              </div>
            </fieldset>
          {/each}
        </div>
      {/if}
      <FormField label={Constants.OptionalLabel('Title')} error={form.errors.title}>
        <Input bind:value={form.title} placeholder="One-line summary" />
      </FormField>
      <FormField
        label={isDescriptionRequired ? 'Description' : Constants.OptionalLabel('Description')}
        required={isDescriptionRequired}
        error={form.errors.description}
      >
        <Textarea
          bind:value={form.description}
          rows={6}
          placeholder={isDescriptionRequired
            ? 'What happened, what you expected, and the steps that led to it'
            : 'Anything else that helps'}
        />
      </FormField>
      {#if form.attachment}
        <Card>
          <CardHeader>
            <CardTitle>Attached data</CardTitle>
            <CardDescription>Sent with your report.</CardDescription>
          </CardHeader>
          <CardBody>
            <Stack gap={4}>
              {#if form.hasLocation}
                <Field label="Remove location" description={Constants.Handoff.LocationNotice}>
                  <Switch bind:checked={form.withoutLocation} />
                </Field>
              {/if}
              <div class="max-h-80 overflow-y-auto">
                <DataBlock data={form.attachedData} />
              </div>
            </Stack>
          </CardBody>
        </Card>
      {/if}
      <AttachmentField
        attachments={form.attachments}
        error={form.errors.attachments}
        onAdd={(files) => void form.addFiles(files)}
        onRemove={(item) => form.removeFile(item)}
      />
      <FormField
        label={Constants.OptionalLabel('Contact email')}
        description="Only project staff can see it. Without it we cannot reply to you."
        error={form.errors.contactEmail}
      >
        <Input type="email" bind:value={form.contactEmail} />
      </FormField>
      <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {#if form.isAppVersionShown}
          <FormField label={Constants.OptionalLabel('App version')} error={form.errors.appVersion}>
            <Input bind:value={form.appVersion} placeholder="For example 2.4.0" />
          </FormField>
        {/if}
        <FormField label={Constants.OptionalLabel('Platform')} error={form.errors.platform}>
          <Select
            options={platformOptions}
            value={form.platform ?? Constants.UnsetOption}
            onChange={(value) => (form.platform = value === Constants.UnsetOption ? null : value)}
          />
        </FormField>
      </div>
      {#if project}
        <Text size="small"><Link href={project.policyUrl}>{project.name} privacy policy</Link></Text>
      {/if}
      <TurnstileWidget siteKey={config.turnstileSiteKey} bind:token={form.token}>
        <Button
          type="submit"
          shape="round"
          class="shrink-0"
          leadingIcon={mdiSend}
          disabled={!form.canSubmit}
          loading={form.sending}
        >
          Send feedback
        </Button>
      </TurnstileWidget>
    </form>
  {/if}
</BreadcrumbPage>
