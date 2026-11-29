export function readGoogleConfig(env: NodeJS.ProcessEnv = process.env) {
  const clientId = env.GOEASE_GOOGLE_CLIENT_ID;
  const clientSecret = env.GOEASE_GOOGLE_CLIENT_SECRET;
  const redirectUri = env.GOEASE_GOOGLE_REDIRECT_URI;
  if (!clientId || !clientSecret || !redirectUri) return null;
  try {
    const redirect = new URL(redirectUri);
    const web = new URL(env.GOEASE_WEB_ORIGIN ?? 'http://localhost:5181');
    const safe = (url: URL) =>
      url.protocol === 'https:' ||
      (env.NODE_ENV !== 'production' &&
        url.protocol === 'http:' &&
        url.hostname === 'localhost');
    if (
      !safe(redirect) ||
      !safe(web) ||
      redirect.username ||
      redirect.password ||
      redirect.search ||
      redirect.hash ||
      redirect.pathname !== '/api/v1/auth/google/callback' ||
      web.pathname !== '/' ||
      web.search ||
      web.hash ||
      !clientId.endsWith('.apps.googleusercontent.com') ||
      clientSecret.length < 10
    )
      return null;
    return { clientId, clientSecret, redirectUri, webOrigin: web.origin };
  } catch {
    return null;
  }
}
