import { toDefaultTitle, type Category, type Platform } from '@futo-org/feedback-sdk';
import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';
import { countSearchEntries, resetFeedback, storeReport } from '../src/test/triage.js';
import { newSample } from './sample.ts';

const count = async (table: string) => {
  const row = await env.DB.prepare(`SELECT COUNT(*) AS count FROM ${table}`).first<{ count: number }>();
  return row?.count;
};

const keysOf = async (query: string) => {
  const { results } = await env.DB.prepare(query).all<{ key: string }>();
  return results.map(({ key }) => key);
};

const insert = (statements: string[]) => env.DB.batch(statements.map((statement) => env.DB.prepare(statement)));

const getReports = async () => {
  const { results } = await env.DB.prepare('SELECT * FROM feedback ORDER BY update_seq').all<{
    id: string;
    title: string;
    category: Category;
    project: string;
    platform: Platform | null;
    update_seq: number;
    updated_at: string;
  }>();
  return results;
};

const byText = (a: string, b: string) => a.localeCompare(b);

describe(newSample.name, () => {
  beforeEach(async () => {
    await resetFeedback();
  });

  it('fills an empty database and stores every object a report needs', async () => {
    const { statements, objects } = newSample();

    await insert(statements);

    expect(await count('feedback')).toBe(68);
    expect(await count('feedback_search')).toBe(68);
    expect(await count('attachment')).toBe(2);
    expect(await count('comment')).toBe(30);
    expect(await count('api_key')).toBe(1);

    const dataKeys = await keysOf(
      "SELECT 'feedback/' || id || '/data.json' AS key FROM feedback WHERE kind IS NOT NULL",
    );
    const fileKeys = await keysOf("SELECT 'feedback/' || feedback_id || '/' || id AS key FROM attachment");
    expect(dataKeys).toHaveLength(14);
    expect(objects.map(({ key }) => key).toSorted(byText)).toEqual([...dataKeys, ...fileKeys].toSorted(byText));
  });

  it('numbers the reports in the order of their last update', async () => {
    await insert(newSample().statements);

    const reports = await getReports();
    expect(reports.map(({ update_seq }) => update_seq)).toEqual(Array.from({ length: 68 }, (_, index) => index + 1));
    expect(reports.map(({ updated_at }) => updated_at)).toEqual(
      reports.map(({ updated_at }) => updated_at).toSorted(byText),
    );
  });

  it('gives reports without a title the one the server writes', async () => {
    await insert(newSample().statements);

    const reports = await getReports();
    const untitled = reports.filter(({ title }) => / from (immich|futo-notes)/.test(title));
    expect(untitled).toHaveLength(9);
    expect(untitled.map(({ title }) => title)).toEqual(untitled.map((report) => toDefaultTitle(report)));
  });

  it('keeps the reports that are already there and comes after them', async () => {
    const first = await storeReport({ title: 'Smoke test' });
    const second = await storeReport({ title: 'Real report' });
    const before = await getReports();

    await insert(newSample().statements);

    const reports = await getReports();
    expect(reports.slice(0, 2)).toEqual(before);
    expect(before.map(({ id }) => id)).toEqual([first, second]);
    expect(reports.map(({ update_seq }) => update_seq)).toEqual(Array.from({ length: 70 }, (_, index) => index + 1));
    expect(await countSearchEntries(first)).toBe(1);
  });
});
