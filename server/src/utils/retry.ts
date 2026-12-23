import { Constants } from '../constants.js';

const { BaseDelaySeconds, MaxDelaySeconds } = Constants.Intake.Retry;

export const getRetryDelaySeconds = (attempts: number) =>
  Math.min(BaseDelaySeconds * 2 ** (attempts - 1), MaxDelaySeconds);
