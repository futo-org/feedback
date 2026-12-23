import { env } from 'cloudflare:workers';

export const newMeteredDatabase = () => {
  const meter = { roundTrips: 0, atOnce: 0, open: 0 };
  const count = async <T>(send: () => Promise<T>) => {
    meter.roundTrips++;
    meter.open++;
    meter.atOnce = Math.max(meter.atOnce, meter.open);
    try {
      return await send();
    } finally {
      meter.open--;
    }
  };
  const DB = {
    prepare: (sql: string) => ({
      bind: (...parameters: unknown[]) => {
        const statement = env.DB.prepare(sql).bind(...parameters);
        const all = statement.all.bind(statement);
        return Object.assign(statement, { all: () => count(all) });
      },
    }),
    batch: (statements: D1PreparedStatement[]) => count(() => env.DB.batch(statements)),
  } as unknown as D1Database;
  return { meter, DB };
};
