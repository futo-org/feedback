import { Constants } from '#lib/constants.js';
import {
  Category,
  Constants as Sdk,
  FeedbackHttpError,
  FeedbackNetworkError,
  FieldType,
  findKind,
  submitRequestSchema,
  type CorrectionPart,
  type CorrectionTool,
  type FieldGroup,
  type FieldValues,
  type KindField,
  type Platform,
  type ProjectResponseDto,
  type SubmitRequestDto,
  type SubmitResponseDto,
  type ValidationErrorDto,
} from '@futo-org/feedback-sdk';
import { type CheckedFile, checkFiles } from './checked-file.js';
import type { Attachment, LinkedCorrection, Prefill } from './handoff.js';
import { getFormKinds } from './project.js';

export type SendFeedback = (dto: SubmitRequestDto, attachments: File[]) => Promise<SubmitResponseDto>;

export type AttachmentItem = { file: File; error: string | null };

const formFieldSet = new Set<string>(Constants.FormFields);

type FormField = (typeof Constants.FormFields)[number];
type ValuePath = `data.${string}`;
type ErrorPath = FormField | ValuePath;
type FieldErrors = Partial<Record<ErrorPath | 'attachments', string>>;
type ServerError = { field: ErrorPath; message: string; value: unknown };
type FileError = { file: File; message: string };
type Issue = NonNullable<ReturnType<typeof submitRequestSchema.safeParse>['error']>['issues'][number];

export class FeedbackForm {
  #projects = $state.raw<ProjectResponseDto[]>([]);
  #category = $state<Category | null>(null);
  #kind = $state<string | null>(null);
  #linked = $state.raw<LinkedCorrection | null>(null);

  project = $state<string | null>(null);
  values = $state<Record<string, string>>({});
  title = $state('');
  description = $state('');
  appVersion = $state('');
  platform = $state<Platform | null>(null);
  contactEmail = $state('');
  token = $state<string | null>(null);
  sending = $state(false);
  sentId = $state<string | null>(null);
  failure = $state<string | null>(null);
  attachment = $state.raw<Attachment | null>(null);
  withoutLocation = $state(false);

