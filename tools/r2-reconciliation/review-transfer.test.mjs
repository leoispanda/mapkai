import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  COST_GUARD_LIMITS as limits, COST_GUARD_SCHEMA_SQL, R2_OUTCOMES_SCHEMA_SQL,
} from '../cloudflare-cost-guard/shared/cost-guard.mjs';
import { createReviewTransfer } from './review-transfer.mjs';
import { buildCatalog, PUBLIC_CATALOG_KEY } from '../../mapkai-video-factory/review-channel.mjs';

const bucket = 'mapkai-video-review';
const key = 'catalog/review-v1.json';
const data = Buffer.from('{"items":[]}\n');
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const expected = { sha256: digest(data), bytes: data.length };
const options = { sha256: expected.sha256, contentType: 'application/json' };

// Each CLI invocation runs in its own Node process with the fixture's SQLite
// database and local objects shared across the invocations.
const cli = `
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { join } = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const db = new DatabaseSync(join(__dirname, 'fixture.sqlite'));
const args = process.argv.slice(2);
if (args[0] === 'd1') {
  assert.deepEqual(args.slice(0, -1), ['d1','execute','cloudflare-cost-guard','--remote','--json','--command']);
  const results = db.prepare(args.at(-1)).all();
  console.log(JSON.stringify([{ success: true, results }]));
} else {
  const op = args[2];
  assert.ok(['get','put'].includes(op));
  const key = args[3].slice('mapkai-video-review/'.length);
  assert.deepEqual(args.slice(0, 6), ['r2','object',op,'mapkai-video-review/' + key,'--remote','--file']);
  db.prepare('INSERT INTO calls SELECT ?, class_a_used, class_b_used, upload_bytes_used ' +
    'FROM (SELECT 1) LEFT JOIN cloudflare_cost_guard ON true').run(op);
  const mode = fs.readFileSync(join(__dirname, 'mode'), 'utf8');
  const object = join(__dirname, 'remote-' + encodeURIComponent(key));
  if (op === 'put') {
    const type = key.endsWith('.mp4') ? 'video/mp4' : key.endsWith('.md') ? 'text/markdown; charset=utf-8' : 'application/json';
    assert.equal(args[args.indexOf('--content-type') + 1], type);
    assert.equal(args[args.indexOf('--cache-control') + 1], 'private, no-store');
    fs.copyFileSync(args[6], object);
    if (mode === 'lost-ack') process.exit(1);
  } else {
    if (!fs.existsSync(object)) { console.error('NoSuchKey'); process.exit(1); }
    const bytes = fs.readFileSync(object);
    if (mode === 'corrupt') bytes[0] ^= 1;
    fs.writeFileSync(args[6], bytes);
  }
}
db.close();
`;

function fixture(t, mode = '') {
  const root = mkdtempSync(join(tmpdir(), 'review-transfer-'));
  const pkg = join(root, 'wrangler');
  const bin = join(pkg, 'bin');
  const wranglerPath = join(bin, 'wrangler.js');
  const file = join(root, 'source.json');
  mkdirSync(bin, { recursive: true });
  writeFileSync(join(pkg, 'package.json'), JSON.stringify({ name: 'wrangler', bin: { wrangler: './bin/wrangler.js' } }));
  writeFileSync(wranglerPath, cli, { mode: 0o700 });
  writeFileSync(join(bin, 'mode'), mode);
  writeFileSync(file, data);
  const db = new DatabaseSync(join(bin, 'fixture.sqlite'));
  t.after(() => { db.close(); rmSync(root, { force: true, recursive: true }); });
  db.exec(COST_GUARD_SCHEMA_SQL);
  db.exec(R2_OUTCOMES_SCHEMA_SQL);
  db.exec('CREATE TABLE calls (op TEXT, a INTEGER, b INTEGER, uploaded INTEGER)');
  const calls = () => db.prepare('SELECT * FROM calls ORDER BY rowid').all().map(row => Object.values(row));
  const guard = () => db.prepare('SELECT * FROM cloudflare_cost_guard').get();
  const receipts = () => db.prepare('SELECT * FROM r2_put_outcomes').all().map(row => ({ ...row }));
  const remote = key => readFileSync(join(bin, 'remote-' + encodeURIComponent(key)));
  return { root, wranglerPath, remote, db, file, calls, guard, receipts,
    output: join(root, 'download'), open: () => createReviewTransfer({ wranglerPath, bucket }) };
}

