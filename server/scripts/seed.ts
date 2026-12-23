import { getPlatformProxy } from 'wrangler';
import { newSample } from './sample.ts';

const { statements, objects } = newSample();

const { env, dispose } = await getPlatformProxy<Env>();
await env.DB.batch(
  [
    'DELETE FROM comment;',
    'DELETE FROM attachment;',
    'DELETE FROM feedback_search;',
    'DELETE FROM feedback;',
    ...statements,
  ].map((statement) => env.DB.prepare(statement)),
);

const { objects: stored } = await env.ATTACHMENTS.list();
await env.ATTACHMENTS.delete(stored.map(({ key }) => key));
for (const { key, body, contentType } of objects) {
  await env.ATTACHMENTS.put(key, body, { httpMetadata: { contentType } });
}

await dispose();
