import { randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import {
  adminCatalogItemSchema,
  type AdminCatalogQuery,
  type CatalogWrite,
  type SourceEvidenceWrite,
} from '@goease/contracts';
import { discoveryWindow } from '../rules/discovery.rules.js';

const projection = `jsonb_build_object(
 'id',c.id,'kind',c.kind,'slug',c.slug,'title',c.title,'summary',c.summary,'description',c.description,
 'areaCode',c.area_code,'address',c.address,
 'categoryCodes',COALESCE((SELECT jsonb_agg(category_code ORDER BY category_code) FROM catalog_category WHERE catalog_item_id=c.id),'[]'),
 'audienceCodes',COALESCE((SELECT jsonb_agg(audience_code ORDER BY audience_code) FROM catalog_audience WHERE catalog_item_id=c.id),'[]'),
 'location',CASE WHEN c.point IS NULL THEN NULL ELSE jsonb_build_object('latitude',public.ST_Y(c.point),'longitude',public.ST_X(c.point)) END,
 'price',jsonb_build_object('status',c.price_status,'min',c.price_min,'max',c.price_max,'currency',c.currency,'note',c.price_note),
 'schedule',jsonb_build_object('status',c.schedule_status,'summary',c.schedule_summary,'windows',COALESCE((SELECT jsonb_agg(jsonb_build_object('weekday',weekday,'opensMinute',opens_minute,'closesMinute',closes_minute) ORDER BY weekday,opens_minute) FROM catalog_schedule WHERE catalog_item_id=c.id),'[]')),
 'website',c.website,'phone',c.phone,
 'images',COALESCE((SELECT jsonb_agg(jsonb_build_object('url',url,'alt',alt,'attribution',attribution,'license',license,'licenseUrl',license_url,'sourceId',source_id) ORDER BY position) FROM catalog_image WHERE catalog_item_id=c.id),'[]'),
 'place',CASE WHEN p.catalog_item_id IS NULL THEN NULL ELSE jsonb_build_object('accessInformation',p.access_information) END,
 'experience',CASE WHEN x.catalog_item_id IS NULL THEN NULL ELSE jsonb_build_object('placeId',x.place_id,'conditions',x.conditions,'organizer',x.organizer) END,
 'event',CASE WHEN e.catalog_item_id IS NULL THEN NULL ELSE jsonb_build_object('placeId',e.place_id,'experienceId',e.experience_id,'startsAt',e.starts_at,'endsAt',e.ends_at,'timeZone',e.time_zone,'status',e.occurrence_status,'conditions',e.conditions,'organizer',e.organizer) END,
 'publication',c.publication_status,'verification',c.verification_status,'version',c.version,'contentRevision',c.content_revision,
 'locationVerified',c.location_verified,'scheduleVerified',c.schedule_verified,'updatedAt',c.updated_at,'verifiedAt',c.verified_at,
 'eventState',CASE WHEN e.catalog_item_id IS NULL THEN NULL WHEN e.occurrence_status='cancelled' THEN 'cancelled' WHEN e.ends_at<=now() THEN 'expired' WHEN e.starts_at<=now() THEN 'ongoing' ELSE 'upcoming' END,
 'directionsUrl',NULL,'distanceMeters',NULL,
 'sources',COALESCE((SELECT jsonb_agg(jsonb_build_object('id',s.id,'label',s.label,'url',s.url,'rights',s.rights_status,'rightsBasis',s.rights_basis,'observedAt',s.observed_at,'scopes',s.scopes,'outcome',s.outcome,'reviewNote',s.review_note,'reviewedRevision',s.reviewed_revision) ORDER BY s.id) FROM source_evidence s WHERE s.catalog_item_id=c.id),'[]')
)`;
const joins =
  'FROM catalog_item c LEFT JOIN place p ON p.catalog_item_id=c.id LEFT JOIN experience x ON x.catalog_item_id=c.id LEFT JOIN event_occurrence e ON e.catalog_item_id=c.id';

export class DiscoveryRepository {
  constructor(
    private pool: Pool,
    private client?: PoolClient,
  ) {}
  private get db() {
    return this.client ?? this.pool;
  }
  async transaction<T>(
    work: (repo: DiscoveryRepository) => Promise<T>,
    readOnly = false,
  ): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query(
        readOnly ? 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY' : 'BEGIN',
      );
      const result = await work(new DiscoveryRepository(this.pool, client));
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }
  async metadata() {
    const [areas, categories, audiences] = await Promise.all([
      this.db.query(
        'SELECT code,name,time_zone AS "timeZone" FROM geographic_area ORDER BY code',
      ),
      this.db.query('SELECT code,name FROM discovery_category ORDER BY code'),
      this.db.query('SELECT code,name FROM discovery_audience ORDER BY code'),
    ]);
    return {
      areas: areas.rows,
      categories: categories.rows,
      audiences: audiences.rows,
    };
  }
  async lock(id: string) {
    return (
      (
        await this.db.query(
          'SELECT id FROM catalog_item WHERE id=$1 FOR UPDATE',
          [id],
        )
      ).rowCount === 1
    );
  }
  async get(id: string, publicOnly = false) {
    const result = await this.db.query(
      `SELECT ${projection} AS item ${joins} WHERE c.id=$1 ${publicOnly ? "AND c.publication_status='published'" : ''}`,
      [id],
    );
    return result.rowCount
      ? adminCatalogItemSchema.parse(result.rows[0].item)
      : null;
  }
  async publishedIds(ids: string[]) {
    return (
      await this.db.query(
        "SELECT id FROM catalog_item WHERE id=ANY($1::uuid[]) AND publication_status='published'",
        [ids],
      )
    ).rows.map((r) => String(r.id));
  }
  async publicItems(ids: string[]) {
    const result = await this.db.query(
      `SELECT ${projection} AS item ${joins} WHERE c.id=ANY($1::uuid[]) AND c.publication_status='published'`,
      [ids],
    );
    return result.rows.map((row) => adminCatalogItemSchema.parse(row.item));
  }
  async list(query: AdminCatalogQuery, admin = false, mapOnly = false) {
    const params: unknown[] = [];
    const bind = (value: unknown) => {
      params.push(value);
      return '$' + params.length;
    };
    const where: string[] = [];
    if (!admin) where.push("c.publication_status='published'");
    if (mapOnly) where.push('c.location_verified');
    if (admin && query.publication)
      where.push(`c.publication_status=${bind(query.publication)}`);
    if (admin && query.verification)
      where.push(`c.verification_status=${bind(query.verification)}`);
    if (query.area) where.push(`c.area_code=${bind(query.area)}`);
    if (query.kind) where.push(`c.kind=${bind(query.kind)}`);
    if (query.q) {
      const q = bind(query.q);
      where.push(
        `(to_tsvector('simple',c.title || ' ' || c.summary || ' ' || c.description) @@ plainto_tsquery('simple',${q}) OR strpos(lower(c.title),lower(${q}))>0)`,
      );
    }
    if (query.category)
      where.push(
        `EXISTS(SELECT 1 FROM catalog_category cc WHERE cc.catalog_item_id=c.id AND cc.category_code=${bind(query.category)})`,
      );
    if (query.audience)
      where.push(
        `EXISTS(SELECT 1 FROM catalog_audience ca WHERE ca.catalog_item_id=c.id AND ca.audience_code=${bind(query.audience)})`,
      );
    if (query.cost) where.push(`c.price_status=${bind(query.cost)}`);
    if (query.minPrice !== undefined)
      where.push(
        `c.price_status<>'unknown' AND c.price_max>=${bind(query.minPrice)}`,
      );
    if (query.maxPrice !== undefined)
      where.push(
        `c.price_status<>'unknown' AND c.price_min<=${bind(query.maxPrice)}`,
      );
    if (query.eventState === 'upcoming')
      where.push(
        "(c.kind<>'event' OR (e.ends_at>now() AND e.occurrence_status='scheduled'))",
      );
    if (query.eventState === 'past')
      where.push("c.kind='event' AND e.ends_at<=now()");
    let distance = 'NULL::double precision';
    if (query.latitude !== undefined && query.longitude !== undefined) {
      const point = `public.ST_SetSRID(public.ST_MakePoint(${bind(query.longitude)},${bind(query.latitude)}),4326)::public.geography`;
      distance = `CASE WHEN c.location_verified THEN public.ST_Distance(c.point::public.geography,${point}) ELSE NULL END`;
      if (query.radiusMeters !== undefined)
        where.push(
          `c.location_verified AND public.ST_DWithin(c.point::public.geography,${point},${bind(query.radiusMeters)})`,
        );
      if (query.sort === 'distance') where.push('c.location_verified');
    }
    if (query.bbox) {
      const [w, s, e, n] = query.bbox.map(bind);
      where.push(
        `c.location_verified AND public.ST_Intersects(c.point,public.ST_MakeEnvelope(${w},${s},${e},${n},4326))`,
      );
    }
    const window = discoveryWindow(query);
    if (window) {
      const from = bind(window.from),
        to = bind(window.to);
      where.push(`c.schedule_verified AND ((c.kind='event' AND e.occurrence_status='scheduled' AND e.starts_at<${to}::timestamptz AND e.ends_at>${from}::timestamptz) OR
        (c.kind<>'event' AND EXISTS(SELECT 1 FROM catalog_schedule w,
          generate_series((${from}::timestamptz AT TIME ZONE 'Asia/Ho_Chi_Minh')::date::timestamp,(${to}::timestamptz AT TIME ZONE 'Asia/Ho_Chi_Minh')::date::timestamp,interval '1 day') d
          WHERE w.catalog_item_id=c.id AND w.weekday=extract(isodow FROM d)
          AND (d+w.opens_minute*interval '1 minute') AT TIME ZONE 'Asia/Ho_Chi_Minh'<${to}::timestamptz
          AND (d+w.closes_minute*interval '1 minute') AT TIME ZONE 'Asia/Ho_Chi_Minh'>${from}::timestamptz)))`);
    }
    const filter = where.length ? 'WHERE ' + where.join(' AND ') : '';
    // Use the same parameters (including distance operands) for count and rows.
    const count = await this.db.query(
      `SELECT count(*)::int AS total FROM (SELECT ${distance} AS distance ${joins} ${filter}) matched`,
      params,
    );
    const order = {
      recent: 'c.updated_at DESC,c.id',
      title: 'c.title,c.id',
      price_asc: 'c.price_min ASC NULLS LAST,c.id',
      soonest: 'e.starts_at ASC NULLS LAST,c.id',
      distance: 'distance ASC NULLS LAST,c.id',
    }[query.sort];
    const limit = bind(query.pageSize),
      offset = bind((query.page - 1) * query.pageSize);
    const result = await this.db.query(
      `SELECT ${projection} AS item,${distance} AS distance ${joins} ${filter} ORDER BY ${order} LIMIT ${limit} OFFSET ${offset}`,
      params,
    );
    return {
      items: result.rows.map((row) =>
        adminCatalogItemSchema.parse({
          ...row.item,
          distanceMeters: row.distance,
        }),
      ),
      total: Number(count.rows[0].total),
    };
  }
  async write(id: string, item: CatalogWrite, create: boolean) {
    const values = [
      id,
      item.kind,
      item.slug,
      item.title,
      item.summary,
      item.description,
      item.areaCode,
      item.address,
      item.location?.longitude ?? null,
      item.location?.latitude ?? null,
      item.price.status,
      item.price.min,
      item.price.max,
      item.price.note,
      item.schedule.status,
      item.schedule.summary,
      item.website,
      item.phone,
    ];
    const point =
      'CASE WHEN $9::double precision IS NULL THEN NULL ELSE public.ST_SetSRID(public.ST_MakePoint($9,$10),4326) END';
    if (create)
      await this.db.query(
        `INSERT INTO catalog_item(id,kind,slug,title,summary,description,area_code,address,point,price_status,price_min,price_max,price_note,schedule_status,schedule_summary,website,phone) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,${point},$11,$12,$13,$14,$15,$16,$17,$18)`,
        values,
      );
    else
      await this.db.query(
        `UPDATE catalog_item SET kind=$2,slug=$3,title=$4,summary=$5,description=$6,area_code=$7,address=$8,point=${point},price_status=$11,price_min=$12,price_max=$13,price_note=$14,schedule_status=$15,schedule_summary=$16,website=$17,phone=$18,publication_status='draft',verification_status='unverified',verified_at=NULL,location_verified=false,schedule_verified=false,version=version+1,content_revision=content_revision+1,updated_at=now() WHERE id=$1`,
        values,
      );
    if (item.place)
      await this.db.query(
        'INSERT INTO place(catalog_item_id,access_information) VALUES($1,$2) ON CONFLICT(catalog_item_id) DO UPDATE SET access_information=$2',
        [id, item.place.accessInformation],
      );
    if (item.experience)
      await this.db.query(
        'INSERT INTO experience(catalog_item_id,place_id,conditions,organizer) VALUES($1,$2,$3,$4) ON CONFLICT(catalog_item_id) DO UPDATE SET place_id=$2,conditions=$3,organizer=$4',
        [
          id,
          item.experience.placeId,
          item.experience.conditions,
          item.experience.organizer,
        ],
      );
    if (item.event) {
      const e = item.event;
      await this.db.query(
        'INSERT INTO event_occurrence(catalog_item_id,place_id,experience_id,starts_at,ends_at,time_zone,occurrence_status,conditions,organizer) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT(catalog_item_id) DO UPDATE SET place_id=$2,experience_id=$3,starts_at=$4,ends_at=$5,time_zone=$6,occurrence_status=$7,conditions=$8,organizer=$9',
        [
          id,
          e.placeId,
          e.experienceId,
          e.startsAt,
          e.endsAt,
          e.timeZone,
          e.status,
          e.conditions,
          e.organizer,
        ],
      );
    }
    for (const table of [
      'catalog_category',
      'catalog_audience',
      'catalog_schedule',
      'catalog_image',
    ])
      await this.db.query(`DELETE FROM ${table} WHERE catalog_item_id=$1`, [
        id,
      ]);
    for (const code of new Set(item.categoryCodes))
      await this.db.query('INSERT INTO catalog_category VALUES($1,$2)', [
        id,
        code,
      ]);
    for (const code of new Set(item.audienceCodes))
      await this.db.query('INSERT INTO catalog_audience VALUES($1,$2)', [
        id,
        code,
      ]);
    for (const w of item.schedule.windows)
      await this.db.query('INSERT INTO catalog_schedule VALUES($1,$2,$3,$4)', [
        id,
        w.weekday,
        w.opensMinute,
        w.closesMinute,
      ]);
    for (const [position, i] of item.images.entries())
      await this.db.query(
        'INSERT INTO catalog_image VALUES($1,$2,$3,$4,$5,$6,$7,$8)',
        [
          id,
          position,
          i.url,
          i.alt,
          i.attribution,
          i.license,
          i.licenseUrl,
          i.sourceId,
        ],
      );
  }
  async source(
    id: string,
    sourceId: string,
    source: SourceEvidenceWrite,
    revision: number,
    create: boolean,
  ) {
    const args = [
      sourceId,
      id,
      source.label,
      source.url,
      source.rights,
      source.rightsBasis,
      source.observedAt,
      [...new Set(source.scopes)],
      source.outcome,
      source.reviewNote,
      source.outcome === 'confirmed' ? revision : null,
    ];
    const result = await this.db.query(
      create
        ? 'INSERT INTO source_evidence(id,catalog_item_id,label,url,rights_status,rights_basis,observed_at,scopes,outcome,review_note,reviewed_revision) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)'
        : 'UPDATE source_evidence SET label=$3,url=$4,rights_status=$5,rights_basis=$6,observed_at=$7,scopes=$8,outcome=$9,review_note=$10,reviewed_revision=$11 WHERE id=$1 AND catalog_item_id=$2',
      args,
    );
    if (!result.rowCount) return false;
    await this.db.query(
      "UPDATE catalog_item SET publication_status='draft',verification_status='unverified',verified_at=NULL,location_verified=false,schedule_verified=false,version=version+1,updated_at=now() WHERE id=$1",
      [id],
    );
    return true;
  }
  async transition(
    id: string,
    action: 'verified' | 'published' | 'unpublished',
  ) {
    const changes = {
      verified:
        "verification_status='verified',verified_at=now(),location_verified=(point IS NOT NULL),schedule_verified=(schedule_status='weekly' OR kind='event')",
      published: "publication_status='published'",
      unpublished: "publication_status='draft'",
    }[action];
    await this.db.query(
      `UPDATE catalog_item SET ${changes},version=version+1,updated_at=now() WHERE id=$1`,
      [id],
    );
  }
  async audit(
    id: string,
    actor: { id: string | null; requestId: string },
    action: string,
    reason: string,
  ) {
    await this.db.query(
      'INSERT INTO catalog_audit(catalog_item_id,actor_id,action,item_version,reason,request_id) SELECT id,$2,$3,version,$4,$5 FROM catalog_item WHERE id=$1',
      [id, actor.id, action, reason, actor.requestId],
    );
  }
  async auditList(id: string, page: number) {
    return (
      await this.db.query(
        'SELECT id::text,catalog_item_id AS "catalogItemId",actor_id AS "actorId",request_id AS "requestId",action,item_version AS "itemVersion",reason,created_at AS "createdAt" FROM catalog_audit WHERE catalog_item_id=$1 ORDER BY id DESC LIMIT 51 OFFSET $2',
        [id, (page - 1) * 50],
      )
    ).rows;
  }
  async findSlug(slug: string) {
    return (
      await this.db.query('SELECT id FROM catalog_item WHERE slug=$1', [slug])
    ).rows[0]?.id as string | undefined;
  }
  newId() {
    return randomUUID();
  }
  async lockSeed() {
    await this.db.query('SELECT pg_advisory_xact_lock(5010503)');
  }
}
