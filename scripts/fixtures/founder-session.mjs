import { createFounderAccessCookie, createPendingFounderCookie, consumePendingFounder } from '../../functions/_shared/founder-sessions.js';

// Offline fixture for handlers that receive an already authenticated owner.
export async function issueFounderTestCookie(env, origin = 'https://www.mapkai.com') {
  const post = new Request(origin, { method: 'POST', headers: { Origin: origin } });
  const challenge = await createPendingFounderCookie(env, post, 'review');
  if (!challenge) return '';
  const callback = new Request(origin + '/api/founder/confirm', { headers: { Cookie: challenge.split(';')[0] } });
  if (await consumePendingFounder(callback, env) !== 'review') return '';
  return createFounderAccessCookie(env, callback);
}
