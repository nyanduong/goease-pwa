import { createHash, randomBytes } from 'node:crypto';
export function hashOutingValue(value: string) {
  return createHash('sha256').update(value).digest('hex');
}
export function newShareToken() {
  const token = randomBytes(32).toString('base64url');
  return { token, hash: hashOutingValue(token) };
}
