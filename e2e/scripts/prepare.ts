import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import ts from 'typescript';
import { Constants } from '../src/constants.ts';

const serverDir = path.resolve(import.meta.dirname, '../../server');
const workDir = path.resolve(import.meta.dirname, '../.wrangler');

const source = path.join(serverDir, 'wrangler.jsonc');
const { config, error } = ts.parseConfigFileTextToJson(source, await readFile(source, 'utf8'));
if (error) {
  throw new Error(ts.flattenDiagnosticMessageText(error.messageText, '\n'));
}

const fromServer = (file: string) => path.resolve(serverDir, file);

config.main = fromServer(config.main);
config.assets.directory = fromServer(config.assets.directory);
for (const database of config.d1_databases) {
  database.migrations_dir = fromServer(database.migrations_dir);
}

for (const limiter of config.ratelimits) {
  limiter.simple.limit = Constants.Worker.RateLimit;
}

await rm(workDir, { recursive: true, force: true });
await mkdir(workDir, { recursive: true });
await writeFile(path.join(workDir, 'wrangler.json'), JSON.stringify(config, null, 2));
