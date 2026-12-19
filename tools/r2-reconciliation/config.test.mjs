import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { BUCKETS } from './inventory.mjs';

// Parse real TOML with the Python 3.11+ standard library. No Wrangler login or network is needed.
function loadConfig(relativePath) {
  const path = fileURLToPath(new URL(relativePath, import.meta.url));
  return JSON.parse(execFileSync('python3', ['-I', '-B', '-c',
    'import json, sys, tomllib; print(json.dumps(tomllib.load(open(sys.argv[1], "rb"))))', path],
  { encoding: 'utf8' }));
}

const config = loadConfig('./wrangler.toml');
const guard = loadConfig('../cloudflare-cost-guard/wrangler.toml');

test('only the reconciliation schedule can trigger this independent Worker', () => {
  assert.deepEqual(Object.keys(config).sort(), [
    'account_id', 'compatibility_date', 'd1_databases', 'main', 'name', 'observability',
    'preview_urls', 'r2_buckets', 'routes', 'triggers', 'workers_dev',
  ]);
  assert.equal(config.name, 'mapkai-r2-reconciliation');
  assert.notEqual(config.name, guard.name);
  assert.equal(config.main, 'worker.mjs');
  assert.equal(config.account_id, guard.account_id);
  assert.equal(config.compatibility_date, guard.compatibility_date);
  assert.equal(config.workers_dev, false);
  assert.equal(config.preview_urls, false);
  assert.deepEqual(config.routes, []);
  assert.deepEqual(config.triggers, { crons: ['36 1,7,13,19 * * *'] });
  assert.deepEqual(config.observability, {
    enabled: true, logs: { enabled: true, invocation_logs: true }, traces: { enabled: true },
  });
});

test('the only D1 binding is the existing shared cost ledger', () => {
  assert.deepEqual(config.d1_databases, guard.d1_databases);
  assert.equal(config.d1_databases.length, 1);
  assert.equal(config.d1_databases[0].binding, 'CLOUDFLARE_COST_DB');
  assert.equal(config.d1_databases[0].database_name, 'cloudflare-cost-guard');
});

test('the deployed R2 bindings match exactly the six fixed inventory buckets', () => {
  const expected = {
    MAPKAI_FINANCE_MEDIA: 'mapkai-finance-media',
    MAPKAI_REVIEW_MEDIA: 'mapkai-video-review',
    MAPKAI_PREVIEW_MEDIA: 'mapkai-preview-media',
    TURNPO_EMBA_MEDIA: 'turnpo-emba-media',
    TURNPO_MEDIA: 'turnpo-media',
    TURNPO_PROFILE_MEDIA: 'turnpo-profile-media',
  };
  assert.deepEqual(BUCKETS, expected);
  assert.equal(config.r2_buckets.length, 6);
  for (const [binding, bucket_name] of Object.entries(expected)) {
    assert.deepEqual(config.r2_buckets.find(item => item.binding === binding), { binding, bucket_name });
  }
});
