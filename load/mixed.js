import { readThresholds, toReadScenarios, toReadSummary } from './read-path.js';
import {
  options as submitOptions,
  submitScenarios,
  submitThresholds,
  toOutput,
  toSubmitSummary,
  totalSeconds,
} from './submit.js';

export {
  close,
  createComment,
  download,
  getAuthStatus,
  getConfig,
  getDetail,
  getProject,
  listApiKeys,
  listNextPage,
  listProjects,
  markRead,
  patchStatus,
  poll,
  search,
  searchById,
  setup,
} from './read-path.js';
export { submit } from './submit.js';

const readsPerSecond = Number(__ENV.READ_RATE ?? 1);
const staggerMs = 50;

export const options = {
  summaryTrendStats: submitOptions.summaryTrendStats,
  scenarios: {
    ...submitScenarios,
    ...toReadScenarios((index) => ({
      executor: 'constant-arrival-rate',
      rate: readsPerSecond,
      timeUnit: '1s',
      duration: `${totalSeconds}s`,
      startTime: `${index * staggerMs}ms`,
      preAllocatedVUs: 4,
      maxVUs: 20,
    })),
  },
  thresholds: { ...submitThresholds, ...readThresholds },
};

export const handleSummary = ({ metrics }) =>
  toOutput(metrics, `${toSubmitSummary(metrics)}\n${toReadSummary(metrics)}`);
