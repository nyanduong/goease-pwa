import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SignJWT, generateKeyPair, exportJWK, createLocalJWKSet } from 'jose';
import {
  verifyGoogleToken,
  googleProvider,
} from '../../../src/modules/identity/providers/google.provider.js';
import { readGoogleConfig } from '../../../src/config/google.config.js';

test('Google verifies signatures, issuer, audience, nonce, expiry and verified email', async () => {
  const { privateKey, publicKey } = await generateKeyPair('RS256');
  const keys = createLocalJWKSet({
    keys: [{ ...(await exportJWK(publicKey)), kid: 'test', alg: 'RS256' }],
  });
  const claims = {
    sub: 'subject-1',
    nonce: 'nonce-1',
    email: 'user@example.test',
    email_verified: true,
    iss: 'https://accounts.google.com',
    aud: 'client',
    iat: Math.floor(Date.now() / 1000),
    exp: Math.floor(Date.now() / 1000) + 60,
  };
  const sign = (overrides: Record<string, unknown> = {}) =>
    new SignJWT({ ...claims, ...overrides })
      .setProtectedHeader({ alg: 'RS256', kid: 'test' })
      .sign(privateKey);
  assert.equal(
    (await verifyGoogleToken(await sign(), 'client', 'nonce-1', keys)).sub,
    'subject-1',
  );
  for (const invalid of [
    { iss: 'evil' },
    { aud: 'other' },
    { nonce: 'wrong' },
    { email_verified: false },
    { exp: 1 },
    { azp: 'other' },
    { sub: '' },
  ])
    await assert.rejects(
      verifyGoogleToken(await sign(invalid), 'client', 'nonce-1', keys),
    );
  const other = await generateKeyPair('RS256');
  const forged = await new SignJWT(claims)
    .setProtectedHeader({ alg: 'RS256', kid: 'test' })
    .sign(other.privateKey);
  await assert.rejects(verifyGoogleToken(forged, 'client', 'nonce-1', keys));
});
test('Google configuration fails closed and callback requires browser-bound state', async () => {
  assert.equal(readGoogleConfig({}), null);
  assert.equal(readGoogleConfig({ GOEASE_GOOGLE_CLIENT_ID: 'bad' }), null);
  const env = {
    GOEASE_GOOGLE_CLIENT_ID: 'local.apps.googleusercontent.com',
    GOEASE_GOOGLE_CLIENT_SECRET: 'local-test-secret',
    GOEASE_GOOGLE_REDIRECT_URI:
      'http://localhost:5181/api/v1/auth/google/callback',
  };
  assert(readGoogleConfig(env));
  assert.equal(readGoogleConfig({ ...env, NODE_ENV: 'production' }), null);
  const previous = { ...process.env };
  Object.assign(process.env, env);
  try {
    const provider = googleProvider();
    const start = provider.start();
    const url = new URL(start.url);
    assert.equal(url.searchParams.get('code_challenge_method'), 'S256');
    assert(!start.url.includes(env.GOEASE_GOOGLE_CLIENT_SECRET));
    await assert.rejects(
      provider.complete(url.searchParams.get('state')!, 'wrong', 'code'),
    );
    await assert.rejects(provider.complete('unknown', start.binding, 'code'));
  } finally {
    for (const key of Object.keys(env)) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
  }
});
