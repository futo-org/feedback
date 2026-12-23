import { z } from 'zod';

export const storedSchema = z.object({ reports: z.number(), distinctReports: z.number(), attachments: z.number() });
export type Stored = z.infer<typeof storedSchema>;

export type Target = {
  baseUrl: string;
  count: (runId: string) => Promise<Stored>;
  getDeadLetters: (accepted: number) => Promise<number | null>;
  describe: (accepted: number) => Record<string, unknown>;
  dispose: () => Promise<void>;
};

export const toCountSql = (runId: string) => `
  SELECT
    COUNT(*) AS reports,
    COUNT(DISTINCT title) AS distinctReports,
    COALESCE(SUM((SELECT COUNT(*) FROM attachment WHERE feedback_id = feedback.id)), 0) AS attachments
  FROM feedback
  WHERE trace_id = '${runId}'`;
