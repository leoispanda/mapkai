import test from 'node:test';
import assert from 'node:assert/strict';
import * as start from '../functions/api/auth/start.js';
import * as verify from '../functions/api/auth/verify.js';

for (const [action, route] of Object.entries({ start, verify })) {
  test(`retired email ${action} always returns 410 without contacting a provider or processing input`, async t => {
    const upstream = t.mock.method(globalThis, 'fetch', () => assert.fail('Unexpected outbound call'));
    const env = new Proxy({}, { get: () => assert.fail('Unexpected access to environment or database') });
    assert.deepEqual(Object.keys(route), ['onRequest']);
    for (const method of ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']) {
      const request = new Request(`https://example.invalid/api/auth/${action}`, {
        method,
        body: method === 'POST' ? JSON.stringify({ email: 'sample@example.invalid', code: '000000' }) : null,
      });
      const response = await route.onRequest({ request, env });
      assert.equal(response.status, 410);
      assert.equal(response.headers.get('Cache-Control'), 'no-store');
      assert.equal(response.headers.has('Set-Cookie'), false);
      assert.equal(request.bodyUsed, false);
      if (method === 'HEAD') assert.equal(await response.text(), '');
      else assert.deepEqual(await response.json(), { error: 'Email sign-in is no longer available.' });
    }
    assert.equal(upstream.mock.callCount(), 0);
  });
}
