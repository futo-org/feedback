<script lang="ts">
  import { toDataText } from '#lib/data-text.js';
  import { Card, CodeBlock } from '@immich/ui';

  type Props = { data: unknown };

  const { data }: Props = $props();

  const { text, isHighlighted } = $derived(toDataText(data));
</script>

<div class="[&_pre_code]:wrap-anywhere [&_pre_code]:whitespace-pre-wrap">
  {#if isHighlighted}
    <CodeBlock code={text} />
  {:else}
    <Card>
      <pre class="bg-white p-[1em] text-sm text-black dark:bg-[#1e1e1e] dark:text-[#dcdcdc]"><code>{text}</code></pre>
    </Card>
  {/if}
</div>
