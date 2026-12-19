import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { constants, createReadStream } from 'node:fs';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { createReleaseLedger } from './release-ledger.mjs';
import {
  COST_GUARD_RESERVATION_SQL, R2_PUT_OUTCOME_SQL, reserveR2Usage,
} from '../../functions/_shared/cost-guard.js';

const root = fileURLToPath(new URL('../../', import.meta.url));
const execute = promisify(execFile);

export async function sha256File(file) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}

export function isMissingR2Object(error) {
  return error?.code === 'NoSuchKey' || /NoSuchKey|The specified key does not exist\./i.test(String(error?.message || ''));
}

// This is the only layer that reserves. Never nest another charging wrapper.
async function wranglerEntry(entry) {
  try {
    const file = await fs.realpath(entry);
    const dir = path.dirname(path.dirname(file));
    const pkg = JSON.parse(await fs.readFile(path.join(dir, 'package.json'), 'utf8'));
    const bin = typeof pkg.bin === 'string' ? pkg.bin : pkg.bin?.wrangler;
    if (pkg.name === 'wrangler' && bin && (file === path.resolve(dir, bin)
      || file === path.join(dir, 'wrangler-dist', 'cli.js'))) return file;
  } catch { /* Report the supported invocation without leaking local paths. */ }
  throw new Error('Use the Wrangler package CLI directly. A second wrapper could reserve twice.');
}

function literal(value) {
  if (Number.isSafeInteger(value) && value >= 0) return String(value);
  if (typeof value === 'string' && /^[a-z0-9_-]+$/i.test(value)) return "'" + value + "'";
  throw new Error('Invalid cost guard parameter');
}

function database(run) {
  return createReleaseLedger(async (sql, params) => {
    // CLI accepts a SQL string. Only the two guard statements may reach it.
    if (sql !== COST_GUARD_RESERVATION_SQL && sql !== R2_PUT_OUTCOME_SQL) throw new Error('Unexpected SQL');
    let next = 0;
    const command = sql === COST_GUARD_RESERVATION_SQL
      ? sql.replace(/\?(\d+)/g, (_, n) => literal(params[Number(n) - 1]))
      : sql.replace(/\?/g, () => literal(params[next++]));
    return JSON.parse(await run(['d1', 'execute', 'cloudflare-cost-guard', '--remote', '--json', '--command', command]));
  });
}

function checkKey(key) {
  if (typeof key !== 'string' || !(
    /^catalog\/(?:review-v1|public-preview-v1|history\/[a-f0-9]{64})\.json$/.test(key)
    || /^raw\/(?:\d{2}|\d{4}|GENERAL)\/[\w-]{1,180}\/[a-f0-9]{64}\.mp4$/.test(key)
    || /^audit\/[\w-]{1,180}\/[^/\\\x00-\x1f]+\.(?:md|json|txt|jpg)$/.test(key)
  )) throw new Error('Outside the review delivery scope');
}

// Batch callers still enforce their frozen per-attempt keys and release phase.
// No bucket, object key or file content is sent to the ledger.
export async function createReviewTransfer({ wranglerPath, bucket }) {
  if (bucket !== 'mapkai-video-review') throw new Error('Expected the private review bucket');
  const cli = await wranglerEntry(wranglerPath);
  const run = async args => {
    try {
      const result = await execute(process.execPath, [cli, ...args], {
        cwd: root, timeout: args[0] === 'd1' ? 30_000 : 180_000,
        env: { ...process.env, CI: 'true', WRANGLER_SEND_METRICS: 'false' },
      });
      return result.stdout;
    } catch (error) {
      if (args[0] === 'r2' && args[2] === 'get' && Number.isInteger(error.code) && !error.killed
        && isMissingR2Object({ message: String(error.stdout) + String(error.stderr) })) {
        throw Object.assign(new Error('NoSuchKey'), { code: 'NoSuchKey' });
      }
      throw new Error('Cloudflare transfer failed');
    }
  };
  const db = database(run);
  const env = { CLOUDFLARE_COST_DB: db };

  async function get(key, file) {
    checkKey(key);
    const target = path.resolve(file);
    const dir = await fs.mkdtemp(path.join(path.dirname(target), '.review-read-'));
    const stage = path.join(dir, 'object');
    try {
      await reserveR2Usage(env, 'get');
      await run(['r2', 'object', 'get', bucket + '/' + key, '--remote', '--file', stage]);
      const bytes = (await fs.stat(stage)).size;
      const sha256 = await sha256File(stage);
      await fs.rename(stage, target);
      return { bytes, sha256 };
    } finally { await fs.rm(dir, { recursive: true, force: true }); }
  }

  async function putVerified(key, file, { sha256, contentType }) {
    checkKey(key);
    if (!/^[a-f0-9]{64}$/.test(sha256) || !(await fs.lstat(file)).isFile()
      || ((key.startsWith('raw/') || key.startsWith('catalog/history/')) && !key.includes('/' + sha256 + '.'))) {
      throw new Error('Invalid frozen upload');
    }
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'mapkai-review-write-'));
    const snapshot = path.join(dir, 'object');
    try {
      await fs.copyFile(file, snapshot, constants.COPYFILE_EXCL);
      await fs.chmod(snapshot, 0o600);
      const bytes = (await fs.stat(snapshot)).size;
      if (!bytes || await sha256File(snapshot) !== sha256) throw new Error('Upload bytes differ from frozen scope');
      const reservation = await reserveR2Usage(env, 'put', { bytes });
      await run(['r2', 'object', 'put', bucket + '/' + key, '--remote', '--file', snapshot,
        '--content-type', contentType, '--cache-control', 'private, no-store']);
      const readback = await get(key, path.join(dir, 'verified'));
      if (readback.bytes !== bytes || readback.sha256 !== sha256) throw new Error('Remote verification failed');
      let recorded = false;
      try {
        const row = await db.prepare(R2_PUT_OUTCOME_SQL)
          .bind(reservation.cycle_start, reservation.upload_bytes_used, bytes, 'stored').first();
        recorded = row?.recorded === 1;
      } catch { /* A lost receipt leaves the full reservation intact. */ }
      if (!recorded) console.warn('Verified upload. Receipt unconfirmed, retain reservation and do not retry PUT.');
      return { ...readback, recorded };
    } finally { await fs.rm(dir, { recursive: true, force: true }); }
  }
  return Object.freeze({ get, putVerified });
}
