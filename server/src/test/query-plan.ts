import { env } from 'cloudflare:workers';
import type { Database } from '../database.js';
import { newDatabase } from './database.js';

type Statement = { sql: string; parameters: unknown[] };

const tableScan = /^SCAN (?:feedback|attachment|feedback_search|comment|session|api_key)\b/;
const matchScan = /^SCAN feedback_search VIRTUAL TABLE INDEX \d+:\S*[M=]/;
const orderSort = /^USE TEMP B-TREE FOR .*ORDER BY/;

const newRecorder = () => {
  const statements: Statement[] = [];
  const database = {
    prepare: (sql: string) => ({
      bind: (...parameters: unknown[]) => {
        statements.push({ sql, parameters });
        return env.DB.prepare(sql).bind(...parameters);
      },
      all: () => {
        statements.push({ sql, parameters: [] });
        return env.DB.prepare(sql).all();
      },
    }),
    batch: (prepared: D1PreparedStatement[]) => env.DB.batch(prepared),
  } as unknown as D1Database;
  return { statements, database };
};

const explain = async ({ sql, parameters }: Statement) => {
  const { results } = await env.DB.prepare(`EXPLAIN QUERY PLAN ${sql}`)
    .bind(...parameters)
    .all<{ detail: string }>();
  return results.map(({ detail }) => detail);
};

export const getPlan = async (query: (db: Database, database: D1Database) => Promise<unknown>) => {
  const { statements, database } = newRecorder();
  await query(newDatabase(database), database);
  const plans = await Promise.all(statements.map((statement) => explain(statement)));
  return plans.flat();
};

export const getSlowSteps = (plan: string[]) =>
  plan.filter((step) => orderSort.test(step) || (tableScan.test(step) && !matchScan.test(step)));
