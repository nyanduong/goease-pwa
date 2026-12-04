import type { PoolClient } from 'pg';
import type { RewardActor } from '../rules/rewards.rules.js';
export function partnerQueries(db: PoolClient) {
  const assignments = `SELECT a.id,a.venue_id AS "venueId",v.name venue,p.name partner,a.email,a.role,a.status
 FROM reward_assignment a JOIN reward_venue v ON v.id=a.venue_id JOIN reward_partner p ON p.id=v.partner_id`;
  return {
    async createPartner(
      name: string,
      quota: number,
      admin: string,
      venue: string,
    ) {
      const result = await db.query(
        `WITH p AS (INSERT INTO reward_partner(name,quota,verified_by) VALUES($1,$2,$3) RETURNING id)
 INSERT INTO reward_venue(name,partner_id) SELECT $4,id FROM p RETURNING id`,
        [name, quota, admin, venue],
      );
      return result.rows[0].id as string;
    },
    async invite(
      venue: string,
      email: string,
      role: 'manager' | 'staff',
      inviter: string,
    ) {
      const res = await db.query(
        `INSERT INTO reward_assignment(venue_id,email,role,invited_by) VALUES($1,$2,$3,$4)
 ON CONFLICT(venue_id,email) WHERE status<>'disabled' DO NOTHING RETURNING id`,
        [venue, email, role, inviter],
      );
      return res.rows[0]?.id as string | undefined;
    },
    async accept(id: string, actor: RewardActor) {
      return (
        await db.query(
          `UPDATE reward_assignment SET status='active',account_id=$2 WHERE id=$1 AND email=$3 AND status='invited' RETURNING id`,
          [id, actor.id, actor.email],
        )
      ).rowCount;
    },
    async scope(id: string, venue: string, role: 'manager' | 'staff') {
      const res = await db.query(
        `SELECT id FROM reward_assignment WHERE venue_id=$1 AND account_id=$2 AND role=$3 AND status='active' FOR UPDATE`,
        [venue, id, role],
      );
      return res.rows[0]?.id as string | undefined;
    },
    async assignment(id: string) {
      return (
        await db.query(
          'SELECT venue_id,role FROM reward_assignment WHERE id=$1',
          [id],
        )
      ).rows[0];
    },
    async disable(id: string) {
      await db.query(
        "UPDATE reward_assignment SET status='disabled' WHERE id=$1",
        [id],
      );
    },
    async team(actor: RewardActor) {
      const partners =
        actor.role === 'local_admin'
          ? (
              await db.query(`SELECT v.id "venueId",p.name partner,v.name venue,p.quota,m.email "managerEmail",
 COALESCE(m.status='active',false) "managerActive" FROM reward_partner p JOIN reward_venue v ON v.partner_id=p.id
 LEFT JOIN reward_assignment m ON m.venue_id=v.id AND m.role='manager' AND m.status<>'disabled' ORDER BY p.verified_at DESC,v.name`)
            ).rows
          : [];
      const mine = await db.query(
        assignments +
          " WHERE a.account_id=$1 AND a.status='active' ORDER BY p.name,v.name",
        [actor.id],
      );
      const invitations = await db.query(
        assignments +
          " WHERE a.email=$1 AND a.status='invited' ORDER BY p.name,v.name",
        [actor.email],
      );
      const staff = await db.query(
        assignments +
          ` WHERE a.role='staff' AND a.status<>'disabled' AND EXISTS (SELECT 1 FROM reward_assignment m WHERE m.venue_id=a.venue_id AND m.account_id=$1 AND m.role='manager' AND m.status='active') ORDER BY a.email`,
        [actor.id],
      );
      return {
        partners,
        assignments: mine.rows,
        invitations: invitations.rows,
        staff: staff.rows,
      };
    },
    async history(actor: string) {
      return (
        await db.query(
          `SELECT v.id "venueId",v.name venue,a.email,r.outcome,r.at FROM reward_attempt r JOIN reward_assignment a ON a.id=r.assignment_id JOIN reward_venue v ON v.id=a.venue_id
 WHERE EXISTS(SELECT 1 FROM reward_assignment m WHERE m.account_id=$1 AND m.venue_id=v.id AND m.status='active' AND (m.role='manager' OR m.id=a.id)) ORDER BY r.at DESC LIMIT 100`,
          [actor],
        )
      ).rows;
    },
    async audit(
      actor: RewardActor,
      target: string,
      action: string,
      reason: string,
    ) {
      await db.query(
        'INSERT INTO reward_audit(actor_id,request_id,target_id,action,reason) VALUES($1,$2,$3,$4,$5)',
        [actor.id, actor.requestId, target, action, reason],
      );
    },
  };
}
