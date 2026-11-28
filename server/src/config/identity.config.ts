export function readLocalIdentityMode(env: NodeJS.ProcessEnv) {
  if (env.GOEASE_LOCAL_SKIP_EMAIL_VERIFICATION !== 'true') return false;
  const database = URL.parse(env.GOEASE_DATABASE_URL ?? '');
  const origin = URL.parse(env.GOEASE_WEB_ORIGIN ?? 'http://localhost:5181');
  const localHosts = ['localhost', '127.0.0.1', '[::1]'];
  if (
    !['development', 'test', undefined].includes(env.NODE_ENV) ||
    !database ||
    !localHosts.includes(database.hostname) ||
    !origin ||
    !localHosts.includes(origin.hostname)
  ) {
    throw new Error(
      'Local email verification bypass requires a local database, local web origin and development/test environment.',
    );
  }
  return true;
}