const write = ['put', 1, 0, data.length];
const readback = ['get', 1, 1, data.length];

test('one PUT and its verified GET are each charged before transfer and yield one receipt', async t => {
  const { open, file, output, calls, guard, receipts } = fixture(t);
  const transfer = await open();
  assert.deepEqual(await transfer.putVerified(key, file, options), { ...expected, recorded: true });
  assert.deepEqual(calls(), [write, readback]);
  assert.equal(guard().storage_bytes_reserved, limits.initialStorageBytes + data.length);
  assert.deepEqual(receipts(), [{
    cycle_start: guard().cycle_start, upload_end: data.length, bytes: data.length, outcome: 'stored',
  }]);
  assert.deepEqual(await transfer.get(key, output), expected);
  assert.deepEqual(readFileSync(output), data);
  assert.deepEqual(calls(), [write, readback, ['get', 1, 2, data.length]]);
});

test('missing objects still cost one GET and preserve the NoSuchKey signal', async t => {
  const { open, output, calls } = fixture(t);
  const transfer = await open();
  await assert.rejects(transfer.get(key, output), { code: 'NoSuchKey' });
  assert.deepEqual(calls(), [['get', 0, 1, 0]]);
});

test('changed or empty source bytes fail before reservation', async t => {
  const { open, file, calls, guard } = fixture(t);
  const transfer = await open();
  writeFileSync(file, 'changed');
  await assert.rejects(transfer.putVerified(key, file, options));
  writeFileSync(file, '');
  await assert.rejects(transfer.putVerified(key, file, { ...options, sha256: digest('') }));
  assert.equal(guard(), undefined);
  assert.deepEqual(calls(), []);
});

test('a refused reservation stops the upload before R2', async t => {
  const { open, db, file, calls, guard, receipts } = fixture(t);
  db.exec('CREATE TRIGGER refused BEFORE INSERT ON cloudflare_cost_guard BEGIN SELECT RAISE(IGNORE); END');
  const transfer = await open();
  await assert.rejects(transfer.putVerified(key, file, options));
  assert.equal(guard(), undefined);
  assert.deepEqual(calls(), []);
  assert.deepEqual(receipts(), []);
});

for (const mode of ['lost-ack', 'corrupt']) {
  test(mode + ' keeps the reservation open without a retry or receipt', async t => {
    const { open, file, calls, guard, receipts } = fixture(t, mode);
    const transfer = await open();
    await assert.rejects(transfer.putVerified(key, file, options));
    assert.deepEqual(calls(), mode === 'corrupt' ? [write, readback] : [write]);
    assert.equal(guard().storage_bytes_reserved, limits.initialStorageBytes + data.length);
    assert.deepEqual(receipts(), []);
  });
}

for (const failure of ['IGNORE', "ABORT, 'receipt unavailable'"]) {
  test('a receipt returning ' + failure + ' leaves verified bytes intact and unconfirmed', async t => {
    const { open, db, file, calls, receipts } = fixture(t);
    db.exec('CREATE TRIGGER refused BEFORE INSERT ON r2_put_outcomes BEGIN SELECT RAISE(' + failure + '); END');
    const transfer = await open();
    assert.deepEqual(await transfer.putVerified(key, file, options), { ...expected, recorded: false });
    assert.deepEqual(calls(), [write, readback]);
    assert.deepEqual(receipts(), []);
  });
}

test('a legacy precharging wrapper cannot be selected as Wrangler', async t => {
  const { file } = fixture(t);
  const wranglerPath = join(dirname(file), 'guarded-wrangler.mjs');
  writeFileSync(wranglerPath, "import { writeFileSync } from 'node:fs'; writeFileSync(new URL('./source.json', import.meta.url), 'executed')");
  await assert.rejects(createReviewTransfer({ wranglerPath, bucket }), /Wrangler.*reserve twice/i);
  assert.deepEqual(readFileSync(file), data);
});

