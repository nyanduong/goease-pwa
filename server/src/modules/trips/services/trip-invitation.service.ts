import { randomUUID } from 'node:crypto';
import {
  discoveryTimeZone,
  tripIdSchema,
  tripInvitationExpirySchema,
  tripInvitationRequestSchema,
  tripShareTokenSchema,
  type PublicTrip,
} from '@goease/contracts';
import {
  hashShareValue,
  recoverShareToken,
} from '../../../shared/security/share-token.js';
import type { discoveryCatalog } from '../../discovery/index.js';
import type { TripsRepository } from '../repositories/trips.repository.js';
import {
  checkTripVersion,
  tripCatalog,
  TripError,
  tripNotFound,
  tripSelection,
} from '../rules/trips.rules.js';
import type { TripActor } from '../types/trips.types.js';
import { parseTripInput } from '../validations/trips.validation.js';

function keyUnavailable(): never {
  throw new TripError(
    503,
    'INVITATION_KEY_UNAVAILABLE',
    'Tạm thời chưa thể lấy đường dẫn lời mời.',
  );
}

export function tripInvitationService(
  repository: TripsRepository,
  catalog: ReturnType<typeof discoveryCatalog>,
  key?: Buffer,
) {
  async function locked(repo: TripsRepository, actor: TripActor, id: string) {
    if (!(await repo.lock(actor.id, id))) tripNotFound();
    return (await repo.owned(actor.id, id)) ?? tripNotFound();
  }

  return {
    async ensure(actor: TripActor, idInput: unknown, input: unknown) {
      const id = parseTripInput(tripIdSchema, idInput);
      const { version, expectedShareId } = parseTripInput(
        tripInvitationRequestSchema,
        input,
      );
      const initial = (await repository.owned(actor.id, id)) ?? tripNotFound();
      checkTripVersion(initial.version, version);
      if (!key) keyUnavailable();
      const ids = tripSelection(initial);
      const canShare =
        expectedShareId ||
        (ids.length > 0 &&
          (await catalog.publicItems(ids)).length === ids.length);
      return repository.transaction(async (repo) => {
        const current = await locked(repo, actor, id);
        checkTripVersion(current.version, version);
        let grant = await repo.grant(id);
        if (expectedShareId && (!grant?.active || grant.id !== expectedShareId))
          tripNotFound();
        if (!grant?.active) {
          if (!canShare)
            throw new TripError(
              409,
              'TRIP_NOT_SHAREABLE',
              'Hãy thêm ít nhất một điểm và thay các điểm đã ngừng công khai trước khi chia sẻ.',
            );
          if (grant) await repo.revoke(id, grant.id);
          const shareId = randomUUID();
          await repo.addGrant(
            id,
            version,
            shareId,
            hashShareValue(recoverShareToken(key, 'trip', shareId)),
          );
          await repo.audit(id, actor, version, 'invited', shareId);
          grant = (await repo.grant(id)) ?? tripNotFound();
        }
        const token = recoverShareToken(key, 'trip', grant.id);
        if (hashShareValue(token) !== grant.hash) keyUnavailable();
        return {
          id: grant.id,
          expiresAt: grant.expiresAt,
          sharePath: `/chia-se/chuyen-di#${token}`,
        };
      });
    },
    async changeExpiry(
      actor: TripActor,
      idInput: unknown,
      shareInput: unknown,
      input: unknown,
    ) {
      const id = parseTripInput(tripIdSchema, idInput);
      const shareId = parseTripInput(tripIdSchema, shareInput);
      const { expiresAt } = parseTripInput(tripInvitationExpirySchema, input);
      if (Date.parse(expiresAt) <= Date.now())
        throw new TripError(
          400,
          'INVALID_INPUT',
          'Chọn thời điểm hết hạn trong tương lai.',
        );
      return repository.transaction(async (repo) => {
        const trip = await locked(repo, actor, id);
        const changed =
          (await repo.changeExpiry(id, shareId, expiresAt)) ?? tripNotFound();
        await repo.audit(id, actor, trip.version, 'expiry_changed', shareId);
        return changed;
      });
    },
    async revoke(actor: TripActor, idInput: unknown, shareInput: unknown) {
      const id = parseTripInput(tripIdSchema, idInput);
      const shareId = parseTripInput(tripIdSchema, shareInput);
      return repository.transaction(async (repo) => {
        const trip = await locked(repo, actor, id);
        if (await repo.revoke(id, shareId))
          await repo.audit(id, actor, trip.version, 'revoked', shareId);
        return null;
      });
    },
    async readPublic(tokenInput: unknown): Promise<PublicTrip> {
      const parsed = tripShareTokenSchema.safeParse(tokenInput);
      if (!parsed.success) tripNotFound();
      const hash = hashShareValue(parsed.data);
      let trip = (await repository.publicByHash(hash)) ?? tripNotFound();
      for (let attempt = 0; attempt < 2; attempt++) {
        const cards = tripCatalog(
          await catalog.publicItems(tripSelection(trip)),
        );
        const after = (await repository.publicByHash(hash)) ?? tripNotFound();
        if (after.version === trip.version)
          return {
            title: trip.title,
            startDate: trip.startDate,
            timeZone: discoveryTimeZone,
            updatedAt: trip.updatedAt,
            expiresAt: after.expiresAt,
            days: trip.days.map((day) =>
              day.map((stop) => ({
                time: cards.has(stop.catalogItemId) ? stop.time : null,
                catalog: cards.get(stop.catalogItemId) ?? null,
              })),
            ),
          };
        trip = after;
      }
      throw new TripError(
        409,
        'CONFLICT',
        'Lịch trình vừa thay đổi. Hãy tải lại lời mời.',
      );
    },
  };
}
