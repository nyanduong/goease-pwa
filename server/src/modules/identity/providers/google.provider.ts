import { randomBytes } from 'node:crypto';
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose';
import { z } from 'zod';
import { digest } from '../security/identity.crypto.js';
import { readGoogleConfig } from '../../../config/google.config.js';
import { IdentityError } from '../types/identity.types.js';

const googleKeys = createRemoteJWKSet(
  new URL('https://www.googleapis.com/oauth2/v3/certs'),
  { timeoutDuration: 5000 },
);
export async function verifyGoogleToken(
  token: string,
  audience: string,
  nonce: string,
  keys: JWTVerifyGetKey = googleKeys,
) {
  const { payload } = await jwtVerify(token, keys, {
    algorithms: ['RS256'],
    issuer: ['https://accounts.google.com', 'accounts.google.com'],
    audience,
    requiredClaims: ['sub', 'exp', 'iat', 'nonce', 'email', 'email_verified'],
    maxTokenAge: '10m',
  });
  if (
    payload.nonce !== nonce ||
    payload.email_verified !== true ||
    (payload.azp && payload.azp !== audience)
  )
    throw new Error('Invalid Google claims');
  return {
    sub: z.string().min(1).max(255).parse(payload.sub),
    email: z
      .string()
      .trim()
      .toLowerCase()
      .email()
      .max(254)
      .parse(payload.email),
  };
}
export function googleProvider() {
  const config = readGoogleConfig();
  // Short-lived, one-use login handshakes. Restarting the API requires restarting sign-in.
  const pending = new Map<
    string,
    { bindingHash: string; verifier: string; nonce: string; expires: number }
  >();
  const unavailable = () =>
    new IdentityError(
      503,
      'GOOGLE_UNAVAILABLE',
      'Google chưa sẵn sàng. Hãy đăng nhập bằng email.',
    );
  return {
    enabled: !!config,
    webOrigin: config?.webOrigin ?? 'http://localhost:5181',
    start() {
      if (!config) throw unavailable();
      for (const [key, value] of pending)
        if (value.expires <= Date.now()) pending.delete(key);
      if (pending.size >= 1000) throw unavailable();
      const state = randomBytes(32).toString('base64url');
      const binding = randomBytes(32).toString('base64url');
      const verifier = randomBytes(32).toString('base64url');
      const nonce = randomBytes(32).toString('base64url');
      pending.set(digest(state), {
        bindingHash: digest(binding),
        verifier,
        nonce,
        expires: Date.now() + 600000,
      });
      const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
      url.search = new URLSearchParams({
        client_id: config.clientId,
        redirect_uri: config.redirectUri,
        response_type: 'code',
        scope: 'openid email',
        state,
        nonce,
        code_challenge: Buffer.from(digest(verifier), 'hex').toString(
          'base64url',
        ),
        code_challenge_method: 'S256',
      }).toString();
      return { url: url.toString(), binding };
    },
    async complete(state: string, binding: string, code: string) {
      if (!config) throw unavailable();
      const key = digest(state);
      const entry = pending.get(key);
      if (
        !entry ||
        entry.expires <= Date.now() ||
        entry.bindingHash !== digest(binding)
      )
        throw new IdentityError(
          400,
          'INVALID_OAUTH_STATE',
          'Phiên đăng nhập Google không hợp lệ. Hãy thử lại.',
        );
      pending.delete(key);
      const response = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        signal: AbortSignal.timeout(5000),
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          code,
          client_id: config.clientId,
          client_secret: config.clientSecret,
          redirect_uri: config.redirectUri,
          grant_type: 'authorization_code',
          code_verifier: entry.verifier,
        }),
      });
      if (!response.ok) throw unavailable();
      const tokens = z
        .object({ id_token: z.string() })
        .parse(await response.json());
      return verifyGoogleToken(tokens.id_token, config.clientId, entry.nonce);
    },
  };
}
