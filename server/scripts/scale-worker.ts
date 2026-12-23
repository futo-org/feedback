import { getApp } from '../src/app.js';
import worker from '../src/index.js';

const newMeter = (database: D1Database) => {
  const meter = { rowsRead: 0, rowsWritten: 0, roundTrips: 0 };
  const count = <T>(results: D1Result<T>[]) => {
    meter.roundTrips++;
    for (const { meta } of results) {
      meter.rowsRead += meta.rows_read;
      meter.rowsWritten += meta.rows_written;
    }
  };
  const measured = new WeakMap<object, D1PreparedStatement>();
  const measure = (statement: D1PreparedStatement) => {
    const proxy = {
      bind: (...values: unknown[]) => measure(statement.bind(...values)),
      all: async () => {
        const result = await statement.all();
        count([result]);
        return result;
      },
    };
    measured.set(proxy, statement);
    return proxy;
  };
  const DB = {
    prepare: (sql: string) => measure(database.prepare(sql)),
    batch: async (statements: object[]) => {
      const results = await database.batch(
        statements.map((statement) => measured.get(statement) as D1PreparedStatement),
      );
      count(results);
      return results;
    },
  } as unknown as D1Database;
  return { meter, DB };
};

const deliver = async (bodies: unknown[], env: Env, ctx: ExecutionContext) => {
  const result = { stored: 0, retried: 0 };
  const messages = bodies.map((body, index) => ({
    id: `message-${index}`,
    timestamp: new Date(),
    attempts: 1,
    body,
    ack: () => result.stored++,
    retry: () => result.retried++,
  }));
  await worker.queue({ queue: 'feedback-intake', messages } as unknown as MessageBatch, env, ctx);
  return result;
};

const respond = async (request: Request, env: Env, ctx: ExecutionContext) => {
  switch (new URL(request.url).pathname) {
    case '/v1/queue': {
      return Response.json(await deliver(await request.json(), env, ctx));
    }

    case '/v1/purge': {
      await getApp(env).retentionService.purge(new Date());
      return new Response(null, { status: 204 });
    }

    case '/v1/delete-by-address': {
      return Response.json(await getApp(env).feedbackService.deleteByAddress(await request.text()));
    }

    default: {
      return worker.fetch(request, env, ctx);
    }
  }
};

export default {
  fetch: async (request: Request, env, ctx) => {
    const { meter, DB } = newMeter(env.DB);
    const response = await respond(request, { ...env, DB }, ctx);
    response.headers.set('x-rows-read', String(meter.rowsRead));
    response.headers.set('x-rows-written', String(meter.rowsWritten));
    response.headers.set('x-round-trips', String(meter.roundTrips));
    return response;
  },
} satisfies ExportedHandler<Env>;
