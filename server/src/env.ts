import { z } from 'zod';
import { Constants } from './constants.js';
import { Environment } from './enum.js';

const isInsecure = (url: string) => new URL(url).protocol === Constants.OAuth.InsecureProtocol;

const isTestKey = (key: string) => Constants.Turnstile.TestKeyPattern.test(key);

const envSchema = z
  .object({
    ENVIRONMENT: z.enum(Environment),
    DEAD_LETTER_QUEUE: z.string().min(1),
    TURNSTILE_SITE_KEY: z.string().min(1),
    TURNSTILE_SECRET_KEY: z.string().min(1),
    OIDC_ISSUER: z.url({ protocol: /^https?$/ }),
    OIDC_CLIENT_ID: z.string().min(1),
    OIDC_CLIENT_SECRET: z.string().min(1),
  })
  .refine(({ ENVIRONMENT, OIDC_ISSUER }) => ENVIRONMENT === Environment.Development || !isInsecure(OIDC_ISSUER), {
    path: ['OIDC_ISSUER'],
    error: 'Expected an https issuer',
  })
  .refine(({ ENVIRONMENT, TURNSTILE_SITE_KEY }) => ENVIRONMENT !== Environment.Prod || !isTestKey(TURNSTILE_SITE_KEY), {
    path: ['TURNSTILE_SITE_KEY'],
    error: 'Expected no test key',
  })
  .refine(
    ({ ENVIRONMENT, TURNSTILE_SECRET_KEY }) => ENVIRONMENT !== Environment.Prod || !isTestKey(TURNSTILE_SECRET_KEY),
    { path: ['TURNSTILE_SECRET_KEY'], error: 'Expected no test key' },
  )
  .transform((env) => ({
    environment: env.ENVIRONMENT,
    deadLetterQueue: env.DEAD_LETTER_QUEUE,
    turnstile: { siteKey: env.TURNSTILE_SITE_KEY, secretKey: env.TURNSTILE_SECRET_KEY },
    oidc: { issuer: new URL(env.OIDC_ISSUER), clientId: env.OIDC_CLIENT_ID, clientSecret: env.OIDC_CLIENT_SECRET },
  }));

export const parseEnv = (env: Env) => envSchema.parse(env);

const { Identity, Trace } = Constants.Telemetry;

const optionalText = z
  .string()
  .trim()
  .nullish()
  .transform((text) => text || null);

const o11yEnvSchema = z
  .object({
    ENVIRONMENT: z.enum(Environment),
    O11Y_GATEWAY_URL: optionalText.pipe(z.url({ protocol: /^https?$/ }).nullable()),
    O11Y_TOKEN: optionalText,
    O11Y_PROJECT: optionalText,
    O11Y_CLUSTER: optionalText,
    O11Y_PROVIDER: optionalText,
    O11Y_REGION: optionalText,
    O11Y_TRACE_SAMPLE_RATE: optionalText.pipe(z.coerce.number<string>().min(0).max(1).nullable()),
  })
  .transform((env) => ({
    traceSampleRate: env.O11Y_TRACE_SAMPLE_RATE ?? Trace.DefaultSampleRate,
    isLocal: env.ENVIRONMENT === Environment.Development,
    gateway:
      env.O11Y_GATEWAY_URL && env.O11Y_TOKEN ? { url: new URL(env.O11Y_GATEWAY_URL), token: env.O11Y_TOKEN } : null,
    identity: {
      project: env.O11Y_PROJECT ?? Identity.Project,
      env: env.ENVIRONMENT === Environment.Development ? Environment.Dev : env.ENVIRONMENT,
      cluster: env.O11Y_CLUSTER ?? Identity.Cluster,
      provider: env.O11Y_PROVIDER ?? Identity.Provider,
      region: env.O11Y_REGION ?? Identity.Region,
    },
  }));

export type O11yConfig = z.infer<typeof o11yEnvSchema>;

export const parseO11yEnv = (env: Env): O11yConfig => o11yEnvSchema.parse(env);
