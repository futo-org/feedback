import { Constants } from '../constants.js';
import type { O11yConfig } from '../env.js';
import { type Sample, toLine } from '../utils/line-protocol.js';
import { type Trace, toTraceExport } from '../utils/otlp.js';
import type { LoggingRepository } from './logging.repository.js';

type Batch = { events?: Sample[]; gauges?: Sample[]; trace?: Trace | null };

type Payload = { path: string; contentType: string; body: string };

const { ContentTypes, Paths, TimeoutMs } = Constants.Telemetry.Gateway;

export class O11yRepository {
  constructor(
    private config: O11yConfig,
    private logger: LoggingRepository,
  ) {}

  async ship({ events = [], gauges = [], trace = null }: Batch) {
    const payloads = [
      this.toMetrics(Paths.Events, events),
      this.toMetrics(Paths.Gauges, gauges),
      this.toTrace(trace),
    ].filter((payload) => payload !== null);
    const { gateway, isLocal } = this.config;
    if (gateway) {
      await Promise.all(payloads.map((payload) => this.post(gateway, payload)));
      return;
    }

    if (isLocal) {
      this.logger.debug(payloads.map(({ path, body }) => `o11y: not sent to ${path}\n${body}`).join('\n'));
    }
  }

  private toMetrics(path: string, samples: Sample[]): Payload | null {
    if (samples.length === 0) {
      return null;
    }

    const lines = samples.map((sample) => toLine(sample, this.config.identity));
    return { path, contentType: ContentTypes.Lines, body: lines.join('\n') };
  }

  private toTrace(trace: Trace | null): Payload | null {
    return (
      trace && {
        path: Paths.Traces,
        contentType: ContentTypes.Json,
        body: JSON.stringify(toTraceExport(trace, this.config.identity)),
      }
    );
  }

  private async post({ url, token }: { url: URL; token: string }, { path, contentType, body }: Payload) {
    try {
      const response = await fetch(new URL(path, url), {
        method: 'POST',
        headers: {
          [Constants.Http.AuthorizationHeader]: `Bearer ${token}`,
          [Constants.Http.ContentTypeHeader]: contentType,
        },
        body,
        signal: AbortSignal.timeout(TimeoutMs),
      });
      const answer = await response.text();
      if (!response.ok) {
        this.logger.error(`o11y: ${path} answered ${response.status}`, answer);
      }
    } catch (error) {
      this.logger.error(`o11y: ${path} failed`, error);
    }
  }
}
