import type { DiscoveryQueryInput } from '@goease/contracts';

export interface SearchFilterState {
  q: string;
  area: string;
  category: string;
  audience: string;
  kind: '' | 'place' | 'experience' | 'event';
  sort: 'recent' | 'title' | 'price_asc' | 'soonest' | 'distance';
  cost: '' | 'unknown' | 'free' | 'known';
  minPrice: string;
  maxPrice: string;
  when: 'any' | 'today' | 'weekend' | 'custom';
  from: string;
  to: string;
  eventState: 'upcoming' | 'past' | 'all';
  latitude?: number | undefined;
  longitude?: number | undefined;
  radiusMeters?: number | undefined;
  page: number;
  pageSize: number;
  view: 'list' | 'grid' | 'map';
}

export const defaultSearchFilterState: SearchFilterState = {
  q: '',
  area: '',
  category: '',
  audience: '',
  kind: '',
  sort: 'recent',
  cost: '',
  minPrice: '',
  maxPrice: '',
  when: 'any',
  from: '',
  to: '',
  eventState: 'upcoming',
  page: 1,
  pageSize: 12,
  view: 'list',
};

export function parseSearchFilters(
  params: URLSearchParams,
): SearchFilterState {
  const viewParam = params.get('view');
  const view =
    viewParam === 'grid' || viewParam === 'map' || viewParam === 'list'
      ? viewParam
      : 'list';

  const kindParam = params.get('kind');
  const kind =
    kindParam === 'place' ||
    kindParam === 'experience' ||
    kindParam === 'event'
      ? kindParam
      : '';

  const sortParam = params.get('sort');
  const sort =
    sortParam === 'title' ||
    sortParam === 'price_asc' ||
    sortParam === 'soonest' ||
    sortParam === 'distance'
      ? sortParam
      : 'recent';

  const costParam = params.get('cost');
  const cost =
    costParam === 'unknown' || costParam === 'free' || costParam === 'known'
      ? costParam
      : '';

  const whenParam = params.get('when');
  const when =
    whenParam === 'today' ||
    whenParam === 'weekend' ||
    whenParam === 'custom'
      ? whenParam
      : 'any';

  const eventStateParam = params.get('eventState');
  const eventState =
    eventStateParam === 'past' || eventStateParam === 'all'
      ? eventStateParam
      : 'upcoming';

  const pageRaw = Number(params.get('page') ?? '1');
  const page = Number.isInteger(pageRaw) && pageRaw >= 1 ? pageRaw : 1;

  const pageSizeRaw = Number(params.get('pageSize') ?? '12');
  const pageSize =
    Number.isInteger(pageSizeRaw) && pageSizeRaw >= 1 && pageSizeRaw <= 50
      ? pageSizeRaw
      : 12;

  const latRaw = params.get('latitude');
  const lngRaw = params.get('longitude');
  const radRaw = params.get('radiusMeters');
  const latitude =
    latRaw !== null && Number.isFinite(Number(latRaw))
      ? Number(latRaw)
      : undefined;
  const longitude =
    lngRaw !== null && Number.isFinite(Number(lngRaw))
      ? Number(lngRaw)
      : undefined;
  const radiusMeters =
    radRaw !== null && Number.isFinite(Number(radRaw))
      ? Number(radRaw)
      : undefined;

  return {
    q: params.get('q') ?? '',
    area: params.get('area') ?? '',
    category: params.get('category') ?? '',
    audience: params.get('audience') ?? '',
    kind,
    sort:
      sort === 'distance' && (latitude === undefined || longitude === undefined)
        ? 'recent'
        : sort,
    cost,
    minPrice: params.get('minPrice') ?? '',
    maxPrice: params.get('maxPrice') ?? '',
    when,
    from: params.get('from') ?? '',
    to: params.get('to') ?? '',
    eventState,
    latitude:
      latitude !== undefined && longitude !== undefined ? latitude : undefined,
    longitude:
      latitude !== undefined && longitude !== undefined ? longitude : undefined,
    radiusMeters:
      latitude !== undefined && longitude !== undefined
        ? radiusMeters
        : undefined,
    page,
    pageSize,
    view,
  };
}

export function toUrlSearchParams(state: SearchFilterState): URLSearchParams {
  const params = new URLSearchParams();
  if (state.q.trim()) params.set('q', state.q.trim());
  if (state.area) params.set('area', state.area);
  if (state.category) params.set('category', state.category);
  if (state.audience) params.set('audience', state.audience);
  if (state.kind) params.set('kind', state.kind);
  if (state.sort !== 'recent') params.set('sort', state.sort);
  if (state.cost) params.set('cost', state.cost);
  if (state.cost !== 'unknown') {
    if (state.minPrice) params.set('minPrice', state.minPrice);
    if (state.maxPrice) params.set('maxPrice', state.maxPrice);
  }
  if (state.when !== 'any') params.set('when', state.when);
  if (state.when === 'custom') {
    if (state.from) params.set('from', state.from);
    if (state.to) params.set('to', state.to);
  }
  if (state.eventState !== 'upcoming') {
    params.set('eventState', state.eventState);
  }
  if (state.latitude !== undefined && state.longitude !== undefined) {
    params.set('latitude', String(state.latitude));
    params.set('longitude', String(state.longitude));
    if (state.radiusMeters !== undefined) {
      params.set('radiusMeters', String(state.radiusMeters));
    }
  }
  if (state.page > 1) params.set('page', String(state.page));
  if (state.pageSize !== 12) params.set('pageSize', String(state.pageSize));
  if (state.view !== 'list') params.set('view', state.view);
  return params;
}

export function toDiscoveryQueryInput(
  state: SearchFilterState,
): Partial<DiscoveryQueryInput> {
  const query: Partial<DiscoveryQueryInput> = {
    page: String(state.page),
    pageSize: String(state.pageSize),
    sort: state.sort,
    when: state.when,
    eventState: state.eventState,
  };
  if (state.q.trim()) query.q = state.q.trim();
  if (state.area) query.area = state.area;
  if (state.category) query.category = state.category;
  if (state.audience) query.audience = state.audience;
  if (state.kind) query.kind = state.kind;
  if (state.cost) query.cost = state.cost;
  if (state.cost !== 'unknown') {
    if (state.minPrice && /^\d+$/.test(state.minPrice)) {
      query.minPrice = state.minPrice;
    }
    if (state.maxPrice && /^\d+$/.test(state.maxPrice)) {
      query.maxPrice = state.maxPrice;
    }
  }
  if (state.when === 'custom' && state.from && state.to) {
    query.from = state.from;
    query.to = state.to;
  }
  if (state.latitude !== undefined && state.longitude !== undefined) {
    query.latitude = String(state.latitude);
    query.longitude = String(state.longitude);
    if (state.radiusMeters !== undefined) {
      query.radiusMeters = String(state.radiusMeters);
    }
  }
  return query;
}
