import { z } from 'zod';
import {
  catalogWriteSchema,
  catalogUpdateSchema,
  catalogActionSchema,
  sourceEvidenceWriteSchema,
  discoveryQuerySchema,
  adminCatalogQuerySchema,
  discoveryTimeZone,
  discoveryFeedQuerySchema,
  catalogAuditQuerySchema,
  type AdminCatalogItem,
  type CatalogItem,
  type DiscoveryFeed,
} from '@goease/contracts';
import { DiscoveryRepository } from '../repositories/discovery.repository.js';
import {
  DiscoveryError,
  invalid,
  requireEvidence,
  type CatalogActor,
} from '../rules/discovery.rules.js';

function parse<T>(schema: z.ZodType<T>, input: unknown): T {
  const parsed = schema.safeParse(input);
  if (!parsed.success) invalid();
  return parsed.data;
}
export const catalogId = (value: unknown) => parse(z.uuid(), value);
function notFound(): never {
  throw new DiscoveryError(404, 'NOT_FOUND', 'Không tìm thấy nội dung.');
}
function checkVersion(item: AdminCatalogItem, version: number) {
  if (item.version !== version)
    throw new DiscoveryError(
      409,
      'CONFLICT',
      'Nội dung đã thay đổi. Vui lòng tải lại trước khi lưu.',
    );
}
function relatedIds(item: AdminCatalogItem) {
  return [
    item.experience?.placeId,
    item.event?.placeId,
    item.event?.experienceId,
  ].filter((id): id is string => !!id);
}
function publicProjection(
  item: AdminCatalogItem,
  published: string[],
): CatalogItem {
  const { contentRevision: _revision, ...result } = item;
  void _revision;
  return {
    ...result,
    location: item.locationVerified ? item.location : null,
    directionsUrl:
      item.locationVerified && item.location
        ? `https://www.google.com/maps/dir/?api=1&destination=${item.location.latitude},${item.location.longitude}`
        : null,
    experience: item.experience
      ? {
          ...item.experience,
          placeId: published.includes(item.experience.placeId ?? '')
            ? item.experience.placeId
            : null,
        }
      : null,
    event: item.event
      ? {
          ...item.event,
          placeId: published.includes(item.event.placeId ?? '')
            ? item.event.placeId
            : null,
          experienceId: published.includes(item.event.experienceId ?? '')
            ? item.event.experienceId
            : null,
        }
      : null,
    sources: item.sources
      .filter(
        (s) =>
          s.outcome === 'confirmed' &&
          s.rights === 'permitted' &&
          s.reviewedRevision === item.contentRevision,
      )
      .map(({ reviewNote, reviewedRevision, ...source }) => {
        void reviewNote;
        void reviewedRevision;
        return source;
      }),
  };
}
export function discoveryService(repository: DiscoveryRepository) {
  async function locked(
    repo: DiscoveryRepository,
    id: string,
    version: number,
  ) {
    if (!(await repo.lock(id))) notFound();
    const item = (await repo.get(id))!;
    checkVersion(item, version);
    return item;
  }
  async function list(input: unknown, admin = false, mapOnly = false) {
    const query = parse(
      admin ? adminCatalogQuerySchema : discoveryQuerySchema,
      input,
    );
    return repository.transaction(async (repo) => {
      const result = await repo.list(query, admin, mapOnly);
      const related = result.items.flatMap(relatedIds);
      const published =
        !admin && related.length ? await repo.publishedIds(related) : [];
      return {
        items: admin
          ? result.items
          : result.items.map((i) => publicProjection(i, published)),
        total: result.total,
        page: query.page,
        pageSize: query.pageSize,
        hasNextPage: query.page * query.pageSize < result.total,
        timeZone: discoveryTimeZone,
      };
    }, true);
  }
  return {
    metadata: () => repository.metadata(),
    list,
    async publicItems(input: string[]): Promise<CatalogItem[]> {
      const ids = parse(z.array(z.uuid()).max(250), input);
      if (!ids.length) return [];
      return repository.transaction(async (repo) => {
        const items = await repo.publicItems(ids);
        const published = await repo.publishedIds(items.flatMap(relatedIds));
        return items.map((item) => publicProjection(item, published));
      }, true);
    },
    async detail(idInput: unknown, admin = false) {
      const id = catalogId(idInput);
      return repository.transaction(async (repo) => {
        const item = await repo.get(id, !admin);
        if (!item) notFound();
        return admin
          ? item
          : publicProjection(item, await repo.publishedIds(relatedIds(item)));
      }, true);
    },
    async feed(input: unknown): Promise<DiscoveryFeed> {
      const query = parse(discoveryFeedQuerySchema, input);
      // No paid placement or popularity inference: all candidates satisfy filters.
      const [featured, today, weekend] = await Promise.all([
        list({ ...query, pageSize: '6', sort: 'recent' }),
        list({ ...query, pageSize: '6', when: 'today' }),
        list({ ...query, pageSize: '6', when: 'weekend' }),
      ]);
      return {
        area: query.area,
        timeZone: discoveryTimeZone,
        generatedAt: new Date().toISOString(),
        featuredRule: 'verified_recently_updated',
        featuredExplanation:
          'Nội dung công khai đã đối chiếu nguồn, sắp xếp theo lần cập nhật gần nhất. Không có xếp hạng tài trợ.',
        featured: featured.items,
        today: today.items,
        weekend: weekend.items,
      };
    },
    async create(input: unknown, actor: CatalogActor) {
      const item = parse(catalogWriteSchema, input);
      if (item.images.length)
        invalid('Tạo nháp và nguồn trước khi thêm hình ảnh.');
      return repository.transaction(async (repo) => {
        const id = repo.newId();
        await repo.write(id, item, true);
        await repo.audit(id, actor, 'created', 'Tạo bản nháp catalog.');
        return (await repo.get(id))!;
      });
    },
    async update(idInput: unknown, input: unknown, actor: CatalogActor) {
      const id = catalogId(idInput),
        data = parse(catalogUpdateSchema, input);
      return repository.transaction(async (repo) => {
        const current = await locked(repo, id, data.version);
        if (current.kind !== data.item.kind)
          invalid('Không đổi loại của nội dung đã tạo.');
        await repo.write(id, data.item, false);
        await repo.audit(
          id,
          actor,
          'updated',
          'Chỉnh sửa nội dung; đưa về nháp và yêu cầu đối chiếu nguồn lại.',
        );
        return (await repo.get(id))!;
      });
    },
    async source(
      idInput: unknown,
      sourceInput: unknown | null,
      input: unknown,
      actor: CatalogActor,
    ) {
      const id = catalogId(idInput),
        sourceId =
          sourceInput === null ? repository.newId() : catalogId(sourceInput);
      const data = parse(sourceEvidenceWriteSchema, input);
      if (Date.parse(data.observedAt) > Date.now())
        invalid('Thời điểm kiểm tra nguồn không thể ở tương lai.');
      return repository.transaction(async (repo) => {
        const item = await locked(repo, id, data.version);
        if (
          !(await repo.source(
            id,
            sourceId,
            data,
            item.contentRevision,
            sourceInput === null,
          ))
        )
          notFound();
        await repo.audit(
          id,
          actor,
          'source_saved',
          `Nguồn ${sourceId}: ${data.outcome}; nội dung về nháp để rà soát.`,
        );
        return (await repo.get(id))!;
      });
    },
    async action(
      idInput: unknown,
      action: 'verified' | 'published' | 'unpublished',
      input: unknown,
      actor: CatalogActor,
    ) {
      const id = catalogId(idInput),
        data = parse(catalogActionSchema, input);
      return repository.transaction(async (repo) => {
        const item = await locked(repo, id, data.version);
        if (action !== 'unpublished') requireEvidence(item);
        if (action === 'published' && item.verification !== 'verified')
          throw new DiscoveryError(
            409,
            'EVIDENCE_REQUIRED',
            'Xác minh nội dung trước khi xuất bản.',
          );
        await repo.transition(id, action);
        await repo.audit(id, actor, action, data.reason);
        return (await repo.get(id))!;
      });
    },
    async audit(idInput: unknown, query: unknown) {
      const id = catalogId(idInput),
        page = parse(catalogAuditQuerySchema, query).page;
      if (!(await repository.get(id))) notFound();
      const entries = await repository.auditList(id, page);
      return {
        entries: entries.slice(0, 50),
        page,
        pageSize: 50,
        hasNextPage: entries.length > 50,
      };
    },
  };
}
