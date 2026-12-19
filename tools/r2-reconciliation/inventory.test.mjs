import test from 'node:test';
import assert from 'node:assert/strict';
import { BUCKETS, scanInventory } from './inventory.mjs';

const names = Object.keys(BUCKETS);
const object = Object.freeze({
  size: 5, storageClass: 'Standard',
  get key() { throw new Error('Object keys must not be accessed'); },
});
const page = (n = 1, cursor) => ({
  objects: Array(n).fill(object), delimitedPrefixes: [], truncated: cursor !== undefined,
  ...(cursor === undefined ? {} : { cursor }),
});
const fixture = () => Object.fromEntries(names.map(name => [name, { async list() { return page(); } }]));
const allow = () => {};
const reject = promise => assert.rejects(promise, { name: 'Error', message: 'Incomplete R2 inventory' });

test('six fixed bindings, exact charges and only aggregate results across 2,875 objects', async () => {
  assert.ok(Object.isFrozen(BUCKETS));
  assert.deepEqual(BUCKETS, {
    MAPKAI_FINANCE_MEDIA: 'mapkai-finance-media', MAPKAI_REVIEW_MEDIA: 'mapkai-video-review',
    MAPKAI_PREVIEW_MEDIA: 'mapkai-preview-media', TURNPO_EMBA_MEDIA: 'turnpo-emba-media',
    TURNPO_MEDIA: 'turnpo-media', TURNPO_PROFILE_MEDIA: 'turnpo-profile-media',
  });
  const counts = [13, 2531, 0, 40, 180, 111];
  const env = fixture();
  let credits = 0, calls = 0;
  const expected = {};
  for (const [i, name] of names.entries()) {
    const n = counts[i];
    expected[name] = { count: n, bytes: 5 * n };
    let position = 0;
    env[name].list = async options => {
      assert.equal(credits--, 1);
      assert.deepEqual(options, position ? { limit: 1000, cursor: String(position) } : { limit: 1000 });
      const length = Math.min(1000, n - position);
      position += length;
      calls++;
      return page(length, position < n ? String(position) : undefined);
    };
  }
  const totals = await scanInventory(env, async () => { await Promise.resolve(); credits++; });
  assert.equal(credits, 0);
  assert.equal(calls, 8);
  assert.deepEqual(totals, expected);
});

test('missing binding or callback, denied charge or list failure stops without exposing diagnostics', async () => {
  const env = fixture();
  let reads = 0, charges = 0;
  env.MAPKAI_FINANCE_MEDIA.list = async () => { reads++; return page(1, 'cursor'); };
  const reserve = async () => { charges++; };
  await reject(scanInventory({ ...env, TURNPO_PROFILE_MEDIA: {} }, reserve));
  await reject(scanInventory(env));
  assert.equal(charges, 0);
  for (const blocked of [false, null, { ok: false }, { success: false }]) await reject(scanInventory(env, () => blocked));
  await reject(scanInventory(env, () => { throw new Error('private data'); }));
  assert.equal(reads, 0);
  await reject(scanInventory(env, async () => { if (++charges === 2) throw new Error('private data'); }));
  assert.equal(reads, 1);
  env.MAPKAI_FINANCE_MEDIA.list = async () => { throw new Error('private object key'); };
  await reject(scanInventory(env, reserve));
  assert.equal(charges, 3);
});

test('only preview can be empty, and incomplete or ambiguous responses fail closed', async () => {
  for (const binding of names.filter(name => name !== 'MAPKAI_PREVIEW_MEDIA')) {
    const env = fixture();
    env[binding].list = () => page(0);
    await reject(scanInventory(env, allow));
  }
  for (const bad of [null, {}, { ...page(), success: false }, { objects: [object] }, { ...page(), objects: null }, page(1001),
    { ...page(), delimitedPrefixes: ['unknown'] }, { ...page(), delimitedPrefixes: false },
    { ...page(), truncated: 0 }, { ...page(), truncated: true }, { ...page(), cursor: 'more' },
    page(0, 'next'), page(1, ''), page(1, ' '), page(1, 'bad\n'), page(1, 1)]) {
    const env = fixture();
    env.MAPKAI_PREVIEW_MEDIA.list = () => bad;
    await reject(scanInventory(env, allow));
  }
});

test('invalid sizes, aggregate overflow and any unsupported storage class reject the whole scan', async () => {
  for (const item of [null, {}, { size: 1 }, { size: 1, storageClass: 'InfrequentAccess' },
    ...[-1, 0.1, '1', NaN, Infinity, Number.MAX_SAFE_INTEGER + 1, Number.MAX_SAFE_INTEGER]
      .map(size => ({ size, storageClass: 'Standard' }))]) {
    const env = fixture();
    env.TURNPO_PROFILE_MEDIA.list = () => ({ objects: [item], truncated: false });
    await reject(scanInventory(env, allow));
  }
});

test('cycles and empty continuations stop immediately, never returning partial counts', async () => {
  for (const pages of [[page(2, 'a'), page(3, 'b'), page(1, 'a')], [page(1, 'a'), page(0)]]) {
    const env = fixture();
    let calls = 0;
    env.MAPKAI_PREVIEW_MEDIA.list = () => pages[calls++];
    await reject(scanInventory(env, allow));
    assert.equal(calls, pages.length);
  }
});

test('the 16-page limit spans the six buckets, without reserving or requesting page 17', async () => {
  for (const pages of [11, 12]) {
    const env = fixture();
    let charges = 0, calls = 0;
    env.TURNPO_PROFILE_MEDIA.list = () => page(1, ++calls < pages ? String(calls) : undefined);
    const scan = scanInventory(env, () => { charges++; });
    if (pages === 11) assert.equal((await scan).TURNPO_PROFILE_MEDIA.count, 11);
    else await reject(scan);
    assert.equal(charges, 16);
    assert.equal(calls, 11);
  }
});
