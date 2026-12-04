import { randomBytes } from 'node:crypto';
import {
  hashShareValue,
  recoverShareToken,
} from '../../../shared/security/share-token.js';

export { hashShareValue as hashOutingValue };
export function newShareToken() {
  const token = randomBytes(32).toString('base64url');
  return { token, hash: hashShareValue(token) };
}
export function invitationToken(key: Buffer, shareId: string) {
  return recoverShareToken(key, 'outing', shareId);
}
