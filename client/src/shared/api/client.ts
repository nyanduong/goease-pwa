import { apiErrorSchema } from '@goease/contracts';
import { apiBasePath } from '../../config/api';

export class ApiRequestError extends Error {
  constructor(
    public readonly code: string,
    public readonly status: number,
    public readonly serverMessage?: string,
  ) {
    super(serverMessage ?? code);
  }
}

export async function getApi<T>(
  path: `/${string}`,
  parse: (body: unknown) => T,
  signal: AbortSignal,
  options?: Pick<RequestInit, 'headers' | 'credentials'>,
): Promise<T> {
  const response = await fetch(`${apiBasePath}${path}`, {
    signal,
    cache: 'no-store',
    credentials: options?.credentials ?? 'same-origin',
    headers: options?.headers ?? { Accept: 'application/json' },
  });
  const body: unknown = await response.json().catch(() => null);
  signal.throwIfAborted();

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

export async function mutateApi<T>(
  path: `/${string}`,
  method: 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  payload: unknown,
  parse: (body: unknown) => T,
  extraHeaders?: Record<string, string>,
  signal?: AbortSignal,
): Promise<T> {
  const response = await fetch(`${apiBasePath}${path}`, {
    method,
    signal: signal ?? null,
    cache: 'no-store',
    credentials: 'same-origin',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      ...extraHeaders,
    },
    body: JSON.stringify(payload),
  });
  const body: unknown = await response.json().catch(() => null);
  signal?.throwIfAborted();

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
