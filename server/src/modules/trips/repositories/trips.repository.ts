import { randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import type { TripWrite } from '@goease/contracts';
import type {
  TripActor,
  TripAuditAction,
  TripGrant,
  TripRecord,
} from '../types/trips.types.js';

const currentRevision =
  'JOIN trip_revision r ON r.trip_id=t.id AND r.version=t.current_version';
const tripFields = `t.id,t.current_version AS version,to_jsonb(t.updated_at) AS "updatedAt",
  r.title,to_char(r.start_date,'YYYY-MM-DD') AS "startDate",r.days`;

export class TripsRepository {
  constructor(
    private pool: Pool,
    private client?: PoolClient,
  ) {}
  private get db() {
    return this.client ?? this.pool;
  }

  async transaction<T>(work: (repo: TripsRepository) => Promise<T>) {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const result = await work(new TripsRepository(this.pool, client));
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async list(owner: string, page: number) {
    const { rows } = await this.db.query(
      `SELECT t.id,r.title,to_char(r.start_date,'YYYY-MM-DD') AS "startDate",to_jsonb(t.updated_at) AS "updatedAt",
        jsonb_array_length(r.days) AS "dayCount"
       FROM trip t ${currentRevision} WHERE t.owner_id=$1 AND t.deleted_at IS NULL
       ORDER BY t.updated_at DESC,t.id DESC LIMIT 13 OFFSET $2`,
      [owner, (page - 1) * 12],
    );
    return { items: rows.slice(0, 12), hasNextPage: rows.length > 12 };
  }

  async owned(owner: string, id: string): Promise<TripRecord | null> {
    const { rows } = await this.db.query(
      `SELECT ${tripFields} FROM trip t ${currentRevision}
       WHERE t.id=$1 AND t.owner_id=$2 AND t.deleted_at IS NULL`,
      [id, owner],
    );
    return rows[0] ? this.readRecord(rows[0]) : null;
  }

  async lock(owner: string, id: string) {
    const result = await this.db.query(
      'SELECT 1 FROM trip WHERE id=$1 AND owner_id=$2 AND deleted_at IS NULL FOR UPDATE',
      [id, owner],
    );
    return result.rowCount === 1;
  }

  async insert(owner: string, requestId: string, hash: string) {
    const { rows } = await this.db.query<{ id: string }>(
      `INSERT INTO trip(id,owner_id,request_id,request_hash,current_version) VALUES($1,$2,$3,$4,1)
       ON CONFLICT(owner_id,request_id) DO NOTHING RETURNING id`,
      [randomUUID(), owner, requestId, hash],
    );
    return rows[0]?.id;
  }

  async receipt(owner: string, requestId: string) {
    const { rows } = await this.db.query<{
      id: string;
      requestHash: string;
      deleted: boolean;
    }>(
      'SELECT id,request_hash AS "requestHash",deleted_at IS NOT NULL AS deleted FROM trip WHERE owner_id=$1 AND request_id=$2',
      [owner, requestId],
    );
    return rows[0];
  }

  async addRevision(id: string, version: number, trip: TripWrite) {
    await this.db.query(
      'INSERT INTO trip_revision(trip_id,version,title,start_date,days) VALUES($1,$2,$3,$4,$5)',
      [id, version, trip.title, trip.startDate, JSON.stringify(trip.days)],
    );
    if (version > 1)
      await this.db.query(
        'UPDATE trip SET current_version=$2,updated_at=clock_timestamp() WHERE id=$1',
        [id, version],
      );
  }

  async markDeleted(id: string) {
    await this.db.query(
      'UPDATE trip SET deleted_at=clock_timestamp() WHERE id=$1',
      [id],
    );
  }

  async audit(
    id: string,
    actor: TripActor,
    version: number,
    action: TripAuditAction,
    shareId?: string,
  ) {
    await this.db.query(
      'INSERT INTO trip_audit(trip_id,actor_id,request_id,revision,action,share_id) VALUES($1,$2,$3,$4,$5,$6)',
      [id, actor.id, actor.requestId, version, action, shareId],
    );
  }

  async grant(id: string): Promise<TripGrant | null> {
    const { rows } = await this.db.query<TripGrant>(
      `SELECT id, token_hash AS hash,to_jsonb(expires_at) AS "expiresAt",
        expires_at>clock_timestamp() AS active
       FROM share_link WHERE trip_id=$1 AND revoked_at IS NULL`,
      [id],
    );
    return rows[0] ?? null;
  }

  async addGrant(
    tripId: string,
    version: number,
    shareId: string,
    hash: string,
  ) {
    await this.db.query(
      `INSERT INTO share_link(id,trip_id,trip_version,token_hash,expires_at,mode)
       VALUES($1,$2,$3,$4,clock_timestamp()+interval '168 hours','live')`,
      [shareId, tripId, version, hash],
    );
  }

  async changeExpiry(id: string, shareId: string, expiresAt: string) {
    const { rows } = await this.db.query<{ id: string; expiresAt: string }>(
      `UPDATE share_link SET expires_at=$3 WHERE trip_id=$1 AND id=$2
       AND revoked_at IS NULL AND expires_at>clock_timestamp() AND $3::timestamptz>clock_timestamp()
       RETURNING id,to_jsonb(expires_at) AS "expiresAt"`,
      [id, shareId, expiresAt],
    );
    return rows[0];
  }

  async revoke(id: string, shareId?: string) {
    const { rowCount } = await this.db.query(
      `UPDATE share_link SET revoked_at=clock_timestamp()
       WHERE trip_id=$1 AND revoked_at IS NULL AND ($2::uuid IS NULL OR id=$2)`,
      [id, shareId],
    );
    return Boolean(rowCount);
  }

  async publicByHash(hash: string) {
    const { rows } = await this.db.query(
      `SELECT ${tripFields},to_jsonb(s.expires_at) AS "expiresAt"
       FROM share_link s JOIN trip t ON s.trip_id=t.id ${currentRevision}
       WHERE s.token_hash=$1 AND s.revoked_at IS NULL AND s.expires_at>clock_timestamp() AND t.deleted_at IS NULL`,
      [hash],
    );
    return rows[0]
      ? { ...this.readRecord(rows[0]), expiresAt: String(rows[0].expiresAt) }
      : null;
  }

  private readRecord(row: TripRecord): TripRecord {
    return { ...row, updatedAt: new Date(row.updatedAt).toISOString() };
  }
}
