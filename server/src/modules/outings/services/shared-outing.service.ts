import {
  discoveryTimeZone,
  outingShareTokenSchema,
  type PublicOutingInvitation,
} from '@goease/contracts';
import type { discoveryCatalog } from '../../discovery/index.js';
import type { OutingsRepository } from '../repositories/outings.repository.js';
import {
  catalogCard,
  OutingError,
  outingNotFound,
} from '../rules/outings.rules.js';
import { hashOutingValue } from '../security/share-token.security.js';

export function sharedOutingService(
  repository: OutingsRepository,
  catalog: ReturnType<typeof discoveryCatalog>,
) {
  return async function read(
    tokenInput: unknown,
  ): Promise<PublicOutingInvitation> {
    const parsed = outingShareTokenSchema.safeParse(tokenInput);
    if (!parsed.success) outingNotFound();
    const hash = hashOutingValue(parsed.data);
    let share = await repository.publicShare(hash);
    // Revalidate the grant after Discovery I/O. If a save overlaps this read,
    // rebuild once so the title, order and cards all describe the same revision.
    for (let attempt = 0; attempt < 2; attempt++) {
      if (!share) outingNotFound();
      const ids =
        share.mode === 'snapshot'
          ? share.snapshot.items.map((i) => i.catalog.id)
          : share.selection;
      const available = new Map(
        (await catalog.publicItems(ids)).map((item) => [item.id, item]),
      );
      const latest = await repository.publicShare(hash);
      if (!latest) outingNotFound();
      const common = {
        timeZone: discoveryTimeZone,
        sharedAt: share.createdAt,
        expiresAt: latest.expiresAt,
      };
      if (share.mode === 'snapshot') {
        const { title, proposedTime, items } = share.snapshot;
        return {
          ...common,
          mode: 'snapshot',
          updatedAt: share.createdAt,
          title,
          proposedTime,
          items: items.map((item) => {
            const current = available.get(item.catalog.id);
            const eligible = current?.version === item.catalogVersion;
            return {
              position: item.position,
              availability: eligible ? 'available' : 'unavailable',
              catalog: eligible
                ? { ...item.catalog, eventState: current.eventState }
                : null,
            };
          }),
        };
      }
      if (latest.mode === 'live' && latest.version === share.version) {
        return {
          ...common,
          mode: 'live',
          updatedAt: share.updatedAt,
          title: share.title,
          proposedTime: share.proposedTime,
          items: ids.map((id, index) => {
            const current = available.get(id);
            return {
              position: index + 1,
              availability: current ? 'available' : 'unavailable',
              catalog: current ? catalogCard(current) : null,
            };
          }),
        };
      }
      share = latest;
    }
    throw new OutingError(
      409,
      'CONFLICT',
      'Kèo vừa được cập nhật. Vui lòng tải lại lời mời.',
    );
  };
}
