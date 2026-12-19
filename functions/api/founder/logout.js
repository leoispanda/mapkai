import { readBoundedBody } from '../_shared/bounded-body.js';
import { isSameOrigin } from '../_shared/rate-limit.js';
import { privateHeaders } from '../../_shared/founder-access.js';
import { clearFounderCookie, clearPendingFounderCookie, recordFounderEvent,
  revokeFounderSessions } from '../../_shared/founder-sessions.js';

export async function onRequest({ request, env = {} }) {
  const deny = status => Response.json({ ok: false }, { status, headers: privateHeaders });
  if (request.method !== 'POST') return deny(405);
  if (!isSameOrigin(request)) return deny(403);
  if (!/^application\/json(?:;|$)/i.test(request.headers.get('Content-Type') || '')) return deny(415);
  let all;
  try {
    ({ all } = JSON.parse(new TextDecoder().decode(await readBoundedBody(request, 128))));
    if (typeof all !== 'boolean') return deny(400);
  } catch (error) { return deny(error?.status === 413 ? 413 : 400); }
  if (!await revokeFounderSessions(request, env, all)) return deny(401);
  await recordFounderEvent(env, all ? 'logout_all' : 'logout');
  const headers = new Headers(privateHeaders);
  headers.append('Set-Cookie', clearFounderCookie(request));
  headers.append('Set-Cookie', clearPendingFounderCookie(request));
  return Response.json({ ok: true }, { headers });
}
