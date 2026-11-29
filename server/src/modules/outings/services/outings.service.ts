import {
  discoveryTimeZone,
  outingCreateSchema,
  outingDeleteSchema,
  outingListQuerySchema,
  outingShareCreateSchema,
  outingShareListQuerySchema,
  outingShareRevokeSchema,
  outingShareTokenSchema,
  outingUpdateSchema,
  type CatalogItem,
  type Outing,
  type OutingWrite,
  type PublicOuting,
} from '@goease/contracts';
import type { discoveryCatalog } from '../../discovery/index.js';
import type { OutingsRepository } from '../repositories/outings.repository.js';
import {
  catalogCard,
  checkOutingVersion,
  OutingError,
  outingNotFound,
} from '../rules/outings.rules.js';
import {
  hashOutingValue,
  newShareToken,
} from '../security/share-token.security.js';
import type {
  OutingActor,
  OutingRecord,
  ShareSnapshot,
} from '../types/outings.types.js';
import {
  outingId,
  parseOutingInput,
} from '../validations/outings.validation.js';

export function outingsService(
  repository: OutingsRepository,
  catalog: ReturnType<typeof discoveryCatalog>,
) {
  async function owned(owner: string, id: string, repo = repository) {
    const record = await repo.get(owner, id);
    if (!record || record.deletedAt) outingNotFound();
    return record;
  }
  async function locked(
    actor: OutingActor,
    id: string,
    version: number,
    repo: OutingsRepository,
  ) {
    if (!(await repo.lock(actor.id, id))) outingNotFound();
    const record = await owned(actor.id, id, repo);
    checkOutingVersion(record.version, version);
    return record;
  }
  function requireAvailable(
    input: OutingWrite,
    available: CatalogItem[],
    previous?: OutingRecord,
  ) {
    const allowed = new Set(available.map((item) => item.id));
    // Preserve an existing selection even after withdrawal so the owner can
    // review/remove it without losing their other edits. Never reveal drafts.
    for (const item of previous?.items ?? []) allowed.add(item.catalogItemId);
    if (input.items.some((item) => !allowed.has(item.catalogItemId)))
      throw new OutingError(
        409,
        'CATALOG_UNAVAILABLE',
        'Một lựa chọn không còn công khai. Hãy kiểm tra lại trước khi thêm vào kèo.',
      );
  }
  function projection(record: OutingRecord, available: CatalogItem[]): Outing {
    const byId = new Map(available.map((item) => [item.id, item]));
    return {
      id: record.id,
      title: record.title,
      proposedTime: record.proposedTime,
      status: record.status,
      version: record.version,
      timeZone: discoveryTimeZone,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
      items: record.items.map((item, index) => {
        const current = byId.get(item.catalogItemId);
        return {
          ...item,
          position: index + 1,
          availability: current ? 'available' : 'unavailable',
          catalog: current ? catalogCard(current) : null,
        };
      }),
    };
  }
  async function present(record: OutingRecord) {
    return projection(
      record,
      await catalog.publicItems(record.items.map((item) => item.catalogItemId)),
    );
  }
  function replay(record: OutingRecord, hash: string) {
    if (record.creationHash !== hash)
      throw new OutingError(
        409,
        'IDEMPOTENCY_CONFLICT',
        'Lần lưu này đã dùng cho một nội dung khác. Kiểm tra kèo đã lưu trước khi tạo lần mới.',
      );
    if (record.deletedAt)
      throw new OutingError(
        410,
        'OUTING_REMOVED',
        'Kèo của lần lưu này đã được xóa khỏi danh sách.',
      );
    return { record, replayed: true };
  }
  return {
    async list(owner: string, input: unknown) {
      const query = parseOutingInput(outingListQuerySchema, input);
      const result = await repository.transaction(
        (repo) => repo.list(owner, query),
        true,
      );
      const available = await catalog.publicItems([
        ...new Set(
          result.items.flatMap((record) =>
            record.items.map((item) => item.catalogItemId),
          ),
        ),
      ]);
      return {
        items: result.items.map((record) => projection(record, available)),
        total: result.total,
        page: query.page,
        pageSize: query.pageSize,
        hasNextPage: query.page * query.pageSize < result.total,
      };
    },
    async detail(owner: string, idInput: unknown) {
      return present(await owned(owner, outingId(idInput)));
    },
    async create(input: unknown, actor: OutingActor) {
      const data = parseOutingInput(outingCreateSchema, input);
      const hash = hashOutingValue(JSON.stringify(data.outing));
      const existing = await repository.byCreationKey(
        actor.id,
        data.clientRequestId,
      );
      if (existing) {
        const result = replay(existing, hash);
        return { outing: await present(result.record), replayed: true };
      }
      // Cross-module public reads occur before the write transaction, avoiding
      // nested pool acquisition. Catalog changes are rechecked on every read.
      const available = await catalog.publicItems(
        data.outing.items.map((item) => item.catalogItemId),
      );
      const result = await repository.transaction(async (repo) => {
        const id = await repo.insert(
          actor.id,
          data.clientRequestId,
          hash,
          data.outing,
        );
        if (!id) {
          const previous = (await repo.byCreationKey(
            actor.id,
            data.clientRequestId,
          ))!;
          if (!(await repo.lock(actor.id, previous.id))) outingNotFound();
          return replay((await repo.get(actor.id, previous.id))!, hash);
        }
        requireAvailable(data.outing, available);
        await repo.replaceItems(id, data.outing);
        await repo.audit(id, actor, 'created', 'Chủ kèo lưu kèo cá nhân.');
        return { record: (await repo.get(actor.id, id))!, replayed: false };
      });
      return {
        outing: await present(result.record),
        replayed: result.replayed,
      };
    },
    async update(idInput: unknown, input: unknown, actor: OutingActor) {
      const id = outingId(idInput),
        data = parseOutingInput(outingUpdateSchema, input);
      const previous = await owned(actor.id, id);
      checkOutingVersion(previous.version, data.version);
      const available = await catalog.publicItems(
        data.outing.items.map((item) => item.catalogItemId),
      );
      const record = await repository.transaction(async (repo) => {
        const current = await locked(actor, id, data.version, repo);
        requireAvailable(data.outing, available, current);
        await repo.update(id, data.outing);
        await repo.replaceItems(id, data.outing);
        await repo.audit(
          id,
          actor,
          'updated',
          'Chủ kèo lưu chỉnh sửa theo phiên bản hiện hành.',
        );
        return (await repo.get(actor.id, id))!;
      });
      return present(record);
    },
    async remove(idInput: unknown, input: unknown, actor: OutingActor) {
      const id = outingId(idInput),
        data = parseOutingInput(outingDeleteSchema, input);
      await repository.transaction(async (repo) => {
        if (!(await repo.lock(actor.id, id))) outingNotFound();
        const record = (await repo.get(actor.id, id))!;
        if (record.deletedAt) return;
        checkOutingVersion(record.version, data.version);
        await repo.remove(id);
        await repo.audit(
          id,
          actor,
          'deleted',
          'Chủ kèo xóa khỏi danh sách và thu hồi mọi liên kết chia sẻ.',
        );
      });
      return { deleted: true as const };
    },
    async listShares(owner: string, idInput: unknown, input: unknown) {
      const id = outingId(idInput),
        query = parseOutingInput(outingShareListQuerySchema, input);
      return repository.transaction(async (repo) => {
        await owned(owner, id, repo);
        const result = await repo.listShares(id, query.page, query.pageSize);
        return {
          ...result,
          page: query.page,
          pageSize: query.pageSize,
          hasNextPage: query.page * query.pageSize < result.total,
        };
      }, true);
    },
    async createShare(idInput: unknown, input: unknown, actor: OutingActor) {
      const id = outingId(idInput),
        data = parseOutingInput(outingShareCreateSchema, input);
      const previous = await owned(actor.id, id);
      checkOutingVersion(previous.version, data.version);
      if (previous.status !== 'ready' || !previous.items.length)
        throw new OutingError(
          409,
          'OUTING_INCOMPLETE',
          'Hãy lưu kèo hoàn chỉnh có 1–5 lựa chọn trước khi chia sẻ.',
        );
      if (Date.parse(data.expiresAt) <= Date.now())
        throw new OutingError(
          400,
          'INVALID_INPUT',
          'Chọn thời điểm hết hạn trong tương lai.',
        );
      const available = await catalog.publicItems(
        previous.items.map((item) => item.catalogItemId),
      );
      requireAvailable(previous, available);
      const byId = new Map(available.map((item) => [item.id, item]));
      const snapshot: ShareSnapshot = {
        title: previous.title,
        proposedTime: previous.proposedTime,
        timeZone: discoveryTimeZone,
        items: previous.items.map((item, index) => {
          const selected = byId.get(item.catalogItemId)!;
          return {
            position: index + 1,
            catalogVersion: selected.version,
            catalog: catalogCard(selected),
          };
        }),
      };
      const token = newShareToken();
      const share = await repository.transaction(async (repo) => {
        await locked(actor, id, data.version, repo);
        const result = await repo.createShare(
          id,
          data.version,
          token.hash,
          data.expiresAt,
          snapshot,
        );
        await repo.audit(
          id,
          actor,
          'share_created',
          'Chủ kèo cho phép xem bản công khai đến thời điểm đã chọn.',
          result.id,
        );
        return result;
      });
      return {
        share,
        token: token.token,
        sharePath: `/chia-se/keo/${token.token}`,
      };
    },
    async revokeShare(
      idInput: unknown,
      shareInput: unknown,
      input: unknown,
      actor: OutingActor,
    ) {
      const id = outingId(idInput),
        shareId = outingId(shareInput);
      parseOutingInput(outingShareRevokeSchema, input);
      await repository.transaction(async (repo) => {
        if (!(await repo.lock(actor.id, id))) outingNotFound();
        await owned(actor.id, id, repo);
        const share = await repo.share(id, shareId);
        if (!share) outingNotFound();
        if (share.revokedAt) return;
        await repo.revokeShare(id, shareId);
        await repo.audit(
          id,
          actor,
          'share_revoked',
          'Chủ kèo yêu cầu thu hồi liên kết chia sẻ.',
          shareId,
        );
      });
      return { revoked: true as const };
    },
    async publicShare(tokenInput: unknown): Promise<PublicOuting> {
      const parsed = outingShareTokenSchema.safeParse(tokenInput);
      if (!parsed.success) outingNotFound();
      const hash = hashOutingValue(parsed.data);
      const share = await repository.publicShare(hash);
      if (!share) outingNotFound();
      const available = await catalog.publicItems(
        share.snapshot.items.map((item) => item.catalog.id),
      );
      // Recheck expiry/revocation after catalog IO; requests beginning after
      // revocation commits cannot return a cached share.
      if (!(await repository.publicShare(hash))) outingNotFound();
      const current = new Map(available.map((item) => [item.id, item]));
      return {
        title: share.snapshot.title,
        proposedTime: share.snapshot.proposedTime,
        timeZone: discoveryTimeZone,
        sharedAt: share.createdAt,
        expiresAt: share.expiresAt,
        items: share.snapshot.items.map((item) => {
          const live = current.get(item.catalog.id);
          const eligible = live?.version === item.catalogVersion;
          // Expiry is time-dependent even when the catalog version is unchanged.
          return {
            position: item.position,
            availability: eligible ? 'available' : 'unavailable',
            catalog: eligible
              ? { ...item.catalog, eventState: live.eventState }
              : null,
          };
        }),
      };
    },
  };
}
