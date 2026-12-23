<script lang="ts">
  import { page } from '$app/state';
  import { Constants } from '#lib/constants.js';
  import { Button, Container, Heading, Stack, Text } from '@immich/ui';
  import { mdiMessageAlertOutline, mdiRefresh } from '@mdi/js';

  const isNotFound = $derived(page.status === Constants.Http.NotFound);
  const canRetry = $derived(page.status >= Constants.Http.InternalServerError);
  const heading = $derived(Constants.ErrorHeadings.get(page.status) ?? 'Something went wrong');
  const exit = $derived(
    page.url.pathname.startsWith(Constants.Admin.BasePath)
      ? { href: Constants.Admin.BasePath, label: 'Projects' }
      : { href: '/', label: 'Send feedback' },
  );
</script>

<svelte:head>
  <title>{heading} - Feedback</title>
</svelte:head>

<Container center size="large" class="flex flex-col gap-4 p-4 sm:p-8">
  <Stack gap={2}>
    <Text size="small" color="muted">Error {page.status}</Text>
    <Heading tag="h1" size="large">{heading}</Heading>
    <Text class="font-mono wrap-break-word">
      {isNotFound ? 'This page does not exist.' : (page.error?.message ?? 'Unknown error')}
    </Text>
  </Stack>
  <div class="flex gap-2">
    {#if canRetry}
      <Button shape="round" leadingIcon={mdiRefresh} onclick={() => location.reload()}>Reload</Button>
    {/if}
    <Button
      href={exit.href}
      shape="round"
      color={canRetry ? 'secondary' : 'primary'}
      leadingIcon={mdiMessageAlertOutline}
    >
      {exit.label}
    </Button>
  </div>
</Container>
