<script lang="ts">
  import { Button, Container, Heading, Stack, Text } from '@immich/ui';
  import { mdiLogin } from '@mdi/js';
  import type { PageProps } from './$types.js';

  const { data }: PageProps = $props();

  const failure = $derived(data.failure);
</script>

<svelte:head>
  <title>{failure.heading} - Feedback</title>
</svelte:head>

<Container center size="large" class="flex flex-col gap-4 p-4 sm:p-8">
  <Stack gap={2}>
    <Heading tag="h1" size="large">{failure.heading}</Heading>
    <Text>{failure.message}</Text>
  </Stack>
  <div class="flex">
    <Button href={failure.action.href} shape="round" leadingIcon={mdiLogin}>{failure.action.label}</Button>
  </div>
</Container>
