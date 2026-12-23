import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { loadavg, tmpdir } from 'node:os';
import path from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { z } from 'zod';
import { Constants } from './constants.ts';
import { getDeliveryProblems } from './delivery.ts';
import { startLocalTarget } from './local-target.ts';
import { openStageTarget } from './stage-target.ts';
import type { Target } from './target.ts';

const script = z.enum(['submit', 'mixed']).parse(process.argv[2]);
const { BASE_URL: stageUrl } = z.object({ BASE_URL: z.url().optional() }).parse(process.env);
const resultSchema = z.object({ accepted: z.number(), acceptedFiles: z.number(), lastAcceptedAt: z.number() });

const { BudgetMs, PollMs } = Constants.Drain;
const runId = `load-${Date.now()}`;
const workPath = mkdtempSync(path.join(tmpdir(), 'feedback-load-'));
const resultPath = path.join(workPath, 'result.json');

const getLoad = () =>
  loadavg()
    .map((load) => load.toFixed(1))
    .join(' ');

const runK6 = async (baseUrl: string) => {
  const k6 = spawn('k6', ['run', '--quiet', `../load/${script}.js`], {
    stdio: 'inherit',
    env: { ...process.env, BASE_URL: baseUrl, RUN_ID: runId, RESULT_PATH: resultPath },
  });
  const [exitCode] = await once(k6, 'exit');
  return Number(exitCode ?? 1);
};

const waitForDrain = async (target: Target, { accepted, lastAcceptedAt }: z.infer<typeof resultSchema>) => {
  while (Date.now() - lastAcceptedAt <= BudgetMs) {
    const { reports } = await target.count(runId);
    if (reports >= accepted) {
      return Date.now() - lastAcceptedAt;
    }
    await wait(PollMs);
  }
  return null;
};

const target = stageUrl ? await openStageTarget(stageUrl) : await startLocalTarget({ isSeeded: script === 'mixed' });
try {
  const loadBefore = getLoad();
  const k6ExitCode = await runK6(target.baseUrl);
  const submitted = resultSchema.parse(JSON.parse(readFileSync(resultPath, 'utf8')));
  const drainMs = await waitForDrain(target, submitted);
  const deadLetters = await target.getDeadLetters(submitted.accepted);
  const stored = await target.count(runId);
  const problems = getDeliveryProblems({ submitted, stored, deadLetters, drainMs });

  console.log(
    JSON.stringify(
      {
        runId,
        accepted: submitted.accepted,
        acceptedFiles: submitted.acceptedFiles,
        stored,
        deadLetters,
        drainMs,
        ...target.describe(submitted.accepted),
        loadBefore,
        loadAfter: getLoad(),
        k6ExitCode,
        problems,
      },
      null,
      2,
    ),
  );
  process.exitCode = k6ExitCode || Number(problems.length > 0);
} finally {
  await target.dispose();
  rmSync(workPath, { recursive: true, force: true });
}
