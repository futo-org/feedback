import { Constants as Sdk, type SignInFailure } from '@futo-org/feedback-sdk';
import { expect, type Locator, type Page } from '@playwright/test';
import { Constants } from './constants.js';

const StatusParams = { Open: null, Closed: 'closed', 'Any status': 'any' };

type ListFilter = { status?: keyof typeof StatusParams; reason?: string; project?: string; category?: string };

export class App {
  readonly form: FeedbackFormPage;
  readonly signIn: SignInPage;
  readonly signInFailed: SignInFailedPage;
  readonly list: FeedbackListPage;
  readonly detail: FeedbackDetailPage;
  readonly apiKeys: ApiKeysPage;
  readonly projects: ProjectsPage;
  readonly settings: SettingsPage;

  constructor(readonly page: Page) {
    this.form = new FeedbackFormPage(page);
    this.signIn = new SignInPage(page);
    this.signInFailed = new SignInFailedPage(page);
    this.list = new FeedbackListPage(page);
    this.detail = new FeedbackDetailPage(page);
    this.apiKeys = new ApiKeysPage(page);
    this.projects = new ProjectsPage(page);
    this.settings = new SettingsPage(page);
  }

  getContentWidth() {
    return this.page.evaluate(() => document.documentElement.scrollWidth);
  }
}

class FeedbackFormPage {
  readonly project: Locator;
  readonly category: Locator;
  readonly kind: Locator;
  readonly title: Locator;
  readonly description: Locator;
  readonly contactEmail: Locator;
  readonly appVersion: Locator;
  readonly platform: Locator;
  readonly alsoSent: Locator;
  readonly attachmentGroup: Locator;
  readonly attachments: Locator;
  readonly chooseFiles: Locator;
  readonly send: Locator;
  readonly spamCheck: Locator;
  readonly retry: Locator;
  readonly thanks: Locator;

  constructor(private page: Page) {
    this.project = page.getByLabel('Project');
    this.category = page.getByLabel('Category');
    this.kind = page.getByLabel('What to correct');
    this.title = page.getByLabel('Title');
    this.description = page.getByLabel('Description');
    this.contactEmail = page.getByLabel('Contact email');
    this.appVersion = page.getByLabel('App version');
    this.platform = page.getByLabel('Platform');
    this.alsoSent = page.getByText('Also sent:');
    this.attachmentGroup = page.getByRole('group', { name: 'Attachments' });
    this.attachments = this.attachmentGroup.locator('..').getByRole('listitem');
    this.chooseFiles = this.attachmentGroup.getByRole('button');
    this.send = page.getByRole('button', { name: 'Send feedback' });
    this.spamCheck = page.getByRole('status').filter({ hasText: 'spam check' });
    this.retry = page.getByRole('button', { name: 'Try again' });
    this.thanks = page.getByRole('heading', { name: 'Thanks for your feedback' });
  }

  async visit(path = '/') {
    await this.page.goto(path);
    await expect(this.send).toBeVisible();
  }

  async open(path = '/') {
    await this.visit(path);
    await expect(() => this.#waitForTurnstile()).toPass({ timeout: Constants.Timeout.Turnstile });
    await expect(this.send).toBeVisible();
  }

  async #waitForTurnstile() {
    try {
      await this.page.waitForFunction(() => 'turnstile' in globalThis, undefined, {
        timeout: Constants.Timeout.TurnstileScript,
      });
    } catch (error) {
      await this.page.reload();
      throw error;
    }
  }

  async fill({ title, description }: { title: string; description: string }) {
    await choose(this.page, this.project, 'Immich');
    await choose(this.page, this.category, 'Bug');
    await this.title.fill(title);
    await this.description.fill(description);
  }

  chooseProject(name: string) {
    return choose(this.page, this.project, name);
  }

  policy(project: string) {
    return this.page.getByRole('link', { name: `${project} privacy policy`, exact: true });
  }

  value(group: string, label: string) {
    return this.page.getByRole('group', { name: group, exact: true }).getByLabel(label);
  }

