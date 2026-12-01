import {
  apiErrorSchema,
  outingCreateResponseSchema,
  outingDeleteResponseSchema,
  outingExpectedAccountHeader,
  outingListResponseSchema,
  outingResponseSchema,
  outingShareCreateResponseSchema,
  outingShareListResponseSchema,
  outingShareRevokeResponseSchema,
  publicOutingResponseSchema,
  type Outing,
  type OutingCreate,
  type OutingCreateResult,
  type OutingDelete,
  type OutingListQueryInput,
  type OutingListResponse,
  type OutingShareCreate,
  type OutingShareCreateResult,
  type OutingShareListQueryInput,
  type OutingShareListResponse,
  type OutingUpdate,
  type PublicOuting,
} from '@goease/contracts';
import { apiBasePath } from '../../../config/api';
import { ApiRequestError, getApi } from '../../../shared/api/client';

async function mutateOutingJson<T>(
  path: `/${string}`,
  method: 'POST' | 'PUT' | 'DELETE',
  payload: unknown,
  parse: (body: unknown) => T,
  extraHeaders?: Record<string, string>,
): Promise<T> {
  const response = await fetch(`${apiBasePath}${path}`, {
    method,
    credentials: 'same-origin',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      ...extraHeaders,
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

export async function fetchOutings(
  query: Partial<OutingListQueryInput>,
  signal: AbortSignal,
): Promise<OutingListResponse['data']> {
  const search = new URLSearchParams();
  if (query.page) search.set('page', String(query.page));
  if (query.pageSize) search.set('pageSize', String(query.pageSize));
  if (query.status) search.set('status', query.status);
  const qs = search.toString();
  const res = await getApi(
    `/outings${qs ? `?${qs}` : ''}`,
    outingListResponseSchema.parse,
    signal,
  );
  return res.data;
}

export async function createOuting(
  payload: OutingCreate,
  expectedAccountId: string,
): Promise<OutingCreateResult> {
  const res = await mutateOutingJson(
    '/outings',
    'POST',
    payload,
    outingCreateResponseSchema.parse,
    { [outingExpectedAccountHeader]: expectedAccountId },
  );
  return res.data;
}

export async function fetchOutingDetail(
  id: string,
  signal: AbortSignal,
): Promise<Outing> {
  const res = await getApi(
    `/outings/${encodeURIComponent(id)}`,
    outingResponseSchema.parse,
    signal,
  );
  return res.data;
}

export async function updateOuting(
  id: string,
  payload: OutingUpdate,
): Promise<Outing> {
  const res = await mutateOutingJson(
    `/outings/${encodeURIComponent(id)}`,
    'PUT',
    payload,
    outingResponseSchema.parse,
  );
  return res.data;
}

export async function deleteOuting(
  id: string,
  payload: OutingDelete,
): Promise<{ deleted: true }> {
  const res = await mutateOutingJson(
    `/outings/${encodeURIComponent(id)}`,
    'DELETE',
    payload,
    outingDeleteResponseSchema.parse,
  );
  return res.data;
}

export async function fetchOutingShareLinks(
  id: string,
  query: Partial<OutingShareListQueryInput>,
  signal: AbortSignal,
): Promise<OutingShareListResponse['data']> {
  const search = new URLSearchParams();
  if (query.page) search.set('page', String(query.page));
  if (query.pageSize) search.set('pageSize', String(query.pageSize));
  const qs = search.toString();
  const res = await getApi(
    `/outings/${encodeURIComponent(id)}/share-links${qs ? `?${qs}` : ''}`,
    outingShareListResponseSchema.parse,
    signal,
  );
  return res.data;
}

export async function createOutingShareLink(
  id: string,
  payload: OutingShareCreate,
): Promise<OutingShareCreateResult> {
  const res = await mutateOutingJson(
    `/outings/${encodeURIComponent(id)}/share-links`,
    'POST',
    payload,
    outingShareCreateResponseSchema.parse,
  );
  return res.data;
}

export async function revokeOutingShareLink(
  id: string,
  shareId: string,
): Promise<{ revoked: true }> {
  const res = await mutateOutingJson(
    `/outings/${encodeURIComponent(id)}/share-links/${encodeURIComponent(shareId)}`,
    'DELETE',
    {},
    outingShareRevokeResponseSchema.parse,
  );
  return res.data;
}

export async function fetchPublicOuting(
  token: string,
  signal: AbortSignal,
): Promise<PublicOuting> {
  const res = await getApi(
    `/shared/outings/${encodeURIComponent(token)}`,
    publicOutingResponseSchema.parse,
    signal,
  );
  return res.data;
}
