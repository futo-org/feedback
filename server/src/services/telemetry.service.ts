import { Constants } from '../constants.js';
import type { LoggingRepository } from '../repositories/logging.repository.js';
import type { O11yRepository } from '../repositories/o11y.repository.js';
import { toBucket } from '../utils/histogram.js';
import type { Sample } from '../utils/line-protocol.js';
import type { Trace } from '../utils/otlp.js';
import { type Operation, RequestScope, runInScope, toKnownTag } from '../utils/request-scope.js';
import { parseTraceparent } from '../utils/traceparent.js';

type Exchange = {
  request: Request;
  ctx: ExecutionContext;
  respond: () => Promise<Response>;
  getRoute: () => string | undefined;
};

type Task = { ctx: ExecutionContext; run: () => Promise<void> };

type Http = { method: string; path: string; status: number };

type RequestSummary = { http: Http; traceparent: string | null; durationMs: number; scope: RequestScope };

const {
  Metrics,
  KnownMethods,
  OtherTag,
  RequestName,
  TimingDecimals,
  UnmatchedRoute,
  Trace: Tracing,
} = Constants.Telemetry;

export class TelemetryService {
  constructor(
    private options: { isStrict: boolean; traceSampleRate: number },
    private repositories: { logger: LoggingRepository; o11yRepository: O11yRepository | null },
  ) {}

  async handleRequest({ request, ctx, respond, getRoute }: Exchange) {
    const scope = this.newScope();
    const response = await runInScope(scope, respond);
    const durationMs = scope.elapsedMs();
    response.headers.set(Constants.Http.ServerTimingHeader, toServerTiming(durationMs, scope.operations));

    const http = {
      method: toKnownTag(request.method, KnownMethods),
      path: toPathTag(getRoute()),
      status: response.status,
    };
    const traceparent = request.headers.get(Constants.Http.TraceparentHeader);
    ctx.waitUntil(this.ship({ http, traceparent, durationMs, scope }));
    return response;
  }

  async handleTask({ ctx, run }: Task) {
    const scope = this.newScope();
    try {
      await runInScope(scope, run);
    } catch (error) {
      this.repositories.logger.error(error);
      throw error;
    } finally {
      const events = [...scope.events, ...toOperationBuckets(scope)];
      ctx.waitUntil(this.repositories.o11yRepository?.ship({ events }) ?? Promise.resolve());
    }
  }

  async writeHeartbeat() {
    await this.writeGauges([{ ...Metrics.Heartbeat, tags: {}, value: 1 }]);
  }

  async writeGauges(gauges: Sample[]) {
    await this.repositories.o11yRepository?.ship({ gauges });
  }

  private newScope() {
    return new RequestScope({ isStrict: this.options.isStrict, logger: this.repositories.logger });
  }

  private async ship(summary: RequestSummary) {
    await this.repositories.o11yRepository?.ship({
      events: toEvents(summary),
      trace: this.isSampled(summary.http) ? toTrace(summary) : null,
    });
  }

  private isSampled({ path, status }: Http) {
    return isServerError(status) || (path !== OtherTag && Math.random() < this.options.traceSampleRate);
  }
}

const toServerTiming = (durationMs: number, operations: Operation[]) =>
  [{ name: RequestName, durationMs }, ...operations]
    .map(({ name, durationMs }) => `${name};dur=${Number(durationMs.toFixed(TimingDecimals))}`)
    .join(', ');

const toPathTag = (route: string | undefined) => (route === undefined || route === UnmatchedRoute ? OtherTag : route);

const toEvents = ({ http: { method, path, status }, durationMs, scope }: RequestSummary): Sample[] => [
  ...scope.events,
  { ...Metrics.HttpResponse, tags: { method, path, status: String(status) }, value: 1 },
  toBucket(Metrics.HttpRequestDuration, { method, path }, durationMs),
  ...toOperationBuckets(scope),
];

const toOperationBuckets = ({ operations }: RequestScope) =>
  operations.map(({ name, durationMs }) => toBucket(Metrics.OperationDuration, { operation: name }, durationMs));

const toTrace = ({ http: { method, path, status }, traceparent, durationMs, scope }: RequestSummary): Trace => {
  const parent = parseTraceparent(traceparent);
  const rootSpanId = newSpanId();
  return {
    traceId: parent?.traceId ?? newTraceId(),
    spans: [
      {
        spanId: rootSpanId,
        parentSpanId: parent?.parentSpanId ?? null,
        name: `${method} ${path}`,
        kind: Tracing.SpanKind.Server,
        startedAt: scope.startedAt,
        durationMs,
        attributes: { 'http.request.method': method, 'http.route': path, 'http.response.status_code': status },
        isFailed: isServerError(status),
      },
      ...scope.operations.map(({ name, startMs, durationMs, isFailed }) => ({
        spanId: newSpanId(),
        parentSpanId: rootSpanId,
        name,
        kind: Tracing.SpanKind.Client,
        startedAt: scope.startedAt + startMs,
        durationMs,
        attributes: {},
        isFailed,
      })),
    ],
  };
};

const isServerError = (status: number) => status >= Constants.Http.Status.ServerErrorMin;

const newTraceId = () => crypto.randomUUID().replaceAll('-', '');

const newSpanId = () => newTraceId().slice(Tracing.SpanIdOffset);
