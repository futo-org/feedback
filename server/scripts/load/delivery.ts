import { Constants } from './constants.ts';
import type { Stored } from './target.ts';

type Submitted = { accepted: number; acceptedFiles: number };

type Delivery = { submitted: Submitted; stored: Stored; deadLetters: number | null; drainMs: number | null };

export const getDeliveryProblems = ({ submitted, stored, deadLetters, drainMs }: Delivery) => {
  const { accepted, acceptedFiles } = submitted;
  const problems = [
    accepted === 0 && 'No report was accepted',
    stored.reports !== accepted && `Stored ${stored.reports} of ${accepted} accepted reports`,
    stored.distinctReports !== stored.reports && `Stored ${stored.reports - stored.distinctReports} reports twice`,
    stored.attachments !== acceptedFiles && `Stored ${stored.attachments} of ${acceptedFiles} accepted files`,
    deadLetters !== null && deadLetters > 0 && `Found ${deadLetters} dead letters`,
    drainMs === null && `The queue did not drain within ${Constants.Drain.BudgetMs / 1000} seconds`,
  ];
  return problems.filter((problem) => problem !== false);
};
