import { Constants } from '../constants.js';

export const parseTraceparent = (header: string | null) => {
  const [, traceId, parentSpanId] = Constants.Telemetry.Trace.ParentPattern.exec(header ?? '') ?? [];
  return traceId === undefined ? null : { traceId, parentSpanId };
};
