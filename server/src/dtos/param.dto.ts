import { z } from 'zod';

export const idParamSchema = z.object({ id: z.string() });

export const attachmentParamSchema = z.object({ id: z.string(), attachmentId: z.string() });

export const commentParamSchema = z.object({ id: z.string(), commentId: z.string() });
