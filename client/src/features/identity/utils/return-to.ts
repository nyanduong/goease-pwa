export function isSafeInternalPath(candidate: unknown): candidate is string {
  return (
    typeof candidate === 'string' &&
    candidate.startsWith('/') &&
    !candidate.startsWith('//') &&
    !candidate.startsWith('/dang-nhap') &&
    !candidate.startsWith('/dang-ky') &&
    !candidate.startsWith('/xac-minh') &&
    !candidate.startsWith('/quen-mat-khau')
  );
}

export function getSafeReturnTo(
  search: string,
  state: unknown,
): string | null {
  const fromQuery = new URLSearchParams(search).get('returnTo');
  if (isSafeInternalPath(fromQuery)) return fromQuery;
  const fromState = (state as { from?: unknown } | null)?.from;
  if (isSafeInternalPath(fromState)) return fromState;
  return null;
}

export function withReturnTo(
  basePath: string,
  returnTo: string | null,
): string {
  if (!returnTo) return basePath;
  const params = new URLSearchParams({ returnTo });
  return `${basePath}?${params.toString()}`;
}
