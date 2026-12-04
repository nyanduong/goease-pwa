import { createHash, createHmac } from 'node:crypto';

export function hashShareValue(value: string) {
  return createHash('sha256').update(value).digest('hex');
}

export function recoverShareToken(
  key: Buffer,
  scope: 'outing' | 'trip',
  shareId: string,
) {
  return createHmac('sha256', key)
    .update(`goease:${scope}-invitation:v1:${shareId}`)
    .digest('base64url');
}
