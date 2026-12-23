<script lang="ts">
  import { toLinkParts } from '#lib/admin/link.js';
  import { Constants } from '#lib/constants.js';
  import { formatDateTime, formatRelativeTime } from '#lib/format.js';
  import { executeMutation } from '#lib/queries/client.js';
  import { deleteCommentMutation } from '#lib/queries/comment.query.js';
  import type { CommentResponseDto } from '@futo-org/feedback-sdk';
  import { Card, CardBody, Heading, Icon, IconButton, Link, Stack, Text } from '@immich/ui';
  import { mdiTrashCanOutline } from '@mdi/js';

  type Props = { feedbackId: string; comments: CommentResponseDto[] };

  const { feedbackId, comments }: Props = $props();

  const headingId = $props.id();

  const remove = ({ id, author }: CommentResponseDto) =>
    executeMutation(deleteCommentMutation, [feedbackId, id], {
      confirm: {
        title: 'Delete comment',
        icon: mdiTrashCanOutline,
        prompt: `This deletes the comment by ${author.name} for everyone. This cannot be undone.`,
        confirmText: 'Delete',
      },
    });
</script>

<Stack gap={2}>
  <Heading tag="h2" size="tiny" id={headingId}>Comments</Heading>
  <ul class="flex flex-col gap-2" aria-labelledby={headingId}>
    {#each comments as comment (comment.id)}
      <li>
        <Card color="secondary">
          <CardBody class="flex flex-col gap-1">
            <div class="flex min-w-0 items-center gap-2">
              <Icon
                icon={Constants.CommentAuthorIcons[comment.author.type]}
                title={Constants.CommentAuthorLabels[comment.author.type]}
                size="20"
                class="shrink-0 text-muted"
              />
              <Text size="small" fontWeight="medium" class="truncate" title={comment.author.name}>
                {comment.author.name}
              </Text>
              <Text size="tiny" color="muted" class="shrink-0">
                <time datetime={comment.createdAt} title={formatDateTime(comment.createdAt)}>
                  {formatRelativeTime(comment.createdAt)}
                </time>
              </Text>
              <IconButton
                class="ms-auto shrink-0"
                icon={mdiTrashCanOutline}
                aria-label={`Delete comment by ${comment.author.name}`}
                size="small"
                shape="round"
                variant="ghost"
                color="secondary"
                onclick={() => remove(comment)}
              />
            </div>
            <Text class="whitespace-pre-wrap wrap-break-word">
              {#each toLinkParts(comment.body) as part, index (index)}
                {#if part.href}
                  <Link href={part.href}>{part.text}</Link>
                {:else}
                  {part.text}
                {/if}
              {/each}
            </Text>
          </CardBody>
        </Card>
      </li>
    {/each}
  </ul>
</Stack>
