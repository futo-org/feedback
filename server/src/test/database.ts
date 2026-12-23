import { env } from 'cloudflare:workers';
import { newDatabase as openDatabase } from '../database.js';

export const newDatabase = (database: D1Database = env.DB) => openDatabase(database);
