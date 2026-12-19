import { createPendingFounderCookie, recordFounderEvent } from './founder-sessions.js';

export const privateHeaders = {
  'Cache-Control': 'private, no-store',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  'X-Robots-Tag': 'noindex, nofollow',
  'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'; base-uri 'none'",
};

export function accessSettings(env) {
  const issuer = env.MAPKAI_FOUNDER_ACCESS_ISSUER;
  const audience = env.MAPKAI_FOUNDER_ACCESS_AUD;
  const email = env.MAPKAI_FOUNDER_ACCESS_EMAIL?.trim().toLowerCase();
  if (!/^https:\/\/[a-z\d-]+\.cloudflareaccess\.com$/.test(issuer) ||
      !/^[a-f0-9]{64}$/.test(audience) || !email?.includes('@')) return null;
  return { issuer, audience, email };
}

// Both password entry points stop here. Only the Access-protected callback
// promotes a single-use challenge into an administrative session.
export async function beginFounderVerification(request, env, scope) {
  const cookie = accessSettings(env) && await createPendingFounderCookie(env, request, scope);
  if (!cookie) return Response.json({ error: 'Owner sign-in is temporarily unavailable.' },
    { status: 503, headers: privateHeaders });
  await recordFounderEvent(env, 'login_pending');
  return Response.json({ requiresVerification: true },
    { headers: { ...privateHeaders, 'Set-Cookie': cookie } });
}