  async startCorrection() {
    await choose(this.page, this.project, 'Immich');
    await choose(this.page, this.category, 'Correction');
  }

  async attach(files: AttachedFile[]) {
    const chooser = this.page.waitForEvent('filechooser');
    await this.chooseFiles.click();
    const fileChooser = await chooser;
    await fileChooser.setFiles(files);
  }

  attachment(name: string) {
    return this.attachments.filter({ has: this.page.getByTitle(name, { exact: true }) });
  }

  removeButton(name: string) {
    return this.page.getByRole('button', { name: `Remove ${name}` });
  }

  removeAttachment(name: string) {
    return this.removeButton(name).click();
  }

  error(field: Locator, message: string) {
    return this.page.locator('[data-invalid]').filter({ has: field }).getByText(message, { exact: true });
  }
}

type AttachedFile = { name: string; mimeType: string; buffer: Buffer };

class SignInPage {
  readonly heading: Locator;

  constructor(private page: Page) {
    this.heading = page.getByRole('heading', { name: 'Feedback local sign in' });
  }

  asAdmin() {
    return this.page.getByRole('button', { name: 'Admin', exact: true }).click();
  }

  asStaffWithoutRole() {
    return this.page.getByRole('button', { name: 'Staff without a feedback role (refused)' }).click();
  }

  async signOut() {
    await this.page.getByRole('button', { name: 'Account' }).click();
    await this.page.getByRole('button', { name: 'Sign out' }).click();
  }
}

class SignInFailedPage {
  readonly noAccess: Locator;
  readonly expired: Locator;
  readonly anotherAccount: Locator;
  readonly tryAgain: Locator;

  constructor(private page: Page) {
    this.noAccess = page.getByRole('heading', { name: 'No access' });
    this.expired = page.getByRole('heading', { name: 'Sign-in expired' });
    this.anotherAccount = page.getByRole('link', { name: 'Sign in with another account' });
    this.tryAgain = page.getByRole('link', { name: 'Try again' });
  }

  async open(reason: SignInFailure) {
    await this.page.goto(`${Sdk.SignInFailure.Path}?${Sdk.SignInFailure.ReasonParam}=${reason}`);
    await expect(this.page.getByRole('heading', { level: 1 })).toBeVisible();
  }
}

class ProjectsPage {
  readonly cards: Locator;
  readonly allFeedback: Locator;

  constructor(private page: Page) {
    this.cards = page.getByRole('list', { name: 'Projects' }).getByRole('link');
    this.allFeedback = page.getByRole('link', { name: 'All feedback' });
  }

  async open() {
    await this.page.goto('/admin');
    await expect(this.cards.first()).toBeVisible();
  }

  card(name: string) {
    return this.cards.filter({ hasText: name });
  }
}

class SettingsPage {
  readonly theme: Locator;
  readonly themeSwitch: Locator;

  constructor(private page: Page) {
    this.theme = page.getByRole('combobox', { name: 'Color scheme' });
    this.themeSwitch = page.getByRole('switch');
  }

  async open() {
    await this.page.goto('/admin/settings');
    await expect(this.theme).toBeVisible();
  }

  async openFromMenu() {
    await this.page.getByRole('button', { name: 'Account' }).click();
    await this.page.getByRole('link', { name: 'Settings' }).click();
    await expect(this.theme).toBeVisible();
  }

  value(section: string, label: string) {
    return this.page
      .getByRole('region', { name: section })
      .getByRole('term')
      .filter({ hasText: label })
      .locator('+ dd');
  }

  chooseTheme(name: string) {
    return choose(this.page, this.theme, name);
  }
}

class FeedbackListPage {
  readonly dialog: Locator;
  readonly breadcrumbs: Locator;
  readonly search: Locator;
  readonly filters: Locator;
  readonly inlineFilters: Locator;
  readonly reports: Locator;
  readonly next: Locator;
  readonly previous: Locator;

