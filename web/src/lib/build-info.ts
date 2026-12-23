import type { DetailRow } from '#lib/components/DetailList.svelte';
import { Constants } from '#lib/constants.js';
import { formatDateTime } from '#lib/format.js';

export type BuildInfo = { version: string; commit: string | null; builtAt: string };

export const buildInfo: BuildInfo = __BUILD_INFO__;

export const toBuildRows = ({ version, commit, builtAt }: BuildInfo): DetailRow[] => [
  { label: 'Version', value: version },
  {
    label: 'Commit',
    value: commit && commit.slice(0, Constants.Build.ShortCommitLength),
    href: commit && `${Constants.Build.CommitUrl}/${commit}`,
  },
  { label: 'Built', value: formatDateTime(builtAt) },
];
