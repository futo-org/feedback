import { Constants } from '../constants.js';
import type { Identity } from './line-protocol.js';

type Span = {
  spanId: string;
  parentSpanId: string | null;
  name: string;
  kind: number;
  startedAt: number;
  durationMs: number;
  attributes: Record<string, string | number>;
  isFailed: boolean;
};

export type Trace = { traceId: string; spans: Span[] };

const { ServiceName, StatusCode } = Constants.Telemetry.Trace;

export const toTraceExport = ({ traceId, spans }: Trace, identity: Identity) => ({
  resourceSpans: [
    {
      resource: { attributes: toAttributes({ 'service.name': ServiceName, ...identity }) },
      scopeSpans: [{ scope: { name: ServiceName }, spans: spans.map((span) => toOtlpSpan(traceId, span)) }],
    },
  ],
});

const toOtlpSpan = (
  traceId: string,
  { spanId, parentSpanId, name, kind, startedAt, durationMs, attributes, isFailed }: Span,
) => ({
  traceId,
  spanId,
  ...(parentSpanId !== null && { parentSpanId }),
  name,
  kind,
  startTimeUnixNano: toUnixNano(startedAt),
  endTimeUnixNano: toUnixNano(startedAt + durationMs),
  attributes: toAttributes(attributes),
  status: { code: isFailed ? StatusCode.Error : StatusCode.Unset },
});

const toAttributes = (attributes: Record<string, string | number>) =>
  Object.entries(attributes).map(([key, value]) => ({
    key,
    value: typeof value === 'number' ? { intValue: String(value) } : { stringValue: value },
  }));

const toUnixNano = (epochMs: number) => `${Math.round(epochMs * 1000)}000`;