  hasLocation = $derived(this.attachment?.definition.hasLocation(this.attachment.data) ?? false);
  attachedData = $derived(this.#getAttachedData());

  kinds = $derived(getFormKinds(this.#projects, this.project));
  categories = $derived(
    Object.values(Category).filter((category) => category !== Category.Correction || this.kinds.length > 0),
  );
  isKindShown = $derived(!this.attachment && !this.#linked && this.category === Category.Correction);
  correction = $derived(this.#getCorrection());
  isAppVersionShown = $derived(!this.tool?.version);
  hiddenValues = $derived(this.#getHiddenValues());

  #files = $state.raw<CheckedFile[]>([]);
  #fileErrors = $state.raw<FileError[]>([]);
  #countError = $state.raw<{ message: string; files: CheckedFile[] } | null>(null);
  #showErrors = $state(false);
  #serverErrors = $state<ServerError[]>([]);
  #correctionData = $derived(this.#toCorrectionData());
  #correctionIssues = $derived<Issue[]>(this.correction?.schema.safeParse(this.#correctionData).error?.issues ?? []);
  #parsed = $derived(submitRequestSchema.safeParse(this.#toRequest()));

  errors = $derived<FieldErrors>({
    ...(this.#showErrors && this.#getClientErrors()),
    ...this.#getServerErrors(),
    ...(this.#countError?.files === this.#files && { attachments: this.#countError.message }),
  });
  attachments = $derived<AttachmentItem[]>(
    this.#files.map((checked, index) => ({
      file: checked.file,
      error:
        getFileError(checked, index) ?? this.#fileErrors.find(({ file }) => file === checked.file)?.message ?? null,
    })),
  );
  canSubmit = $derived(this.token !== null && !this.sending);

  #send: SendFeedback;

  constructor({
    send,
    projects,
    project,
    prefill = null,
  }: {
    send: SendFeedback;
    projects: ProjectResponseDto[];
    project: string | null;
    prefill?: Prefill | null;
  }) {
    this.#send = send;
    this.#projects = projects;
    this.project = prefill?.project ?? project;
    if (prefill) {
      this.#applyPrefill(prefill);
    }
  }

  get category() {
    return this.categories.find((category) => category === this.#category) ?? null;
  }

  set category(category: Category | null) {
    this.#category = category;
  }

  get kind() {
    const givenKind = this.attachment?.kind ?? this.#linked?.kind;
    if (givenKind || !this.isKindShown) {
      return givenKind ?? null;
    }

    const kind = this.kinds.length === 1 ? this.kinds[0] : this.kinds.find(({ id }) => id === this.#kind);
    return kind?.id ?? null;
  }

  set kind(kind: string | null) {
    this.#kind = kind;
  }

  get tool(): CorrectionTool | null {
    return this.#linked?.data.tool ?? null;
  }

  async addFiles(files: File[]) {
    const checked = await checkFiles(files);
    this.#files = [...this.#files, ...checked];
  }

  removeFile({ file }: AttachmentItem) {
    this.#files = this.#files.filter((checked) => checked.file !== file);
  }

  async submit() {
    if (!this.canSubmit) {
      return;
    }

    this.#showErrors = true;
    this.failure = null;
    this.#serverErrors = [];
    this.#fileErrors = [];
    this.#countError = null;
    if (
      !this.#parsed.success ||
      Object.keys(this.errors).length > 0 ||
      this.attachments.some(({ error }) => error !== null)
    ) {
      return;
    }

    this.sending = true;
    const files = this.#files.map(({ file }) => file);
    try {
      const { id } = await this.#send(this.#parsed.data, files);
      this.sentId = id;
      this.#files = [];
    } catch (error) {
      this.#handleFailure(error, files);
    } finally {
      this.token = null;
      this.sending = false;
    }
  }

  reset() {
    this.sentId = null;
    this.failure = null;
    this.token = null;
    this.category = null;
    this.title = '';
    this.description = '';
    this.kind = null;
    this.values = {};
    this.#linked = null;
    this.attachment = null;
    this.withoutLocation = false;
    this.#files = [];
    this.#fileErrors = [];
    this.#countError = null;
    this.#showErrors = false;
    this.#serverErrors = [];
  }

  #applyPrefill({ category, title, description, appVersion, platform, attachment, correction }: Prefill) {
    this.category = category;
    this.title = title ?? '';
    this.description = description ?? '';
    this.appVersion = appVersion ?? '';
    this.platform = platform;
    this.attachment = attachment;
    this.#linked = correction;
    if (this.correction && correction) {
      this.values = toValues(this.correction.form.groups, correction);
    }
  }

  #getCorrection() {
    const definition = this.project && this.kind ? findKind(this.project, this.kind) : null;
    return definition?.form ? { schema: definition.schema, form: definition.form } : null;
  }

  #toCorrectionData() {
    if (!this.correction) {
      return null;
    }

    const parts = this.correction.form.groups.map(({ part, fields }) => [
      part,
      Object.fromEntries(fields.map((field) => [field.id, parseValue(field, this.values[toValuePath(part, field)])])),
    ]);
    return { version: Sdk.Correction.Version, tool: this.tool, ...Object.fromEntries(parts) };
  }

  #getAttachedData() {
    if (!this.attachment) {
      return null;
    }

    const { data, definition } = this.attachment;
    return this.withoutLocation ? definition.removeLocation(data) : data;
  }

  #getHiddenValues() {
    const values: [string, string | null | undefined][] = [
      ['version', this.tool?.version],
      ['build', this.tool?.build],
      ['app version', this.isAppVersionShown ? null : this.appVersion],
    ];

    return values.flatMap(([label, value]) => (value ? `${label} ${value}` : []));
  }

  #toRequest() {
    return {
      project: this.project ?? '',
      category: this.category,
      title: toOptional(this.title),
      description: toOptional(this.description),
      appVersion: toOptional(this.appVersion),
      platform: this.platform,
      contactEmail: toOptional(this.contactEmail),
      kind: this.kind,
      data: this.#correctionData ?? this.attachedData,
      turnstileToken: this.token,
    };
  }

  #getClientErrors(): FieldErrors {
    const errors: FieldErrors = {};
    if (this.project === null) {
      errors.project = Constants.FieldMessages.Required;
    }

    for (const issue of this.#parsed.error?.issues ?? []) {
      const path = issue.path.join('.');
      if (isFormField(path)) {
        errors[path] ??= toMessage(issue);
      }
    }

    for (const issue of this.#correctionIssues) {
      const path = [Constants.Correction.DataPath, ...issue.path].join('.');
      const target = this.#findValue(path);
      if (target) {
        errors[target.path] ??= this.#toValueMessage(target, issue);
      } else if (path === Constants.Correction.ExpectedPath) {
        errors[Constants.Correction.ExpectedPath] ??= issue.message;
      }
    }

    return errors;
  }

