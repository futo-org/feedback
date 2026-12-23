import { Category, Platform } from '@futo-org/feedback-sdk';
import { describe, expect, it } from 'vitest';
import { toGitHubIssueHref } from './github-issue.js';

const replacementCharacter = '\u{FFFD}';
const reportHref = 'https://feedback.futo.tech/admin/feedback/report-1';

const newFeedback = (overrides: Partial<Parameters<typeof toGitHubIssueHref>[1]> = {}) => ({
  title: 'Upload stalls',
  category: Category.Bug,
  project: 'immich',
  description: 'It stops at 99%',
  appVersion: null,
  platform: null,
  ...overrides,
});

const open = (overrides?: Parameters<typeof newFeedback>[0]) => {
  const { href, origin, pathname, searchParams } = new URL(
    toGitHubIssueHref('immich-app/immich', newFeedback(overrides), reportHref),
  );
  return { href, address: `${origin}${pathname}`, title: searchParams.get('title'), body: searchParams.get('body') };
};

describe(toGitHubIssueHref.name, () => {
  it('opens a new issue in the repository with the title of the report', () => {
    expect(open()).toMatchObject({
      address: 'https://github.com/immich-app/immich/issues/new',
      title: 'Upload stalls',
    });
  });

  it('takes the first line of the description when the report has no title of its own', () => {
    const report = { title: 'Bug from immich-web', platform: Platform.Web, description: 'It stops at 99%\nEvery time' };

    expect(open(report).title).toBe('It stops at 99%');
  });

  it('quotes the description above the facts and the link to the report', () => {
    const { body } = open({ description: 'Stops & waits\r\n\n#1 fails', appVersion: '2.4.0', platform: Platform.Ios });

    expect(body).toBe(
      [
        '> Stops & waits',
        '> ',
        '> #1 fails',
        '',
        '- App version: 2.4.0',
        '- Platform: iOS',
        '- Feedback report: https://feedback.futo.tech/admin/feedback/report-1',
      ].join('\n'),
    );
  });

  it('leaves out what the report does not have', () => {
    expect(open().body).toBe(
      '> It stops at 99%\n\n- Feedback report: https://feedback.futo.tech/admin/feedback/report-1',
    );
  });

  it('never carries the contact, the address or the attached data', () => {
    const report = { contactEmail: 'ann@example.com', clientIp: '192.0.2.7', data: { latitude: 40.7033 } };

    const { href } = open(report as Partial<ReturnType<typeof newFeedback>>);

    expect(decodeURIComponent(href)).not.toMatch(/ann@example\.com|192\.0\.2\.7|40\.7033/);
  });

  it.each([
    ['letters', 'a'],
    ['line breaks', 'a\n'],
    ['emoji', '😀'],
  ])('cuts a long description of %s to an address GitHub takes', (_, text) => {
    const { href, body } = open({ title: '語'.repeat(200), description: text.repeat(10_000 / text.length) });

    expect(href.length).toBeLessThanOrEqual(6000);
    expect(href.length).toBeGreaterThan(4000);
    expect(body).toMatch(/…\n\n- Feedback report: https:\/\/feedback\.futo\.tech\/admin\/feedback\/report-1$/);
    expect(body).not.toContain(replacementCharacter);
  });
});
