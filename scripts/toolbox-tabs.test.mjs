import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const key = 'mapkai-toolbox:v1';
function fixture({ useLocks = true } = {}) {
  const values = new Map(), events = [];
  let previous = Promise.resolve(), quota = false;
  const locks = { request(_, operation) { previous = previous.catch(() => {}).then(operation); return previous; } };
  const shared = {
    getItem: name => values.get(name) ?? null,
    setItem(name, text) {
      if (quota) throw new DOMException('Full', 'QuotaExceededError');
      values.set(name, text);
    },
  };
  function element() {
    return {
      value: '', children: [], setAttribute() {}, reset() {}, focus() {},
      append(...nodes) { this.children.push(...nodes); },
      replaceChildren(...nodes) { this.children = nodes; },
      showModal() { this.open = true; }, close() { this.open = false; },
    };
  }
  function tab(lang = 'zh') {
    const src = readFileSync(new URL(lang === 'zh' ? '../public/toolbox/app.js' : '../public/toolbox/en/app.js', import.meta.url), 'utf8');
    const elements = {}, get = id => elements[id] ||= element();
    const ctx = vm.createContext({
      localStorage: shared, crypto, URL, location: { origin: 'https://mapkai.example' },
      navigator: { locks: useLocks ? locks : undefined },
      window: { addEventListener(type, cb) { if (type === 'storage') events.push(cb); } },
      document: { documentElement: { lang }, getElementById: get, querySelectorAll: () => [], createElement: element },
    });
    vm.runInContext(src + '\nglobalThis.current = () => state;', ctx);
    function fill(name, existing) {
      ctx.openDialog(existing);
      get('tool-name').value = name; get('tool-url').value = 'https://example.invalid/' + name; get('tool-category').value = 'other';
    }
    const save = () => get('tool-form').onsubmit({ preventDefault() {} });
    return { ctx, get, fill, save, add(name) { fill(name); return save(); } };
  }
  return { tab, read: () => JSON.parse(shared.getItem(key)), broadcast: () => events.forEach(fn => fn({ key })), setQuota: value => { quota = value; } };
}
for (const useLocks of [true, false]) {
  test('two tabs add, favorite, edit, remove and undo without replacing unrelated tools, locks=' + useLocks, async () => {
    const f = fixture({ useLocks });
    const first = f.tab(), second = f.tab('en');
    await Promise.all([first.add('A'), second.add('B')]);
    f.broadcast();
    const [a, b] = first.ctx.current().tools;
    assert.equal(a.name, 'A'); assert.equal(b.name, 'B');
    second.fill('B2', b);
    await Promise.all([first.ctx.favorite(a).onclick(), second.save()]);
    assert.ok(f.read().favorites.includes(a.id));
    assert.deepEqual(f.read().tools.map(x => x.name), ['A', 'B2']);
    const remove = first.ctx.card(a).children.at(-1).children.at(-1);
    await remove.onclick();
    assert.ok(!f.read().favorites.includes(a.id));
    await second.add('C');
    await first.get('undo').onclick();
    assert.ok(f.read().favorites.includes(a.id));
    assert.deepEqual(f.read().tools.map(x => x.name), ['B2', 'C', 'A']);
    assert.equal(f.tab().ctx.current().tools.length, 3);
  });
}

test('concurrent edits preserve the first save and offer the second draft as a copy', async () => {
  const f = fixture(), a = f.tab(), b = f.tab('en');
  await a.add('Original'); f.broadcast();
  a.fill('VersionA', a.ctx.current().tools[0]);
  b.fill('VersionB', b.ctx.current().tools[0]);
  await a.save(); f.broadcast(); await b.save();
  assert.ok(b.get('tool-dialog').open);
  assert.match(b.get('save-tool').textContent, /Save as a new tool/);
  assert.equal(b.get('tool-name').value, 'VersionB');
  assert.equal(f.read().tools[0].name, 'VersionA');
  await b.save();
  assert.deepEqual(f.read().tools.map(x => x.name), ['VersionA', 'VersionB']);
});

test('quota failure keeps the open editor and allows retry', async () => {
  const f = fixture(), a = f.tab();
  f.setQuota(true); await a.add('Draft');
  assert.equal(a.get('tool-name').value, 'Draft');
  assert.equal(a.get('tool-dialog').open, true);
  assert.equal(a.get('save-tool').disabled, false);
  f.setQuota(false); await a.save();
  assert.equal(f.read().tools[0].name, 'Draft');
});