  constructor(private page: Page) {
    this.dialog = page.getByRole('dialog');
    this.breadcrumbs = page.getByRole('navigation', { name: 'Breadcrumbs' });
    this.search = page.getByRole('searchbox', { name: 'Search' });
    this.filters = page.getByRole('button', { name: /^Filters/ });
    this.inlineFilters = page.getByRole('combobox');
    this.reports = page.getByRole('list', { name: 'Reports' }).getByRole('link');
    this.next = page.getByRole('link', { name: 'Next' });
    this.previous = page.getByRole('link', { name: 'Previous' });
  }

  async open() {
    await this.page.goto('/admin/feedback');
    await expect(this.search).toBeVisible();
  }

  report(text: string) {
    return this.row(text).getByRole('link');
  }

  row(text: string) {
    return this.page.getByRole('list', { name: 'Reports' }).getByRole('listitem').filter({ hasText: text });
  }

  unread(title: string) {
    return this.row(title).getByRole('img', { name: 'Unread' });
  }

  category(title: string, name: string) {
    return this.row(title).getByText(name, { exact: true });
  }

  async searchFor(words: string) {
    await this.search.fill(words);
    await this.search.press('Enter');
    await expect(this.page).toHaveURL(({ searchParams }) => searchParams.get('query') === words);
  }

  async openProject(id: string, search = '') {
    await this.page.goto(`/admin/projects/${id}${search}`);
    await expect(this.search).toBeVisible();
  }

  crumb(name: string) {
    return this.breadcrumbs.getByRole('link', { name, exact: true });
  }

  address(clientIp: string) {
    return this.breadcrumbs.getByText(clientIp, { exact: true });
  }

  async startDeleteAll() {
    await chooseAction(this.page, 'Delete all from this address');
    await expect(this.dialog).toContainText('Several people can share one address');
  }

  async waitForReport(title: string) {
    await expect(async () => {
      await this.open();
      await this.searchFor(title);
      await expect(this.report(title)).toBeVisible({ timeout: Constants.Timeout.Attempt });
    }).toPass({ timeout: Constants.Timeout.Intake });
  }

  async filter({ status, ...filter }: ListFilter) {
    if (status) {
      await choose(this.page, this.page.getByRole('combobox', { name: 'Status' }), status);
      await expect(this.page).toHaveURL(({ searchParams }) => searchParams.get('status') === StatusParams[status]);
    }

    const choices = Object.entries(filter);
    if (choices.length === 0) {
      return;
    }

    const before = this.page.url();
    await this.filters.click();
    for (const [label, option] of choices) {
      await choose(this.page, this.dialog.getByRole('combobox', { name: label }), option);
    }

    await this.dialog.getByRole('button', { name: 'Apply' }).click();
    await expect(this.dialog).toBeHidden();
    await expect(this.page).not.toHaveURL(before);
  }
}

class FeedbackDetailPage {
  readonly dialog: Locator;
  readonly comments: Locator;

  constructor(private page: Page) {
    this.dialog = page.getByRole('dialog');
    this.comments = page.getByRole('list', { name: 'Comments' }).getByRole('listitem');
  }

  async open(id: string) {
    await this.page.goto(`/admin/feedback/${id}`);
    await expect(this.page.getByRole('button', { name: 'More actions' })).toBeVisible();
  }

  heading(title: string) {
    return this.page.getByRole('heading', { name: title, level: 1 });
  }

  badge(label: string) {
    return this.page.getByRole('heading', { level: 1 }).locator('~ *').getByText(label, { exact: true });
  }

  link(name: string) {
    return this.page.getByRole('link', { name });
  }

  get comparisonHeadings() {
    return this.page.getByRole('table').getByRole('columnheader');
  }

  comparison(label: string) {
    return this.page.getByRole('table').getByRole('row').filter({ hasText: label }).getByRole('cell');
  }

  value(label: string) {
    return this.page.getByRole('term').filter({ hasText: label }).locator('+ dd');
  }

  async createGitHubIssue() {
    const name = 'Create GitHub issue';
    const button = this.link(name);
    const opened = this.page.waitForEvent('popup');
    await ((await button.isVisible()) ? button.click() : chooseAction(this.page, name));
    return opened;
  }

