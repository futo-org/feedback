import { toExcerpt } from '#lib/admin/excerpt.js';
import { Constants } from '#lib/constants.js';
import { toDefaultTitle, type FeedbackResponseDto } from '@futo-org/feedback-sdk';

const { Host, NewIssue } = Constants.Admin.GitHub;

type IssueSource = Pick<
  FeedbackResponseDto,
  'title' | 'category' | 'project' | 'description' | 'appVersion' | 'platform'
>;

export const toGitHubIssueHref = (repository: string, source: IssueSource, reportHref: string) => {
  const isUntitled = source.title === toDefaultTitle(source);
  const feedback = isUntitled ? { ...source, title: toExcerpt(source.description) } : source;
  let characters = [...feedback.description];
  let href = toHref(repository, feedback, reportHref);
  while (href.length > NewIssue.MaxHrefLength) {
    characters = characters.slice(0, -NewIssue.CutLength);
    href = toHref(repository, { ...feedback, description: `${characters.join('')}…` }, reportHref);
  }

  return href;
};

const toHref = (repository: string, { title, ...rest }: IssueSource, reportHref: string) =>
  `https://${Host}/${repository}/issues/new?${new URLSearchParams({ title, body: toBody(rest, reportHref) })}`;

const toBody = ({ description, appVersion, platform }: Omit<IssueSource, 'title'>, reportHref: string) => {
  const quote = description.split(/\r?\n/).map((line) => `> ${line}`);
  const facts = [
    ['App version', appVersion],
    ['Platform', platform && Constants.PlatformLabels[platform]],
    ['Feedback report', reportHref],
  ].flatMap(([label, value]) => (value ? `- ${label}: ${value}` : []));

  return [...quote, '', ...facts].join('\n');
};
