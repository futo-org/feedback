<script lang="ts">
  import '#lib/app.css';
  import { Constants } from '#lib/constants.js';
  import { queryClient } from '#lib/queries/client.js';
  import { shell } from '#lib/shell.svelte.js';
  import { AppShell, AppShellHeader, FutoLogo, ThemeSwitcher, TooltipProvider } from '@immich/ui';
  import { QueryClientProvider } from '@tanstack/svelte-query';
  import type { Snippet } from 'svelte';

  type Props = {
    children?: Snippet;
  };

  let { children }: Props = $props();
</script>

<QueryClientProvider client={queryClient}>
  <TooltipProvider>
    <AppShell>
      <AppShellHeader class="justify-between px-4">
        <a href={shell.userMenu ? Constants.Admin.BasePath : '/'} class="flex items-center gap-2" aria-label="Feedback">
          <FutoLogo size="small" class="max-md:h-8" />
          <span class="text-xl font-semibold">Feedback</span>
        </a>
        {#if shell.userMenu}
          {@render shell.userMenu()}
        {:else}
          <ThemeSwitcher />
        {/if}
      </AppShellHeader>
      {@render children?.()}
    </AppShell>
  </TooltipProvider>
</QueryClientProvider>
