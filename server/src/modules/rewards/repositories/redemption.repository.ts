import type { PoolClient } from 'pg';
import type { RedeemResult } from '@goease/contracts';
export function redemptionQueries(db: PoolClient) {
  return {
    async lookup(code: string, venue: string) {
      const row = (
        await db.query(
          `SELECT x.id,o.title,o.benefit,v.name venue,x.voided_at FROM reward_voucher x JOIN reward_offer o ON o.id=x.offer_id JOIN reward_venue v ON v.id=o.venue_id WHERE x.code=$1 AND v.id=$2 FOR UPDATE OF x`,
          [code, venue],
        )
      ).rows[0];
      if (!row) return null;
      const state = (
        await db.query(
          `SELECT EXISTS(SELECT 1 FROM reward_attempt WHERE voucher_id=$1 AND outcome='redeemed') used,
 o.ends_at<=clock_timestamp() expired FROM reward_voucher x JOIN reward_offer o ON o.id=x.offer_id WHERE x.id=$1`,
          [row.id],
        )
      ).rows[0];
      return { ...row, ...state };
    },
    async receipt(assignment: string, key: string) {
      return (
        await db.query(
          'SELECT outcome,at,code_digest FROM reward_attempt WHERE assignment_id=$1 AND operation_id=$2',
          [assignment, key],
        )
      ).rows[0];
    },
    async attempt(
      assignment: string,
      key: string,
      digest: string,
      voucher: string | null,
      outcome: RedeemResult['outcome'],
    ) {
      return (
        await db.query(
          'INSERT INTO reward_attempt(assignment_id,operation_id,code_digest,voucher_id,outcome) VALUES($1,$2,$3,$4,$5) RETURNING outcome,at',
          [assignment, key, digest, voucher, outcome],
        )
      ).rows[0];
    },
  };
}
