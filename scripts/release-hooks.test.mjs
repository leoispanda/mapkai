import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const zero = '0'.repeat(40);

function fixture(t) {
  const cwd = mkdtempSync(join(tmpdir(), 'mapkai-hooks-'));
  t.after(() => rmSync(cwd, { force: true, recursive: true }));
  const options = { cwd, env: { HOME: cwd, PATH: process.env.PATH, GIT_CONFIG_NOSYSTEM: '1' }, encoding: 'utf8' };
  const git = (...args) => execFileSync('git', args, options).trim();
  const write = (name, value = 'fixture') => writeFileSync(join(cwd, name), value);
  const commit = () => {
    git('add', '.');
    git('-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', 'commit', '-qm', 'fixture');
    return git('rev-parse', 'HEAD');
  };
  git('init', '-q');
  mkdirSync(join(cwd, 'scripts'));
  mkdirSync(join(cwd, 'public'));
  copyFileSync(new URL('./check-release-files.mjs', import.meta.url), join(cwd, 'scripts/check-release-files.mjs'));
  write('public/index.html');
  const base = commit();
  git('remote', 'add', 'origin', '.');
  git('update-ref', 'refs/remotes/origin/main', base);
  const hook = (name, status, input = '') => {
    const script = new URL('../.githooks/' + name, import.meta.url);
    const result = spawnSync('/bin/sh', [decodeURIComponent(script.pathname), 'origin', '.'], { ...options, input });
    assert.equal(result.status, status, result.stdout + result.stderr);
    return result.stderr;
  };
  const push = (status, tip, previous = base, branch = 'main') =>
    hook('pre-push', status, 'HEAD ' + tip + ' refs/heads/' + branch + ' ' + previous + '\n');
  return { cwd, git, write, commit, base, push, hook };
}

test('main must advance and non-production branches can be deleted', t => {
  const { write, commit, base, push } = fixture(t);
  write('public/index.html', 'updated');
  const tip = commit();
  push(0, tip);
  push(0, tip, zero, 'preview/test');
  push(0, zero, tip, 'preview/test');
  assert.match(push(1, base, tip), /integrate/);
  assert.match(push(1, zero), /delete/);
});

test('outgoing intermediate commits are checked even on a new branch', t => {
  const { cwd, write, commit, push } = fixture(t);
  write('.env.local');
  commit();
  rmSync(join(cwd, '.env.local'));
  const tip = commit();
  assert.match(push(1, tip), /\.env\.local/);
  assert.match(push(1, tip, zero, 'preview/test'), /\.env\.local/);
});

test('guard-only commits preserve the release version and website edits still trigger versioning', t => {
  const { cwd, git, write, hook } = fixture(t);
  for (const script of ['check-map-csp', 'check-map-mirrors', 'build-field-fable-assets', 'build-question-banks']) {
    write('scripts/' + script + '.mjs', '');
  }
  write('scripts/update-asset-version.js', "require('node:fs').writeFileSync('bumped', '1')");
  write('.gitignore', 'node_modules/');
  git('add', '.gitignore');
  mkdirSync(join(cwd, 'tools/r2-reconciliation'), { recursive: true });
  write('tools/r2-reconciliation/worker.mjs');
  git('add', 'tools/r2-reconciliation/worker.mjs');
  mkdirSync(join(cwd, 'functions/_shared'), { recursive: true });
  mkdirSync(join(cwd, 'tools/cloudflare-cost-guard/shared'), { recursive: true });
  mkdirSync(join(cwd, 'mapkai-video-factory'));
  mkdirSync(join(cwd, 'docs'));
  for (const file of ['functions/_shared/cost-guard.js', 'tools/cloudflare-cost-guard/shared/cost-guard.mjs',
    'mapkai-video-factory/review-channel.mjs', 'mapkai-video-factory/DELIVERY.md', 'docs/mapkai-music-videos.md',
    'scripts/music-api.test.mjs']) {
    write(file);
    git('add', file);
  }
  hook('pre-commit', 0);
  assert.equal(existsSync(join(cwd, 'bumped')), false);
  write('public/index.html', 'updated');
  git('add', 'public/index.html');
  hook('pre-commit', 0);
  assert.equal(existsSync(join(cwd, 'bumped')), true);
  write('.env');
  git('add', '.env');
  assert.match(hook('pre-commit', 1), /\.env/);
});
