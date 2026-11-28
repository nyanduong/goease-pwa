import { Pool } from 'pg';
import { log } from './logger.js';

export function createDatabasePool(connectionString: string) {
  const pool = new Pool({
    connectionString,
    connectionTimeoutMillis: 1500,
    query_timeout: 1500,
  });
  pool.on('error', () => log('error', 'database.idle_connection_failed'));
  return pool;
}
