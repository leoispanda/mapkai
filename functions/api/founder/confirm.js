import { createRemoteJWKSet, jwtVerify } from 'jose';
import { accessSettings, privateHeaders } from '../../_shared/founder-access.js';
import { clearPendingFounderCookie, consumePendingFounder, createFounderAccessCookie,
  recordFounderEvent } from '../../_shared/founder-sessions.js';

async function verifyOwner(request, env) {
  const settings = accessSettings(env);
  const token = request.headers.get('Cf-Access-Jwt-Assertion');
  if (!settings || !token || token.length > 16384) return false;
  const { issuer, audience, email } = settings;
  // Only the configured Access team may supply signing keys. No redirects,
  // user-supplied key locations, service tokens or other Access applications.
  const keys = createRemoteJWKSet(new URL('/cdn-cgi/access/certs', issuer), { timeoutDuration: 5000 });
  const { payload } = await jwtVerify(token, keys, {
    algorithms: ['RS256'], issuer, audience, requiredClaims: ['exp', 'iat', 'sub', 'email'],
    clockTolerance: 5, maxTokenAge: '16m',
  });
  return payload.type === 'app' && typeof payload.sub === 'string' && !!payload.sub &&
    typeof payload.email === 'string' && payload.email.trim().toLowerCase() === email;
}

function failure(status) {
  return new Response('Verification could not be completed. Return to Music or Video Review and sign in again.', {
    status, headers: { ...privateHeaders, 'Content-Type': 'text/plain; charset=utf-8' },
  });
}

export async function onRequest({ request, env = {} }) {
  if (request.method !== 'GET') return failure(405);
  const url = new URL(request.url);
  if (url.origin !== 'https://www.mapkai.com' || url.pathname !== '/api/founder/confirm') return failure(403);
  const verified = await verifyOwner(request, env).catch(() => false);
  if (!verified) return failure(403);
  const scope = await consumePendingFounder(request, env);
  if (!scope) {
    await recordFounderEvent(env, 'access_denied');
    return failure(403);
  }
  const cookie = await createFounderAccessCookie(env, request);
  if (!cookie) return failure(503);
  await recordFounderEvent(env, 'login_success');
  const headers = new Headers(privateHeaders);
  headers.append('Set-Cookie', cookie);
  headers.append('Set-Cookie', clearPendingFounderCookie(request));
  headers.append('Set-Cookie', 'mapkai_pdc_founder=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax; Secure');
  headers.set('Location', scope === 'music' ? '/music/?studio=1' : '/factory-review');
  return new Response(null, { status: 303, headers });
}
