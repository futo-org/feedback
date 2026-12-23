import { z } from 'zod';

export const projectSearchQuerySchema = z.object({ id: z.string().min(1).optional() });

export type ProjectSearchQueryDto = z.input<typeof projectSearchQuerySchema>;

export type ProjectSummaryResponseDto = { id: string; name: string; openCount: number; hasMoreOpen: boolean };
