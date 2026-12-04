import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import type { OfferProposal } from '@goease/contracts';
import type { RewardActor } from '../rules/rewards.rules.js';
const offerFields = `SELECT o.id,o.venue_id AS "venueId",p.name partner,v.name venue,o.title,o.benefit,o.conditions,o.sponsor,o.quota,o.version,
 o.starts_at AS "startsAt",o.ends_at AS "endsAt",o.status,
 usage.claimed, GREATEST(0,LEAST(o.quota-usage.claimed,p.quota-usage.merchant)) remaining
 FROM reward_offer o JOIN reward_venue v ON v.id=o.venue_id JOIN reward_partner p ON p.id=v.partner_id
 CROSS JOIN LATERAL (SELECT count(*)::int merchant,count(*) FILTER(WHERE x.family_id=o.family_id)::int claimed
 FROM reward_voucher x JOIN reward_offer term ON term.id=x.offer_id JOIN reward_venue loc ON loc.id=term.venue_id WHERE loc.partner_id=p.id) usage`;
export function offerQueries(db: PoolClient) {
  return {
    async offers(actor?: RewardActor) {
      const publicFilter =
        "o.status='live' AND o.starts_at<=clock_timestamp() AND clock_timestamp()<o.ends_at";
      const scope =
        actor?.role === 'local_admin'
          ? 'TRUE'
          : actor
            ? `EXISTS(SELECT 1 FROM reward_assignment a WHERE a.venue_id=v.id AND a.account_id=$1 AND a.role='manager' AND a.status='active')`
            : publicFilter;
      return (
        await db.query(
          offerFields +
            ' WHERE ' +
            scope +
            ' ORDER BY o.ends_at DESC,o.version DESC,o.title',
          actor && actor.role !== 'local_admin' ? [actor.id] : [],
        )
      ).rows;
    },
    async lockOffer(id: string) {
      // A merchant-wide lock serializes issuance under both venue-offer and merchant limits.
      const res = await db.query(
        `SELECT p.id partner_id,p.quota partner_quota FROM reward_offer o JOIN reward_venue v ON v.id=o.venue_id JOIN reward_partner p ON p.id=v.partner_id WHERE o.id=$1 FOR UPDATE OF p`,
        [id],
      );
      if (!res.rowCount) return undefined;
      // Read again after acquiring the partner lock to see any intervening publication.
      return (
        await db.query(
          `SELECT o.*, $2::uuid partner_id,$3::int partner_quota, clock_timestamp()>=starts_at AND clock_timestamp()<ends_at active FROM reward_offer o WHERE id=$1`,
          [id, res.rows[0].partner_id, res.rows[0].partner_quota],
        )
      ).rows[0];
    },
    async latest(family: string) {
      return (
        await db.query(
          'SELECT id,version FROM reward_offer WHERE family_id=$1 ORDER BY version DESC LIMIT 1',
          [family],
        )
      ).rows[0];
    },
    async propose(input: OfferProposal, family = randomUUID(), version = 1) {
      return (
        await db.query(
          `INSERT INTO reward_offer(venue_id,family_id,version,title,benefit,conditions,sponsor,quota,starts_at,ends_at)
 VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`,
          [
            input.venueId,
            family,
            version,
            input.title,
            input.benefit,
            input.conditions,
            input.sponsor,
            input.quota,
            input.startsAt,
            input.endsAt,
          ],
        )
      ).rows[0].id as string;
    },
    async retireOthers(family: string, id: string) {
      await db.query(
        "UPDATE reward_offer SET status='superseded' WHERE family_id=$1 AND id<>$2 AND status<>'superseded'",
        [family, id],
      );
    },
    async status(id: string, status: 'live' | 'paused') {
      await db.query('UPDATE reward_offer SET status=$2 WHERE id=$1', [
        id,
        status,
      ]);
    },
    async usage(family: string, partner: string) {
      return (
        await db.query(
          `SELECT count(*)::int merchant,count(*) FILTER(WHERE o.family_id=$2)::int offer FROM reward_voucher x JOIN reward_offer o ON o.id=x.offer_id JOIN reward_venue v ON v.id=o.venue_id WHERE v.partner_id=$1`,
          [partner, family],
        )
      ).rows[0];
    },
    async issue(owner: string, offer: string, family: string, code: string) {
      await db.query(
        'INSERT INTO reward_voucher(owner_id,offer_id,family_id,code) VALUES($1,$2,$3,$4)',
        [owner, offer, family, code],
      );
    },
    async wallet(owner: string, family?: string) {
      return (
        await db.query(
          `SELECT x.code,o.title,v.name venue,o.benefit,o.conditions,o.ends_at AS "endsAt",
 CASE WHEN EXISTS (SELECT 1 FROM reward_attempt a WHERE a.voucher_id=x.id AND a.outcome='redeemed') THEN 'redeemed'
 WHEN x.voided_at IS NOT NULL THEN 'void' WHEN o.ends_at<=clock_timestamp() THEN 'expired' ELSE 'issued' END status
 FROM reward_voucher x JOIN reward_offer o ON o.id=x.offer_id JOIN reward_venue v ON v.id=o.venue_id
 WHERE x.owner_id=$1 AND ($2::uuid IS NULL OR x.family_id=$2) ORDER BY x.issued_at DESC`,
          [owner, family ?? null],
        )
      ).rows;
    },
  };
}
