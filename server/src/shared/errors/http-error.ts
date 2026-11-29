import type { ErrorRequestHandler } from 'express';
import type { ApiError } from '@goease/contracts';
const clientErrors = new Map<number, ApiError['error']>([
  [400, { code: 'INVALID_REQUEST', message: 'Invalid request body.' }],
  [413, { code: 'PAYLOAD_TOO_LARGE', message: 'Request body is too large.' }],
  [
    415,
    {
      code: 'UNSUPPORTED_MEDIA_TYPE',
      message: 'Unsupported request encoding or charset.',
    },
  ],
]);

export const handleError: ErrorRequestHandler = (
  error: unknown,
  _request,
  response,
  next,
) => {
  if (response.headersSent) {
    next(error);
    return;
  }

  const status =
    typeof error === 'object' && error !== null && 'status' in error
      ? error.status
      : undefined;
  if (typeof status === 'number') {
    const detail = clientErrors.get(status);
    if (detail) {
      response
        .status(status)
        .json({ ok: false, error: detail } satisfies ApiError);
      return;
    }
  }

  response.status(500).json({
    ok: false,
    error: { code: 'INTERNAL_ERROR', message: 'An unexpected error occurred.' },
  } satisfies ApiError);
};