  resolveButton() {
    return this.page.getByRole('button', { name: 'Resolve', exact: true });
  }

  async resolve({ reason, comment }: { reason?: string; comment?: string } = {}) {
    await this.resolveButton().click();
    if (reason) {
      await choose(this.page, this.dialog.getByLabel('Reason'), reason);
    }

    if (comment) {
      await this.dialog.getByLabel('Comment').fill(comment);
    }

    await this.dialog.getByRole('button', { name: 'Resolve' }).click();
    await expect(this.dialog).toBeHidden();
  }

  async edit({ status, reason }: { status: string; reason?: string }) {
    await chooseAction(this.page, 'Edit');
    await choose(this.page, this.dialog.getByLabel('Status'), status);
    if (reason) {
      await choose(this.page, this.dialog.getByLabel('Reason'), reason);
    }

    await this.dialog.getByRole('button', { name: 'Save' }).click();
    await expect(this.dialog).toBeHidden();
  }

  async addComment(body: string) {
    await this.#startComment();
    await this.dialog.getByLabel('Comment').fill(body);
    await this.dialog.getByRole('button', { name: 'Comment' }).click();
    await expect(this.dialog).toBeHidden();
  }

  async startDeleteComment() {
    await this.comments.getByRole('button', { name: 'Delete comment' }).click();
    await expect(this.dialog).toContainText('This deletes the comment');
  }

  async showData() {
    await this.page.getByRole('button', { name: 'Attached data' }).click();
    await expect(this.page.getByText('"version": 1')).toBeVisible();
  }

  async startDelete() {
    await chooseAction(this.page, 'Delete');
    await expect(this.dialog).toContainText('Delete report');
  }

  async download(fileName: string) {
    const download = this.page.waitForEvent('download');
    await this.page.getByTitle(fileName, { exact: true }).click();
    return download;
  }

  async #startComment() {
    const comment = this.page.getByRole('button', { name: 'Comment', exact: true });
    if (await comment.isVisible()) {
      await comment.click();
      return;
    }

    await chooseAction(this.page, 'Comment');
  }
}

class ApiKeysPage {
  readonly dialog: Locator;
  readonly keys: Locator;

  constructor(private page: Page) {
    this.dialog = page.getByRole('dialog');
    this.keys = page.getByRole('list', { name: 'API keys' }).getByRole('listitem');
  }

  async open() {
    await this.page.goto('/admin/settings');
    await expect(this.page.getByRole('button', { name: 'New API key' })).toBeVisible();
  }

  key(name: string) {
    return this.keys.filter({ hasText: name });
  }

  async create({ name, permission }: { name: string; permission: string }) {
    await this.page.getByRole('button', { name: 'New API key' }).click();
    await this.dialog.getByLabel('Name').fill(name);
    await this.dialog.getByRole('checkbox', { name: permission }).click();
    await this.dialog.getByRole('button', { name: 'Create' }).click();
    await expect(this.dialog).toContainText(`Copy the key for ${name} now`);
    return this.dialog.getByText(/^fbk_/).innerText();
  }

  async closeSecret() {
    await this.dialog.getByRole('button').filter({ hasText: 'Close' }).click();
    await expect(this.dialog).toBeHidden();
  }

  async delete(name: string) {
    await this.page.getByRole('button', { name: `Edit ${name}` }).click();
    await this.dialog.getByRole('button', { name: 'Delete key' }).click();
    await this.dialog.getByRole('button', { name: 'Delete', exact: true }).click();
    await expect(this.dialog).toHaveCount(0);
  }
}

const choose = async (page: Page, select: Locator, option: string) => {
  await select.click();
  await page.getByRole('option', { name: option, exact: true }).click();
  await expect(select).toHaveText(option);
};

const chooseAction = async (page: Page, name: string) => {
  await page.getByRole('button', { name: 'More actions' }).click();
  await page.getByRole('menuitem', { name }).click();
};