  #getServerErrors(): FieldErrors {
    const errors: FieldErrors = {};
    for (const { field, message, value } of this.#serverErrors) {
      if (this.#getValue(field) === value) {
        errors[field] = message;
      }
    }

    return errors;
  }

  #findValue(path: string) {
    return (this.correction?.form.groups ?? [])
      .flatMap(({ part, fields }) => fields.map((field) => ({ path: toValuePath(part, field), field })))
      .find((value) => value.path === path);
  }

  #toValueMessage({ path, field }: { path: ValuePath; field: KindField }, issue: Issue) {
    if (field.type === FieldType.Text || !this.values[path]?.trim()) {
      return toMessage(issue);
    }

    return Constants.FieldMessages.NumberBetween(field.min, field.max);
  }

  #getValue(path: ErrorPath) {
    return isFormField(path) ? this[path] : this.values[path];
  }

  #handleFailure(error: unknown, files: File[]) {
    if (error instanceof FeedbackNetworkError) {
      this.failure = Constants.Failures.Network;
      return;
    }

    if (!(error instanceof FeedbackHttpError)) {
      this.failure = Constants.Failures.Unknown;
      return;
    }

    const validationErrors = error.body?.errors ?? [];
    if (validationErrors.length > 0) {
      this.#handleValidationErrors(validationErrors, files);
      return;
    }

    this.failure =
      error.body?.message === Constants.ServerMessages.UnknownProject
        ? Constants.Failures.UnknownProject
        : (Constants.Failures.ByStatus.get(error.status) ?? Constants.Failures.Unknown);
  }

  #handleValidationErrors(errors: ValidationErrorDto[], files: File[]) {
    const unmapped: ValidationErrorDto[] = [];
    const fileErrors: FileError[] = [];
    for (const error of errors) {
      const field = isFormField(error.path) ? error.path : this.#findValue(error.path)?.path;
      const file = files[toFileIndex(error.path)];
      if (error.path === Sdk.Attachment.ErrorPath) {
        this.#countError = { message: error.message, files: this.#files };
      } else if (file) {
        fileErrors.push({ file, message: error.message });
      } else if (field) {
        this.#serverErrors.push({ field, message: error.message, value: this.#getValue(field) });
      } else {
        unmapped.push(error);
      }
    }

    this.#fileErrors = fileErrors;
    if (unmapped.length === 0) {
      return;
    }

    const details = unmapped.map(({ path, message }) => `${path}: ${message}`).join('; ');
    this.failure = `${Constants.Failures.NotAccepted}: ${details}`;
  }
}

const getFileError = ({ problem }: CheckedFile, index: number) => {
  if (problem) {
    return Constants.Attachments.Problems[problem];
  }

  if (index >= Sdk.Attachment.MaxCount) {
    return Constants.Attachments.TooMany;
  }
};

const toFileIndex = (path: string) => {
  const [field, index] = path.split('.', 2);
  return field === Sdk.Attachment.ErrorPath && /^\d+$/.test(index ?? '') ? Number(index) : NaN;
};

const toOptional = (value: string) => (value.trim() === '' ? null : value.trim());

export const toValuePath = (part: CorrectionPart, { id }: KindField): ValuePath =>
  `${Constants.Correction.DataPath}.${part}.${id}`;

const toValues = (groups: FieldGroup[], { data }: LinkedCorrection) => {
  const values: Record<string, string> = {};
  for (const { part, fields } of groups) {
    const given: FieldValues = data[part] ?? {};
    for (const field of fields) {
      const value = given[field.id] ?? null;
      if (value !== null) {
        values[toValuePath(part, field)] = String(value);
      }
    }
  }

  return values;
};

const parseValue = ({ type }: KindField, value = '') => {
  const text = toOptional(value);
  return text !== null && type === FieldType.Number ? Number(text.replace(',', '.')) : text;
};

const isFormField = (path: string): path is FormField => formFieldSet.has(path);

const toMessage = (issue: Issue) => {
  const { FieldMessages } = Constants;
  switch (issue.code) {
    case 'too_small': {
      return Number(issue.minimum) <= 1 ? FieldMessages.Required : FieldMessages.AtLeast(Number(issue.minimum));
    }
    case 'too_big': {
      return FieldMessages.AtMost(Number(issue.maximum));
    }
    case 'invalid_format': {
      return issue.format === 'email' ? FieldMessages.Email : issue.message;
    }
    case 'invalid_value':
    case 'invalid_type': {
      return FieldMessages.Required;
    }
    default: {
      return issue.message;
    }
  }
};
