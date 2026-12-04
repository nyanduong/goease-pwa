import {
  outingExpectedAccountIdSchema,
  tripCreateSchema,
  tripDeleteSchema,
  tripIdSchema,
  tripListQuerySchema,
  tripUpdateSchema,
  type Trip,
  type TripWrite,
} from '@goease/contracts';
import { hashShareValue } from '../../../shared/security/share-token.js';
import type { discoveryCatalog } from '../../discovery/index.js';
import type { TripsRepository } from '../repositories/trips.repository.js';
import {
  checkTripVersion,
  tripCatalog,
  TripError,
  tripNotFound,
  tripSelection,
} from '../rules/trips.rules.js';
import type { TripActor, TripRecord } from '../types/trips.types.js';
import { parseTripInput } from '../validations/trips.validation.js';

export function tripsService(
  repository: TripsRepository,
  catalog: ReturnType<typeof discoveryCatalog>,
) {
  async function readOwned(owner: string, id: string, repo = repository) {
    return (await repo.owned(owner, id)) ?? tripNotFound();
  }

  async function present(record: TripRecord): Promise<Trip> {
    const { id, version, title, startDate, days, updatedAt } = record;
    const [cards, grant] = await Promise.all([
      catalog.publicItems(tripSelection(record)).then(tripCatalog),
      repository.grant(id),
    ]);
    return {
      id,
      version,
      title,
      startDate,
      dayCount: days.length,
      updatedAt,
      invitation: grant?.active
        ? { id: grant.id, expiresAt: grant.expiresAt }
        : null,
      days: days.map((day) =>
        day.map((stop) => ({
          ...stop,
          catalog: cards.get(stop.catalogItemId) ?? null,
        })),
      ),
    };
  }

  function validateStops(
    trip: TripWrite,
    available: Set<string>,
    previous?: TripWrite,
  ) {
    for (const id of previous ? tripSelection(previous) : []) available.add(id);
    if (tripSelection(trip).some((id) => !available.has(id)))
      throw new TripError(
        409,
        'CATALOG_UNAVAILABLE',
        'Một điểm vừa ngừng công khai. Hãy kiểm tra các điểm đã chọn.',
      );
  }

  async function availableStops(trip: TripWrite) {
    return new Set(
      (await catalog.publicItems(tripSelection(trip))).map((item) => item.id),
    );
  }

  return {
    list(owner: string, input: unknown) {
      return repository.list(
        owner,
        parseTripInput(tripListQuerySchema, input).page,
      );
    },
    async detail(owner: string, id: unknown) {
      return present(await readOwned(owner, parseTripInput(tripIdSchema, id)));
    },
    async create(actor: TripActor, expectedAccount: unknown, input: unknown) {
      if (
        parseTripInput(outingExpectedAccountIdSchema, expectedAccount) !==
        actor.id
      )
        throw new TripError(
          409,
          'ACCOUNT_CONTEXT_CHANGED',
          'Phiên đăng nhập đã đổi. Hãy kiểm tra lại tài khoản.',
        );
      const { requestId, trip } = parseTripInput(tripCreateSchema, input);
      const hash = hashShareValue(JSON.stringify(trip));
      const available = await availableStops(trip);
      const saved = await repository.transaction(async (repo) => {
        const id = await repo.insert(actor.id, requestId, hash);
        if (!id) {
          const receipt = await repo.receipt(actor.id, requestId);
          if (!receipt || receipt.requestHash !== hash)
            throw new TripError(
              409,
              'IDEMPOTENCY_CONFLICT',
              'Lần lưu trước đã dùng cùng mã. Mở danh sách để kiểm tra chuyến đã lưu.',
            );
          if (receipt.deleted) tripNotFound();
          return {
            record: await readOwned(actor.id, receipt.id, repo),
            created: false,
          };
        }
        validateStops(trip, available);
        await repo.addRevision(id, 1, trip);
        await repo.audit(id, actor, 1, 'created');
        return { record: await readOwned(actor.id, id, repo), created: true };
      });
      return { data: await present(saved.record), created: saved.created };
    },
    async update(actor: TripActor, idInput: unknown, input: unknown) {
      const id = parseTripInput(tripIdSchema, idInput);
      const { version, trip } = parseTripInput(tripUpdateSchema, input);
      checkTripVersion((await readOwned(actor.id, id)).version, version);
      const available = await availableStops(trip);
      const record = await repository.transaction(async (repo) => {
        if (!(await repo.lock(actor.id, id))) tripNotFound();
        const current = await readOwned(actor.id, id, repo);
        checkTripVersion(current.version, version);
        validateStops(trip, available, current);
        await repo.addRevision(id, version + 1, trip);
        await repo.audit(id, actor, version + 1, 'updated');
        return readOwned(actor.id, id, repo);
      });
      return present(record);
    },
    async remove(actor: TripActor, idInput: unknown, input: unknown) {
      const id = parseTripInput(tripIdSchema, idInput);
      const { version } = parseTripInput(tripDeleteSchema, input);
      await repository.transaction(async (repo) => {
        if (!(await repo.lock(actor.id, id))) tripNotFound();
        checkTripVersion(
          (await readOwned(actor.id, id, repo)).version,
          version,
        );
        await repo.markDeleted(id);
        await repo.revoke(id);
        await repo.audit(id, actor, version, 'deleted');
      });
      return { deleted: true as const };
    },
  };
}
