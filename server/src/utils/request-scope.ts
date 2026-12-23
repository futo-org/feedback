import { AsyncLocalStorage } from 'node:async_hooks';
import { Constants } from '../constants.js';
import type { LoggingRepository } from '../repositories/logging.repository.js';
import type { Sample } from './line-protocol.js';

export type Operation = { name: string; startMs: number; durationMs: number; isFailed: boolean };

type AsyncMethods<T> = {
  [K in keyof T]: T[K] extends (...args: never[]) => Promise<unknown> ? T[K] : never;
};

export class RequestScope {
  readonly events: Sample[] = [];
  readonly operations: Operation[] = [];
  readonly startedAt = Date.now();
  private readonly startMs = performance.now();

  constructor(private options: { isStrict: boolean; logger: LoggingRepository }) {}

  record({ tags, ...event }: Sample) {
    this.events.push({ ...event, tags: this.withoutReserved(`${event.measurement}_${event.field}`, tags) });
  }

  async time<T>(name: string, call: () => Promise<T>): Promise<T> {
    const startMs = this.elapsedMs();
    let isFailed = true;
    try {
      const result = await call();
      isFailed = false;
      return result;
    } finally {
      this.operations.push({ name, startMs, durationMs: this.elapsedMs() - startMs, isFailed });
    }
  }

  elapsedMs() {
    return performance.now() - this.startMs;
  }

  private withoutReserved(name: string, tags: Record<string, string>) {
    const allowed: Record<string, string> = {};
    for (const [key, value] of Object.entries(tags)) {
      if (!Constants.Telemetry.ReservedTags.has(key)) {
        allowed[key] = value;
        continue;
      }

      const message = `${name} cannot be tagged ${key}`;
      if (this.options.isStrict) {
        throw new Error(message);
      }

      this.options.logger.error(`${message}, dropped it`);
    }
    return allowed;
  }
}

const storage = new AsyncLocalStorage<RequestScope>();

export const runInScope = <T>(scope: RequestScope, call: () => T) => storage.run(scope, call);

export const recordEvent = (event: Sample) => storage.getStore()?.record(event);

export const toKnownTag = (value: string, known: { has: (value: string) => boolean }) =>
  known.has(value) ? value : Constants.Telemetry.OtherTag;

export const timeRepository = <T extends AsyncMethods<T> & object>(name: string, repository: T): T =>
  new Proxy(repository, {
    get(target, key) {
      const member: unknown = Reflect.get(target, key);
      if (typeof member !== 'function' || typeof key === 'symbol') {
        return member;
      }

      return (...args: unknown[]) => {
        const call = () => Reflect.apply(member, target, args) as Promise<unknown>;
        return storage.getStore()?.time(`${name}_${toSnakeCase(key)}`, call) ?? call();
      };
    },
  });

const toSnakeCase = (name: string) => name.replaceAll(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);
