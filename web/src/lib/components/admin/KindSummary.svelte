<script lang="ts">
  import DetailList from '#lib/components/DetailList.svelte';
  import { Constants } from '#lib/constants.js';
  import type { KindSummary } from '@futo-org/feedback-sdk';
  import {
    Heading,
    Icon,
    Stack,
    Table,
    TableBody,
    TableCell,
    TableHeader,
    TableHeading,
    TableRow,
    Text,
  } from '@immich/ui';
  import { mdiNotEqualVariant } from '@mdi/js';

  type Props = { name: string; summary: KindSummary };

  const { name, summary }: Props = $props();

  const { MissingValue } = Constants.Correction;
</script>

<Stack gap={4}>
  <Heading tag="h2" size="tiny">{name}</Heading>
  {#if summary.comparison.length > 0}
    <Table class="text-start" size="small" spacing="small" aria-label={name}>
      <TableHeader>
        <TableHeading class="text-start max-sm:sr-only">Field</TableHeading>
        <TableHeading class="text-start">Actual</TableHeading>
        <TableHeading class="text-start">Expected</TableHeading>
      </TableHeader>
      <TableBody>
        {#each summary.comparison as { label, actual, expected } (label)}
          {@const isDifferent = actual !== expected}
          <TableRow class="max-sm:flex-wrap" color={isDifferent ? 'warning' : undefined}>
            <TableCell class="px-4 max-sm:shrink-0 max-sm:basis-full max-sm:pb-0">
              <span class="flex items-center gap-1 max-sm:text-xs">
                {label}
                {#if isDifferent}<Icon icon={mdiNotEqualVariant} size="1rem" title="Different" />{/if}
              </span>
            </TableCell>
            <TableCell class="px-4 wrap-anywhere break-normal max-sm:w-1/2">{actual ?? MissingValue}</TableCell>
            <TableCell class="px-4 wrap-anywhere break-normal max-sm:w-1/2">
              <Text size="small" fontWeight={isDifferent ? 'bold' : undefined}>{expected ?? MissingValue}</Text>
            </TableCell>
          </TableRow>
        {/each}
      </TableBody>
    </Table>
  {/if}
  <DetailList rows={summary.rows} />
</Stack>
