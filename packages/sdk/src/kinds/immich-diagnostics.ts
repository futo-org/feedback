import { z } from 'zod';
import { Constants } from '../constants.js';
import { Theme } from '../enum.js';
import { defineKind } from './definition.js';

const { ImmichDiagnostics } = Constants;

const error = z.strictObject({
  message: z.string().min(1).max(ImmichDiagnostics.ErrorMessageMaxLength),
  code: z.string().min(1).max(ImmichDiagnostics.ErrorCodeMaxLength).nullable(),
  stack: z.string().min(1).max(ImmichDiagnostics.ErrorStackMaxLength).nullable(),
});

const schema = z.strictObject({
  version: z.literal(ImmichDiagnostics.Version),
  page: z.string().min(1).max(ImmichDiagnostics.PageMaxLength),
  build: z.string().max(ImmichDiagnostics.BuildMaxLength).nullable(),
  commit: z.string().max(ImmichDiagnostics.CommitMaxLength).nullable(),
  userAgent: z.string().max(ImmichDiagnostics.UserAgentMaxLength),
  viewport: z.strictObject({ width: z.int().min(0), height: z.int().min(0), pixelRatio: z.number().positive() }),
  language: z.string().max(ImmichDiagnostics.LanguageMaxLength),
  theme: z.enum(Theme),
  isSecureContext: z.boolean(),
  isInstalled: z.boolean(),
  error: error.nullable().default(null),
});

type Diagnostics = z.infer<typeof schema>;

export const immichDiagnostics = defineKind({
  schema,
  summarize: (data) => ({
    comparison: [],
    rows: [
      ...(data.error ? [{ label: 'Error', value: toErrorText(data.error) }] : []),
      { label: 'Page', value: data.page },
      { label: 'Browser', value: data.userAgent },
      { label: 'Window size', value: toWindowSize(data.viewport) },
      { label: 'Language', value: data.language },
      { label: 'Theme', value: ImmichDiagnostics.ThemeLabels[data.theme] },
      { label: 'HTTPS', value: toYesNo(data.isSecureContext) },
      { label: 'Installed app', value: toYesNo(data.isInstalled) },
      { label: 'Build', value: data.build },
      { label: 'Commit', value: data.commit },
      ...(data.error ? [{ label: 'Stack trace', value: data.error.stack }] : []),
    ],
  }),
});

const toErrorText = ({ message, code }: NonNullable<Diagnostics['error']>) =>
  code === null ? message : `${message} (${code})`;

const toWindowSize = ({ width, height, pixelRatio }: Diagnostics['viewport']) =>
  `${width} × ${height}, pixel ratio ${Number(pixelRatio.toFixed(ImmichDiagnostics.PixelRatioDecimals))}`;

const toYesNo = (value: boolean) => (value ? 'Yes' : 'No');
