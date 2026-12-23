import { AttachmentType, Category, Platform } from '@futo-org/feedback-sdk';
import { z } from 'zod';
import { Constants } from '../constants.js';

const attachmentSchema = z.object({
  id: z.uuidv7(),
  fileName: z.string(),
  contentType: z.enum(AttachmentType),
  size: z.int(),
});

export const intakeMessageSchema = z.object({
  version: z.literal(Constants.Intake.MessageVersion),
  id: z.uuidv7(),
  createdAt: z.iso.datetime(),
  project: z.string(),
  kind: z.string().nullable(),
  category: z.enum(Category),
  title: z.string(),
  description: z.string(),
  appVersion: z.string().nullable(),
  platform: z.enum(Platform).nullable(),
  contactEmail: z.string().nullable(),
  traceId: z.string().nullable(),
  clientIp: z.string().nullable().default(null),
  attachments: z.array(attachmentSchema),
});

export type IntakeMessage = z.infer<typeof intakeMessageSchema>;
