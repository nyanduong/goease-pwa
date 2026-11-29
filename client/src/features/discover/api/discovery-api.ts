import {
  catalogItemResponseSchema,
  catalogListResponseSchema,
  discoveryFeedSchema,
  discoveryMetadataSchema,
  type CatalogItem,
  type CatalogListResponse,
  type DiscoveryFeed,
  type DiscoveryMetadata,
  type DiscoveryQueryInput,
} from '@goease/contracts';
import { getApi } from '../../../shared/api/client';

function buildSearchParams(query: Partial<DiscoveryQueryInput>): string {
  const params = new URLSearchParams();
  const entries = Object.entries(query) as Array<[string, unknown]>;
  for (const [key, value] of entries) {
    if (value === undefined || value === null || value === '') continue;
    if (Array.isArray(value)) {
      params.set(key, value.join(','));
    } else {
      params.set(key, String(value));
    }
  }
  const serialized = params.toString();
  return serialized ? `?${serialized}` : '';
}

export async function fetchDiscoveryMetadata(
  signal: AbortSignal,
): Promise<DiscoveryMetadata> {
  const res = await getApi(
    '/discovery/metadata',
    discoveryMetadataSchema.parse,
    signal,
  );
  return res.data;
}

export async function fetchDiscoveryFeed(
  params: { area?: string | undefined; audience?: string | undefined },
  signal: AbortSignal,
): Promise<DiscoveryFeed> {
  const search = new URLSearchParams();
  if (params.area) search.set('area', params.area);
  if (params.audience) search.set('audience', params.audience);
  const qs = search.toString();
  const res = await getApi(
    `/discovery/feed${qs ? `?${qs}` : ''}`,
    discoveryFeedSchema.parse,
    signal,
  );
  return res.data;
}

export async function fetchDiscoveryItems(
  query: Partial<DiscoveryQueryInput>,
  signal: AbortSignal,
): Promise<CatalogListResponse['data']> {
  const qs = buildSearchParams(query);
  const res = await getApi(
    `/discovery/items${qs}`,
    catalogListResponseSchema.parse,
    signal,
  );
  return res.data;
}

export async function fetchDiscoveryMap(
  query: Partial<DiscoveryQueryInput>,
  signal: AbortSignal,
): Promise<CatalogListResponse['data']> {
  const qs = buildSearchParams(query);
  const res = await getApi(
    `/discovery/map${qs}`,
    catalogListResponseSchema.parse,
    signal,
  );
  return res.data;
}

export async function fetchDiscoveryItemDetail(
  id: string,
  signal: AbortSignal,
): Promise<CatalogItem> {
  const res = await getApi(
    `/discovery/items/${encodeURIComponent(id)}`,
    catalogItemResponseSchema.parse,
    signal,
  );
  return res.data;
}
