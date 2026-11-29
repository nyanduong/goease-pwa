import {
  discoveryTimeZone,
  type AdminCatalogItem,
  type DiscoveryQuery,
} from '@goease/contracts';

export type CatalogActor = { id: string; requestId: string };

export class DiscoveryError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}
export function invalid(message = 'Dữ liệu không hợp lệ.'): never {
  throw new DiscoveryError(400, 'INVALID_INPUT', message);
}
export function requireEvidence(item: AdminCatalogItem) {
  const required = ['content'];
  if (item.location) required.push('location');
  if (item.price.status !== 'unknown') required.push('price');
  if (item.schedule.status !== 'unknown' || item.kind === 'event')
    required.push('schedule');
  const valid = item.sources.filter(
    (s) =>
      s.rights === 'permitted' &&
      s.outcome === 'confirmed' &&
      s.reviewedRevision === item.contentRevision,
  );
  if (
    required.some(
      (scope) => !valid.some((s) => s.scopes.some((value) => value === scope)),
    ) ||
    item.sources.some(
      (s) => s.outcome !== 'rejected' && s.rights !== 'permitted',
    ) ||
    item.images.some(
      (i) =>
        !valid.some((s) => s.id === i.sourceId && s.scopes.includes('media')),
    )
  ) {
    throw new DiscoveryError(
      409,
      'EVIDENCE_REQUIRED',
      'Cần bằng chứng hiện hành và quyền sử dụng cho nội dung, vị trí, giá, lịch và hình ảnh đã khai báo.',
    );
  }
}

// Vietnam does not use DST. Derive the local calendar date with the named zone,
// then express its boundaries with the explicit +07:00 offset.
export function discoveryWindow(
  query: Pick<DiscoveryQuery, 'when' | 'from' | 'to'>,
  now = new Date(),
) {
  if (query.when === 'any') return null;
  if (query.when === 'custom') return { from: query.from!, to: query.to! };
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: discoveryTimeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const value = (type: string) => parts.find((p) => p.type === type)!.value;
  const midnight = new Date(
    `${value('year')}-${value('month')}-${value('day')}T00:00:00+07:00`,
  );
  if (query.when === 'today')
    return {
      from: midnight.toISOString(),
      to: new Date(+midnight + 86400000).toISOString(),
    };
  const weekday = new Date(+midnight + 7 * 3600000).getUTCDay();
  const days = weekday === 0 ? -1 : 6 - weekday;
  const saturday = +midnight + days * 86400000;
  return {
    from: new Date(saturday).toISOString(),
    to: new Date(saturday + 2 * 86400000).toISOString(),
  };
}
