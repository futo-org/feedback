<script lang="ts">
  import { Constants } from '#lib/constants.js';
  import { TurnstileStatus } from '#lib/enums.js';
  import { loadTurnstile, type Turnstile } from '#lib/turnstile/turnstile.js';
  import { Button, LoadingSpinner, Text, themeManager, type Theme } from '@immich/ui';
  import type { Snippet } from 'svelte';

  type Props = { siteKey: string; token: string | null; children: Snippet };

  let { siteKey, token = $bindable(), children }: Props = $props();

  let container = $state<HTMLElement>();
  let statusElement = $state<HTMLElement>();
  let status = $state(TurnstileStatus.Loading);
  let attempt = $state(0);
  let widget: { turnstile: Turnstile; id: string } | undefined;
  let issued: string | null = null;

  const message = $derived(Constants.Turnstile.StatusMessages.get(status));

  const setToken = (value: string | null, next: TurnstileStatus) => {
    issued = value;
    token = value;
    status = next;
  };

  const retry = () => {
    attempt += 1;
    statusElement?.focus();
  };

  const mount = async (target: HTMLElement, theme: Theme, isCancelled: () => boolean) => {
    try {
      const turnstile = await loadTurnstile();
      if (isCancelled()) {
        return;
      }

      const id = turnstile.render(target, {
        sitekey: siteKey,
        theme,
        size: 'flexible',
        callback: (value) => setToken(value, TurnstileStatus.Verified),
        'expired-callback': () => setToken(null, TurnstileStatus.Expired),
        'timeout-callback': () => setToken(null, TurnstileStatus.TimedOut),
        'error-callback': () => {
          setToken(null, TurnstileStatus.Failed);
          return true;
        },
      });
      widget = id === undefined ? undefined : { turnstile, id };
    } catch {
      setToken(null, TurnstileStatus.Failed);
    }
  };

  $effect(() => {
    const target = container;
    const theme = themeManager.value;
    void attempt;
    if (!target) {
      return;
    }

    let isCancelled = false;
    void mount(target, theme, () => isCancelled);

    return () => {
      isCancelled = true;
      widget?.turnstile.remove(widget.id);
      widget = undefined;
      setToken(null, TurnstileStatus.Loading);
    };
  });

  $effect(() => {
    if (token !== null || issued === null || !widget) {
      return;
    }

    widget.turnstile.reset(widget.id);
    setToken(null, TurnstileStatus.Loading);
  });

  $effect(() => {
    if (status !== TurnstileStatus.Loading) {
      return;
    }

    const timeout = setTimeout(() => (status = TurnstileStatus.Waiting), Constants.Turnstile.NoticeDelayMs);

    return () => clearTimeout(timeout);
  });
</script>

<div class="flex flex-col gap-4">
  <div bind:this={container} class="min-h-[65px]"></div>
  <div class="flex flex-col gap-3 sm:flex-row sm:items-center">
    {@render children()}
    <div class="flex items-center gap-2">
      {#if status === TurnstileStatus.Waiting}
        <div aria-hidden="true"><LoadingSpinner size="small" /></div>
      {/if}
      <div bind:this={statusElement} role="status" tabindex="-1" class="outline-none">
        {#if message}
          <Text size="small" color={status === TurnstileStatus.Waiting ? 'muted' : 'danger'}>{message}</Text>
        {/if}
      </div>
      {#if status === TurnstileStatus.Failed}
        <Button size="small" shape="round" variant="outline" color="secondary" class="shrink-0" onclick={retry}>
          {Constants.Turnstile.Retry}
        </Button>
      {/if}
    </div>
  </div>
</div>
