import type { Pool } from 'pg';
import { partnerQueries } from './partner.repository.js';
import { offerQueries } from './offer.repository.js';
import { redemptionQueries } from './redemption.repository.js';
type Queries = ReturnType<typeof partnerQueries> &
  ReturnType<typeof offerQueries> &
  ReturnType<typeof redemptionQueries>;
export function rewardsRepository(pool: Pool) {
  return async function transaction<T>(work: (queries: Queries) => Promise<T>) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const result = await work({
        ...partnerQueries(client),
        ...offerQueries(client),
        ...redemptionQueries(client),
      });
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  };
}
