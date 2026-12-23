import { env } from 'cloudflare:workers';

export type D1Migration = { name: string; queries: string[] };

const alreadyApplied = /already exists|duplicate column/i;

export const migrations = (env as unknown as { TEST_MIGRATIONS: D1Migration[] }).TEST_MIGRATIONS;

export const replayMigrations = async (db: D1Database, files: D1Migration[] = migrations) => {
  for (const file of files) {
    for (const query of file.queries) {
      try {
        await db.prepare(query).run();
      } catch (error) {
        if (error instanceof Error && alreadyApplied.test(error.message)) {
          break;
        }
        if (error instanceof Error) {
          error.message = `${file.name} failed: ${error.message}`;
        }
        throw error;
      }
    }
  }
};
