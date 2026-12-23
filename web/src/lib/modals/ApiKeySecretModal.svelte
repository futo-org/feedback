<script lang="ts">
  import { Button, Code, Modal, ModalBody, ModalFooter, Stack, Text } from '@immich/ui';
  import { mdiCheck, mdiContentCopy, mdiKeyVariant } from '@mdi/js';

  type Props = { name: string; secret: string; onClose: () => void };

  const { name, secret, onClose }: Props = $props();

  let isCopied = $state(false);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(secret);
    isCopied = true;
  };
</script>

<Modal title="Key created" icon={mdiKeyVariant} size="medium" {onClose}>
  <ModalBody>
    <Stack gap={4}>
      <Text>Copy the key for {name} now. It won't be shown again.</Text>
      <Code class="block rounded-lg bg-light-100 p-3 break-all">{secret}</Code>
      <Button class="self-start" shape="round" leadingIcon={isCopied ? mdiCheck : mdiContentCopy} onclick={handleCopy}>
        {isCopied ? 'Copied' : 'Copy'}
      </Button>
    </Stack>
  </ModalBody>
  <ModalFooter>
    <Button shape="round" color="secondary" fullWidth onclick={onClose}>Close</Button>
  </ModalFooter>
</Modal>
