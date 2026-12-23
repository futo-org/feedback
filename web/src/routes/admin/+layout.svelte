<script lang="ts">
  import UserMenu from '#lib/components/admin/UserMenu.svelte';
  import { shell } from '#lib/shell.svelte.js';
  import type { LayoutProps } from './$types.js';

  const { data, children }: LayoutProps = $props();

  $effect(() => {
    shell.userMenu = userMenu;

    return () => {
      shell.userMenu = undefined;
    };
  });

  const hidePage = () => {
    document.body.hidden = true;
  };

  const reloadRestoredPage = ({ persisted }: PageTransitionEvent) => {
    if (persisted) {
      location.reload();
    }
  };
</script>

<svelte:window onpagehide={hidePage} onpageshow={reloadRestoredPage} />

{#snippet userMenu()}
  <UserMenu user={data.user} />
{/snippet}

{@render children?.()}
