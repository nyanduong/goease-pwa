import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { hashSecret } from '../../src/modules/identity/security/identity.crypto.js';
export const fixturePassword = 'GoEase-W3-Test';
export const fixtureEmail = (role: string) => `w3-${role}@example.test`;
// Only called on a test-owned schema. Never create identities in the normal application.
export async function seedRewardFixture(pool: Pool) {
  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    const location = (
      await db.query('SELECT current_database() db,current_schema() schema')
    ).rows[0];
    if (
      !location.db.endsWith('_test') ||
      !/^(test_[a-f0-9]{32}|w3_preview_v1)$/.test(location.schema)
    )
      throw new Error('W3 fixture requires its own test schema.');
    await db.query('SELECT pg_advisory_xact_lock(5070301)');
    if (
      (
        await db.query('SELECT 1 FROM user_account WHERE email=$1', [
          fixtureEmail('admin'),
        ])
      ).rowCount
    ) {
      await db.query('COMMIT');
      return;
    }
    const hash = await hashSecret(fixturePassword);
    const ids: Record<string, string> = {};
    for (const role of [
      'admin',
      'manager',
      'staff',
      'staff2',
      'traveler',
      'other',
      'outside',
    ]) {
      const id = randomUUID();
      ids[role] = id;
      await db.query(
        `INSERT INTO user_account(id,email,password_hash,role,verified_at) VALUES($1,$2,$3,$4,now())`,
        [
          id,
          fixtureEmail(role),
          hash,
          role === 'admin' ? 'local_admin' : 'traveler',
        ],
      );
    }
    const partner = (
      await db.query(
        "INSERT INTO reward_partner(name,quota,verified_by) VALUES('Xưởng Gốm Bờ Sông (mẫu)',50,$1) RETURNING id",
        [ids.admin],
      )
    ).rows[0].id;
    for (const [venue, roles] of [
      ['Quầy Ninh Kiều', ['manager', 'staff', 'staff2']],
      ['Quầy Cái Răng', ['outside']],
    ] as const) {
      const venueId = (
        await db.query(
          'INSERT INTO reward_venue(partner_id,name) VALUES($1,$2) RETURNING id',
          [partner, venue],
        )
      ).rows[0].id;
      for (const role of roles)
        await db.query(
          "INSERT INTO reward_assignment(venue_id,email,role,status,account_id,invited_by) VALUES($1,$2,$3,'active',$4,$5)",
          [
            venueId,
            fixtureEmail(role),
            role === 'manager' ? 'manager' : 'staff',
            ids[role],
            ids.admin,
          ],
        );
      if (venue === 'Quầy Ninh Kiều') {
        for (const [title, status] of [
          ['Trải nghiệm làm gốm', 'live'],
          ['Vẽ màu trên gốm', 'pending'],
        ]) {
          await db.query(
            `INSERT INTO reward_offer(venue_id,family_id,version,title,benefit,conditions,sponsor,quota,starts_at,ends_at,status)
 VALUES ($1,$2,1,$3,'Giảm 20.000 đồng','Áp dụng cho một buổi tại quầy Ninh Kiều.','Đối tác mẫu',20,now()-interval '1 day',now()+interval '30 days',$4)`,
            [venueId, randomUUID(), title, status],
          );
        }
      }
    }
    await db.query('COMMIT');
  } catch (e) {
    await db.query('ROLLBACK');
    throw e;
  } finally {
    db.release();
  }
}
