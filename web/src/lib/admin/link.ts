import { Constants } from '#lib/constants.js';

const { GitHub, LinkPattern, LinkEnding } = Constants.Admin;

export type LinkPart = { text: string; href?: string };

export const toLinkParts = (text: string) => {
  const parts: LinkPart[] = [];
  let end = 0;
  for (const { 0: match, index } of text.matchAll(LinkPattern)) {
    const link = match.replace(LinkEnding, '');
    const url = URL.parse(link);
    if (!url) {
      continue;
    }

    parts.push({ text: text.slice(end, index) }, { text: toLinkLabel(url), href: url.href });
    end = index + link.length;
  }

  parts.push({ text: text.slice(end) });

  return parts.filter((part) => part.text !== '');
};

const toLinkLabel = (url: URL) => toGitHubLabel(url) ?? `${url.host}${url.pathname}`;

const toGitHubLabel = ({ host, pathname }: URL) => {
  if (host !== GitHub.Host) {
    return;
  }

  const issue = GitHub.IssuePath.exec(pathname)?.groups;
  if (issue) {
    return `${issue.repository}#${issue.number}`;
  }

  const commit = GitHub.CommitPath.exec(pathname)?.groups;
  return commit && `${commit.repository}@${commit.hash}`;
};