// Run the actual command entrypoint with a private runtime under the fixture.
function delivery(t) {
  const f = fixture(t);
  const entry = 'mapkai-video-factory/review-channel.mjs';
  for (const name of [entry, 'tools/r2-reconciliation/review-transfer.mjs', 'tools/r2-reconciliation/release-ledger.mjs',
    'functions/_shared/cost-guard.js',
    'functions/api/factory/_major-fields.js', 'functions/api/factory/_preview-fields.js']) {
    const target = join(f.root, name);
    mkdirSync(dirname(target), { recursive: true });
    copyFileSync(new URL('../../' + name, import.meta.url), target);
  }
  writeFileSync(join(f.root, 'package.json'), '{"type":"module"}');
  const dir = join(f.root, 'mapkai-video-factory/runtime/delivery');
  mkdirSync(dir, { recursive: true });
  const receipt = {
    generationAttemptId: 'attempt', fieldId: '01', fieldName: 'Education', videoTitle: 'Example',
    rawVideoPath: 'video.mp4', sha256: digest('sample'), fileSize: 6,
    actualSourceFiles: [{ file: 'source.md', sha256: digest('source') }],
  };
  writeFileSync(join(f.root, 'video.mp4'), 'sample');
  writeFileSync(join(f.root, 'source.md'), 'source');
  writeFileSync(join(f.root, 'raw_video_delivery_receipt.json'), JSON.stringify(receipt));
  const catalog = buildCatalog([receipt]);
  const run = command => {
    writeFileSync(join(dir, 'review-catalog.json'), JSON.stringify(catalog));
    execFileSync(process.execPath, [entry, command, '--execute', '--bucket', bucket, '--wrangler-path', f.wranglerPath],
      { cwd: f.root, stdio: 'pipe' });
  };
  return { ...f, dir, run, item: catalog.items[0] };
}

test('public preview CLI creates once, reuses identical bytes and rejects a conflicting catalog', t => {
  const { run, remote, item, guard, receipts } = delivery(t);
  const upload = () => run('upload-public-preview');
  upload();
  const first = remote(PUBLIC_CATALOG_KEY);
  assert.equal(JSON.parse(first).items[0].title, item.title);
  assert.equal(guard().class_a_used, 1);
  assert.equal(guard().class_b_used, 2);
  upload();
  item.title = 'Different';
  assert.throws(upload, /refusing overwrite/);
  assert.deepEqual(remote(PUBLIC_CATALOG_KEY), first);
  assert.equal(guard().class_a_used, 1);
  assert.equal(guard().class_b_used, 4);
  assert.equal(receipts().length, 1);
});

test('private CLI verifies independent media, audit, history and pointer objects and reuses them on retry', t => {
  const { run, remote, item, dir, guard, receipts } = delivery(t);
  run('upload');
  const pointer = remote(key);
  const hash = digest(pointer);
  const history = 'catalog/history/' + hash + '.json';
  assert.deepEqual(remote(history), pointer);
  assert.equal(JSON.parse(pointer).items[0].rawVideoPath, undefined);
  assert.equal(JSON.parse(readFileSync(join(dir, 'last-upload.json'))).catalogHash, hash);
  assert.equal(digest(remote(item.objectKey)), item.sha256);
  assert.equal(JSON.parse(remote(item.auditKey)).generationAttemptId, item.id);
  assert.equal(digest(remote(item.sourceKeys[0].key)), item.sourceKeys[0].sha256);
  const before = guard();
  assert.equal(before.class_a_used, 5);
  assert.equal(receipts().length, 5);
  run('upload');
  assert.deepEqual(remote(key), pointer);
  assert.deepEqual(remote(history), pointer);
  assert.equal(guard().class_a_used, before.class_a_used);
  assert.equal(guard().class_b_used, before.class_b_used + 5);
  assert.equal(guard().upload_bytes_used, before.upload_bytes_used);
  assert.equal(receipts().length, 5);
});
