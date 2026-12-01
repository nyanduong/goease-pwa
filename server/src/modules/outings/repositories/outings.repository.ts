import { randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import type {
  OutingListQuery,
  OutingWrite,
  OutingShare,
} from '@goease/contracts';
import type {
  OutingActor,
  OutingAuditAction,
  OutingRecord,
  PublicShareRecord,
  ShareSnapshot,
} from '../types/outings.types.js';

const outingProjection = `jsonb_build_object(
  'id',o.id,'title',o.title,'proposedTime',o.proposed_time,'status',o.status,
  'version',o.version,'creationKey',o.creation_key,'creationHash',o.creation_hash,
  'deletedAt',o.deleted_at,'createdAt',o.created_at,'updatedAt',o.updated_at,
  'items',COALESCE((SELECT jsonb_agg(jsonb_build_object('catalogItemId',i.catalog_item_id,'note',i.note) ORDER BY i.position)
    FROM outing_item i WHERE i.outing_id=o.id),'[]'::jsonb))`;
const shareProjection = `jsonb_build_object(
  'id',s.id,'outingVersion',s.outing_version,'createdAt',s.created_at,
  'expiresAt',s.expires_at,'revokedAt',s.revoked_at,
  'status',CASE WHEN s.mode='live' AND s.expires_at<=s.revoked_at THEN 'expired'
    WHEN s.revoked_at IS NOT NULL THEN 'revoked' WHEN s.expires_at<=clock_timestamp() THEN 'expired' ELSE 'active' END)`;

export class OutingsRepository {
  constructor(
    private pool: Pool,
    private client?: PoolClient,
  ) {}
  private get db() {
    return this.client ?? this.pool;
  }
  async transaction<T>(
    work: (repo: OutingsRepository) => Promise<T>,
    readOnly = false,
  ): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query(
        readOnly ? 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY' : 'BEGIN',
      );
      const result = await work(new OutingsRepository(this.pool, client));
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }
  async get(owner: string, id: string): Promise<OutingRecord | null> {
    const result = await this.db.query(
      `SELECT ${outingProjection} AS outing FROM outing o WHERE o.id=$1 AND o.owner_id=$2`,
      [id, owner],
    );
    return result.rows[0]?.outing ?? null;
  }
  async byCreationKey(
    owner: string,
    key: string,
  ): Promise<OutingRecord | null> {
    const result = await this.db.query(
      `SELECT ${outingProjection} AS outing FROM outing o WHERE o.creation_key=$1 AND o.owner_id=$2`,
      [key, owner],
    );
    return result.rows[0]?.outing ?? null;
  }
  async lock(owner: string, id: string) {
    return (
      (
        await this.db.query(
          'SELECT id FROM outing WHERE id=$1 AND owner_id=$2 FOR UPDATE',
          [id, owner],
        )
      ).rowCount === 1
    );
  }
  async list(owner: string, query: OutingListQuery) {
    const values = [owner, query.status ?? null];
    const where =
      'owner_id=$1 AND deleted_at IS NULL AND ($2::text IS NULL OR status=$2)';
    const total = Number(
      (
        await this.db.query(
          `SELECT count(*) FROM outing WHERE ${where}`,
          values,
        )
      ).rows[0].count,
    );
    const result = await this.db.query(
      `SELECT ${outingProjection} AS outing FROM outing o WHERE ${where} ORDER BY updated_at DESC,id DESC LIMIT $3 OFFSET $4`,
      [...values, query.pageSize, (query.page - 1) * query.pageSize],
    );
    return {
      items: result.rows.map((row) => row.outing as OutingRecord),
      total,
    };
  }
  async insert(owner: string, key: string, hash: string, input: OutingWrite) {
    const id = randomUUID();
    const result = await this.db.query(
      `INSERT INTO outing(id,owner_id,creation_key,creation_hash,title,proposed_time,status)
      VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(owner_id,creation_key) DO NOTHING RETURNING id`,
      [id, owner, key, hash, input.title, input.proposedTime, input.status],
    );
    return result.rowCount ? id : null;
  }
  async replaceItems(id: string, input: OutingWrite) {
    await this.db.query('DELETE FROM outing_item WHERE outing_id=$1', [id]);
    for (const [index, item] of input.items.entries())
      await this.db.query(
        'INSERT INTO outing_item(outing_id,catalog_item_id,position,note) VALUES ($1,$2,$3,$4)',
        [id, item.catalogItemId, index + 1, item.note],
      );
  }
  async update(id: string, input: OutingWrite) {
    await this.db.query(
      'UPDATE outing SET title=$2,proposed_time=$3,status=$4,version=version+1,updated_at=clock_timestamp() WHERE id=$1',
      [id, input.title, input.proposedTime, input.status],
    );
  }
  async remove(id: string) {
    await this.db.query(
      'UPDATE outing SET deleted_at=clock_timestamp(),updated_at=clock_timestamp(),version=version+1 WHERE id=$1',
      [id],
    );
    await this.db.query(
      'UPDATE share_link SET revoked_at=COALESCE(revoked_at,clock_timestamp()) WHERE outing_id=$1',
      [id],
    );
  }
  async audit(
    id: string,
    actor: OutingActor,
    action: OutingAuditAction,
    reason: string,
    shareId: string | null = null,
  ) {
    await this.db.query(
      `INSERT INTO outing_audit(outing_id,actor_id,request_id,action,version,share_link_id,reason)
      SELECT id,$2,$3,$4,version,$5,$6 FROM outing WHERE id=$1`,
      [id, actor.id, actor.requestId, action, shareId, reason],
    );
  }
  async createShare(
    outingId: string,
    version: number,
    hash: string,
    expiresAt: string,
    snapshot: ShareSnapshot,
  ) {
    const id = randomUUID();
    await this.db.query(
      'INSERT INTO share_link(id,outing_id,outing_version,token_hash,expires_at,public_projection) VALUES ($1,$2,$3,$4,$5,$6::jsonb)',
      [id, outingId, version, hash, expiresAt, JSON.stringify(snapshot)],
    );
    return (await this.share(outingId, id))!;
  }
  async share(outingId: string, id: string): Promise<OutingShare | null> {
    const result = await this.db.query(
      `SELECT ${shareProjection} AS share FROM share_link s WHERE s.id=$1 AND s.outing_id=$2`,
      [id, outingId],
    );
    return result.rows[0]?.share ?? null;
  }
  async listShares(id: string, page: number, pageSize: number) {
    const total = Number(
      (
        await this.db.query(
          'SELECT count(*) FROM share_link WHERE outing_id=$1',
          [id],
        )
      ).rows[0].count,
    );
    const result = await this.db.query(
      `SELECT ${shareProjection} AS share FROM share_link s WHERE outing_id=$1 ORDER BY created_at DESC,id DESC LIMIT $2 OFFSET $3`,
      [id, pageSize, (page - 1) * pageSize],
    );
    return { items: result.rows.map((row) => row.share as OutingShare), total };
  }
  async revokeShare(outingId: string, id: string) {
    await this.db.query(
      'UPDATE share_link SET revoked_at=COALESCE(revoked_at,clock_timestamp()) WHERE id=$1 AND outing_id=$2',
      [id, outingId],
    );
  }
  async invitationSlot(
    outingId: string,
  ): Promise<{ share: OutingShare; hash: string } | null> {
    const result = await this.db.query(
      `SELECT ${shareProjection} AS share, token_hash AS hash FROM share_link s
       WHERE outing_id=$1 AND mode='live' AND revoked_at IS NULL`,
      [outingId],
    );
    return result.rows[0] ?? null;
  }
  async insertInvitation(
    outingId: string,
    shareId: string,
    hash: string,
    version: number,
    expiresAt?: string,
  ) {
    const result = await this.db.query(
      `INSERT INTO share_link AS s(id,outing_id,token_hash,outing_version,mode,expires_at)
       SELECT $1,$2,$3,$4,'live',COALESCE($5::timestamptz,clock_timestamp()+interval '168 hours')
       WHERE $5::timestamptz IS NULL OR $5>clock_timestamp() RETURNING ${shareProjection} AS share`,
      [shareId, outingId, hash, version, expiresAt],
    );
    return (result.rows[0]?.share ?? null) as OutingShare | null;
  }
  async changeInvitationExpiry(
    outingId: string,
    shareId: string,
    expiresAt: string,
  ) {
    const result = await this.db.query(
      `UPDATE share_link AS s SET expires_at=$3 WHERE outing_id=$1 AND id=$2 AND mode='live'
       AND revoked_at IS NULL AND expires_at>clock_timestamp() AND $3::timestamptz>clock_timestamp()
       RETURNING ${shareProjection} AS share`,
      [outingId, shareId, expiresAt],
    );
    return (result.rows[0]?.share ?? null) as OutingShare | null;
  }
  async publicShare(hash: string): Promise<PublicShareRecord | null> {
    const result = await this.db.query(
      `SELECT jsonb_build_object('createdAt',s.created_at,'expiresAt',s.expires_at,'mode',s.mode)
      || CASE WHEN s.mode='snapshot' THEN jsonb_build_object('snapshot',s.public_projection)
      ELSE jsonb_build_object('title',o.title,'proposedTime',o.proposed_time,'updatedAt',o.updated_at,
        'version',o.version,'selection',ARRAY(SELECT i.catalog_item_id FROM outing_item i
          WHERE i.outing_id=o.id ORDER BY i.position)) END AS share
      FROM share_link s JOIN outing o ON o.id=s.outing_id
      WHERE token_hash=$1 AND s.revoked_at IS NULL AND s.expires_at>clock_timestamp() AND o.deleted_at IS NULL
        AND (s.mode='snapshot' OR o.status='ready')`,
      [hash],
    );
    return result.rows[0]?.share ?? null;
  }
}
