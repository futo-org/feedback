import { env } from 'cloudflare:workers';
import { replayMigrations } from './migrations.js';

await replayMigrations(env.DB);
