import { Category } from '@futo-org/feedback-sdk';
import { env } from 'cloudflare:workers';
import { v7 } from 'uuid';
import type { z } from 'zod';
import type { intakeMessageSchema } from '../dtos/intake.dto.js';
import { newForm, newParts } from './attachments.js';
import { submitHeldBody } from './delivery.js';
import { newClientIp } from './helpers.js';

type HeldSubmit = { files?: File[]; ip?: string; bindings?: Partial<Env> };

export const newMessage = (): z.input<typeof intakeMessageSchema> => ({
  version: 1,
  id: v7(),
  createdAt: new Date().toISOString(),
  project: 'immich',
  kind: null,
  category: Category.Bug,
  title: 'Upload fails',
  description: 'The upload button does nothing.',
  appVersion: null,
  platform: null,
  contactEmail: null,
  traceId: null,
  clientIp: '192.0.2.1',
  attachments: [],
});

export const submitHeld = (body: unknown, { files = [], ip = newClientIp(), bindings }: HeldSubmit = {}) =>
  submitHeldBody({ headers: { 'CF-Connecting-IP': ip }, body: newForm(newParts(body, files)) }, { bindings });

export const withTrigger = async <T>(trigger: string, action: () => Promise<T>) => {
  await env.DB.prepare(`CREATE TRIGGER test_failure ${trigger} BEGIN SELECT RAISE(ABORT, 'disk full'); END`).run();
  try {
    return await action();
  } finally {
    await env.DB.prepare('DROP TRIGGER test_failure').run();
  }
};
