import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { newSample } from './sample.ts';

const [directory] = process.argv.slice(2);
if (!directory) {
  throw new Error('usage: seed-bundle.ts <directory>');
}

const { statements, objects } = newSample();

await rm(directory, { recursive: true, force: true });
await mkdir(directory, { recursive: true });
await writeFile(path.join(directory, 'seed.sql'), `${statements.join('\n')}\n`);
for (const { key, body } of objects) {
  const file = path.join(directory, 'objects', key);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, body);
}
