<script lang="ts">
  import { Constants } from '#lib/constants.js';
  import { logoutMutation } from '#lib/queries/auth.query.js';
  import { executeMutation } from '#lib/queries/client.js';
  import type { AuthUserResponseDto } from '@futo-org/feedback-sdk';
  import { Avatar, Button, Icon } from '@immich/ui';
  import { mdiCog, mdiLogout } from '@mdi/js';
  import { fade } from 'svelte/transition';

  type Props = { user: AuthUserResponseDto };

  const { user }: Props = $props();

  let isOpen = $state(false);
  let container = $state<HTMLElement>();

  const handleWindowClick = (event: MouseEvent) => {
    if (isOpen && !container?.contains(event.target as Node)) {
      isOpen = false;
    }
  };

  const handleKeydown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      isOpen = false;
    }
  };

  const handleSignOut = () => executeMutation(logoutMutation, [], { onSuccess: () => location.assign('/') });
</script>

<svelte:window onclick={handleWindowClick} onkeydown={handleKeydown} />

<div bind:this={container} class="relative flex">
  <button
    type="button"
    class="flex rounded-full outline-offset-2 focus-visible:outline-2 focus-visible:outline-primary"
    aria-label="Account"
    aria-haspopup="dialog"
    aria-expanded={isOpen}
    onclick={() => (isOpen = !isOpen)}
  >
    <Avatar name={user.name} size="medium" />
  </button>

  {#if isOpen}
    <div
      role="dialog"
      aria-label="Account"
      transition:fade={{ duration: Constants.Admin.MenuFadeMs }}
      class="fixed inset-e-4 top-19 z-50 flex w-[min(360px,100vw-2rem)] flex-col gap-1 rounded-3xl bg-gray-200 p-4 shadow-lg dark:bg-neutral-800"
    >
      <div class="flex flex-col items-center gap-4 rounded-t-3xl bg-white p-4 dark:bg-primary/10">
        <Avatar name={user.name} size="giant" />
        <div class="max-w-full min-w-0">
          <p class="truncate text-center text-lg font-medium text-primary">{user.name}</p>
          <p class="truncate text-center text-sm text-gray-500 dark:text-gray-200">{user.email}</p>
        </div>
        <Button
          size="small"
          color="secondary"
          variant="ghost"
          shape="round"
          class="border hover:bg-primary/10 dark:border-neutral-800 dark:bg-gray-500 dark:text-white dark:hover:bg-primary/50"
          href={Constants.Admin.SettingsPath}
          onclick={() => (isOpen = false)}
        >
          <div class="flex place-content-center place-items-center gap-2 px-2 text-center">
            <Icon icon={mdiCog} size="18" aria-hidden />
            Settings
          </div>
        </Button>
      </div>
      <Button
        class="rounded-none rounded-b-3xl bg-white p-3 dark:bg-primary/10"
        color="secondary"
        variant="ghost"
        leadingIcon={mdiLogout}
        onclick={handleSignOut}
      >
        Sign out
      </Button>
    </div>
  {/if}
</div>
