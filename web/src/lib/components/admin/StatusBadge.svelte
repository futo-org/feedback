<script lang="ts">
  import { getStatusLabel, getStatusVisual, type StatusFields } from '#lib/admin/labels.js';
  import { Constants } from '#lib/constants.js';
  import { Badge, Icon, Text } from '@immich/ui';

  type Props = { feedback: StatusFields; compact?: boolean; showStatus?: boolean };

  const { feedback, compact = false, showStatus = true }: Props = $props();

  const { icon, color } = $derived(getStatusVisual(feedback));
  const label = $derived(getStatusLabel(feedback, { showStatus }));
</script>

{#if compact}
  <Text size="tiny" color="muted" class="flex shrink-0 items-center gap-1">
    <Icon {icon} size="16" class="shrink-0 {Constants.IconColorClasses[color]}" aria-hidden />
    {label}
  </Text>
{:else}
  <Badge {color} leadingIcon={icon}>{label}</Badge>
{/if}
