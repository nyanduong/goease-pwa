import {
  adminCatalogItemResponseSchema,
  adminCatalogListResponseSchema,
  apiErrorSchema,
  catalogAuditResponseSchema,
  type AdminCatalogItem,
  type CatalogAction,
  type CatalogUpdate,
  type CatalogWrite,
  type SourceEvidenceWrite,
} from '@goease/contracts';
import { apiBasePath } from '../../../config/api';
import { ApiRequestError, getApi } from '../../../shared/api/client';

async function mutateAdminJson<T>(
  path: `/${string}`,
  method: 'POST' | 'PUT',
  payload: unknown,
  parse: (body: unknown) => T,
): Promise<T> {
  const response = await fetch(`${apiBasePath}${path}`, {
    method,
    credentials: 'same-origin',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(payload),
  });
  const body: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    const error = apiErrorSchema.safeParse(body);
    throw new ApiRequestError(
      error.success ? error.data.error.code : 'HTTP_ERROR',
      response.status,
      error.success ? error.data.error.message : undefined,
    );
  }

  try {
    return parse(body);
  } catch {
    throw new ApiRequestError('INVALID_RESPONSE', response.status);
  }
}

export interface AdminListParams {
  q?: string | undefined;
  publication?: 'draft' | 'published' | undefined;
  verification?: 'unverified' | 'verified' | undefined;
  kind?: 'place' | 'experience' | 'event' | undefined;
  eventState?: 'upcoming' | 'past' | 'all' | undefined;
  page?: number | undefined;
  pageSize?: number | undefined;
}

export async function fetchAdminCatalogList(
  params: AdminListParams,
  signal: AbortSignal,
) {
  const search = new URLSearchParams();
  if (params.q?.trim()) search.set('q', params.q.trim());
  if (params.publication) search.set('publication', params.publication);
  if (params.verification) search.set('verification', params.verification);
  if (params.kind) search.set('kind', params.kind);
  if (params.eventState) search.set('eventState', params.eventState);
  if (params.page) search.set('page', String(params.page));
  if (params.pageSize) search.set('pageSize', String(params.pageSize));
  const qs = search.toString();
  const res = await getApi(
    `/admin/catalog/items${qs ? `?${qs}` : ''}`,
    adminCatalogListResponseSchema.parse,
    signal,
  );
  return res.data;
}

export async function fetchAdminCatalogItem(
  id: string,
  signal: AbortSignal,
): Promise<AdminCatalogItem> {
  const res = await getApi(
    `/admin/catalog/items/${encodeURIComponent(id)}`,
    adminCatalogItemResponseSchema.parse,
    signal,
  );
  return res.data;
}

export async function createAdminCatalogItem(
  payload: CatalogWrite,
): Promise<AdminCatalogItem> {
  const res = await mutateAdminJson(
    '/admin/catalog/items',
    'POST',
    payload,
    adminCatalogItemResponseSchema.parse,
  );
  return res.data;
}

export async function updateAdminCatalogItem(
  id: string,
  payload: CatalogUpdate,
): Promise<AdminCatalogItem> {
  const res = await mutateAdminJson(
    `/admin/catalog/items/${encodeURIComponent(id)}`,
    'PUT',
    payload,
    adminCatalogItemResponseSchema.parse,
  );
  return res.data;
}

export async function addAdminCatalogSource(
  itemId: string,
  payload: SourceEvidenceWrite,
): Promise<AdminCatalogItem> {
  const res = await mutateAdminJson(
    `/admin/catalog/items/${encodeURIComponent(itemId)}/sources`,
    'POST',
    payload,
    adminCatalogItemResponseSchema.parse,
  );
  return res.data;
}

export async function updateAdminCatalogSource(
  itemId: string,
  sourceId: string,
  payload: SourceEvidenceWrite,
): Promise<AdminCatalogItem> {
  const res = await mutateAdminJson(
    `/admin/catalog/items/${encodeURIComponent(itemId)}/sources/${encodeURIComponent(sourceId)}`,
    'PUT',
    payload,
    adminCatalogItemResponseSchema.parse,
  );
  return res.data;
}

export async function runAdminCatalogAction(
  itemId: string,
  action: 'verify' | 'publish' | 'unpublish',
  payload: CatalogAction,
): Promise<AdminCatalogItem> {
  const res = await mutateAdminJson(
    `/admin/catalog/items/${encodeURIComponent(itemId)}/${action}`,
    'POST',
    payload,
    adminCatalogItemResponseSchema.parse,
  );
  return res.data;
}

export async function fetchAdminCatalogAudit(
  itemId: string,
  page: number,
  signal: AbortSignal,
) {
  const res = await getApi(
    `/admin/catalog/items/${encodeURIComponent(itemId)}/audit?page=${page}`,
    catalogAuditResponseSchema.parse,
    signal,
  );
  return res.data;
}
