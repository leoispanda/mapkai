import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const script = readFileSync(new URL('../script.js', import.meta.url), 'utf8');
const storageSource = script.slice(script.indexOf('function createBrowserStorage('), script.indexOf('const browserStorage ='));
const createBrowserStorage = vm.runInNewContext(storageSource + '\ncreateBrowserStorage');

test('denied browser storage access falls back to memory', () => {
  const values = createBrowserStorage(() => { throw new DOMException('Access denied', 'SecurityError'); });
  assert.equal(values.getItem('language'), null);
  assert.equal(values.setItem('language', 'zh'), false);
  assert.equal(values.getItem('language'), 'zh');
  assert.equal(values.hasFallback('language'), true);
  assert.equal(values.removeItem('language'), false);
  assert.equal(values.getItem('language'), null);
});

test('failed writes retain this page’s change and can recover', () => {
  let exhausted = true;
  const data = new Map([['progress', 'old'], ['language', 'en']]);
  const values = createBrowserStorage(() => ({
    getItem: key => data.get(key) ?? null,
    setItem(key, value) {
      if (exhausted) throw new DOMException('Full', 'QuotaExceededError');
      data.set(key, value);
    },
  }));
  assert.equal(values.setItem('progress', 'new'), false);
  assert.equal(values.getItem('progress'), 'new');
  assert.equal(values.getPersistedItem('progress'), 'old');
  assert.equal(values.getItem('language'), 'en');
  exhausted = false;
  assert.equal(values.setItem('progress', 'new'), true);
  assert.equal(values.hasFallback('progress'), false);
  assert.equal(values.getPersistedItem('progress'), 'new');
});

test('records read before temporary unavailability remain usable', () => {
  const data = new Map([['ui', 'dark']]);
  let available = true;
  const values = createBrowserStorage(() => {
    if (!available) throw new DOMException('Access denied', 'SecurityError');
    return { getItem: key => data.get(key) ?? null };
  });
  assert.equal(values.getItem('ui'), 'dark');
  available = false;
  assert.equal(values.readItem('ui').persistent, false);
  assert.equal(values.getItem('ui'), 'dark');
  available = true;
  data.set('ui', 'light');
  assert.equal(values.getItem('ui'), 'light');
});
