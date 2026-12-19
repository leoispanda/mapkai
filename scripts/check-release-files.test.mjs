import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const cli = fileURLToPath(new URL('./check-release-files.mjs', import.meta.url));
const synthetic = 'ghp_' + 'X'.repeat(36);

function fixture(t) {
  const cwd = mkdtempSync(join(tmpdir(), 'mapkai-release-'));
  t.after(() => rmSync(cwd, { force: true, recursive: true }));
  // A pre-commit hook can set these to the real checkout. Never inherit them.
  const env = { PATH: process.env.PATH, HOME: cwd, GIT_CONFIG_NOSYSTEM: '1' };
  const options = { cwd, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] };
  const git = (...args) => execFileSync('git', args, options).trim();
  const write = (path, data = 'fixture') => {
    mkdirSync(dirname(join(cwd, path)), { recursive: true });
    writeFileSync(join(cwd, path), data);
  };
  const commit = () => {
    git('-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', 'commit', '-qm', 'fixture');
    return git('rev-parse', 'HEAD');
  };
  const verify = (status, ...args) => {
    const result = spawnSync(process.execPath, [cli, ...args], options);
    const output = result.stdout + result.stderr;
    assert.ok(!output.includes(synthetic), 'Checks must never print matched content');
    assert.equal(result.status, status, output);
    return output;
  };
  git('init', '-q');
  write('public/index.html');
  write('review/old/report.md', 'existing record');
  write('mapkai-video-factory/packs/old/receipt.json', '{}');
  git('add', '.');
  const clean = commit();
  return { cwd, git, write, verify, commit, clean };
}

test('index, commit and deployment use their own snapshots', t => {
  const { write, verify, git, clean, commit } = fixture(t);
  write('functions/api/test.js', synthetic);
  git('add', 'functions');
  write('functions/api/test.js', 'fixed in the worktree only');
  assert.match(verify(1, '--staged'), /functions\/api\/test\.js/);
  verify(0, '--ref', clean);
  const unsafe = commit();
  git('add', 'functions');
  verify(0, '--staged');
  assert.match(verify(1, '--deploy'), /functions\/api\/test\.js/);
  commit();
  assert.match(verify(1, '--ref', unsafe), /functions\/api\/test\.js/);
  verify(0, '--deploy');
});

test('sensitive and local paths are rejected even when force-added, including on HEAD', t => {
  const { write, verify, git, commit } = fixture(t);
  const paths = ['.env', 'x/.env.production', 'x/.dev.vars.preview', 'x/id_rsa', 'x/secret.pem',
    '.workspace-backups/release/file', '.wrangler/state/db', 'x/runtime/test.json',
    'outputs/file.json', 'data.sqlite', 'credentials.json', 'file.bak', 'node_modules/x/package.json'];
  for (const path of paths) write(path, synthetic);
  git('add', '-f', '.');
  const output = verify(1, '--staged');
  for (const path of paths) assert.ok(output.includes(JSON.stringify(path)), path);
  commit();
  assert.match(verify(1, '--deploy'), /workspace-backups/);
});

test('credential-shaped values in staged environment examples are rejected without reading local overrides', t => {
  const { write, verify, git, clean } = fixture(t);
  write('demo/.env.example', synthetic);
  write('.dev.vars.preview.example', synthetic);
  git('add', '-f', 'demo/.env.example', '.dev.vars.preview.example');
  write('.env.local', synthetic);
  const output = verify(1, '--staged');
  assert.match(output, /demo\/\.env\.example/);
  assert.match(output, /\.dev\.vars\.preview\.example/);
  assert.doesNotMatch(output, /\.env\.local/);
  verify(0, '--ref', clean);
});

test('production assets, tracked review history, question sources and environment examples can stay in Git', t => {
  const { write, verify, git, commit } = fixture(t);
  for (const path of ['public/content/question-banks.js', 'public/factory-review.js', 'public/_headers',
    'public/.well-known/security.txt', 'public/assets/061-phone-backup-help.png',
    'review/old/report.md', 'question-banks/v3/sources.json', 'migrations/001.sql', '.env.example', '.dev.vars.preview.example']) write(path);
  git('add', '.');
  verify(0, '--staged');
  verify(0, '--ref', commit());
  verify(0, '--deploy');
});

test('hooks reject new private materials even when force-added, preserving tracked records', t => {
  const { write, verify, git, commit } = fixture(t);
  const paths = ['review/new/draft.md', 'mapkai-video-factory/packs/new/draft.json'];
  for (const path of paths) write(path);
  write('mapkai-video-factory/packs/old/receipt.json', '{"approved":true}');
  git('add', '-f', '.');
  for (const output of [verify(1, '--staged'), verify(1, '--ref', commit())]) {
    for (const path of paths) assert.ok(output.includes(path));
    assert.doesNotMatch(output, /old\/receipt/);
  }
});

test('published text and release configuration use the same content checks', t => {
  const { write, verify, git } = fixture(t);
  const paths = ['public/_headers', 'public/_redirects', 'public/sitemap.xml', 'public/clip.vtt',
    'public/site.webmanifest', 'functions/route.tsx', 'wrangler.toml'];
  for (const path of paths) write(path, synthetic);
  git('add', '.');
  const staged = verify(1, '--staged');
  const deployed = verify(1, '--deploy');
  for (const path of paths) {
    assert.ok(staged.includes(path), path);
    if (path !== 'wrangler.toml') assert.ok(deployed.includes(path), path);
  }
});

test('direct uploads require the live main commit in the current branch', t => {
  const { verify, git, write, commit, clean } = fixture(t);
  git('remote', 'add', 'origin', '.');
  git('branch', '-M', 'main');
  verify(0, '--local');
  write('public/index.html', 'new release');
  git('add', '.');
  commit();
  git('switch', '-qc', 'stale', clean);
  assert.match(verify(1, '--local'), /integrate the current origin/);
});

test('deployment checks ignored and untracked output, without following symbolic links', t => {
  const { cwd, write, verify } = fixture(t);
  write('.gitignore', '/public/\n');
  const paths = ['public/.git/config', 'public/.env.example', 'public/.dev.vars', 'public/a/review/draft.json',
    'public/question-banks/v2/questions.json', 'public/MAPKAI_QUESTION_BANK_FOR_GPT.txt',
    'public/docs/report.html', 'public/source.map', 'public/scripts/ship.js', 'public/Functions/test.js',
    'public/private.sql', 'public/trace\nrecord.log', 'public/credentials.json', 'public/leak.js'];
  for (const path of paths) write(path, synthetic);
  symlinkSync('../absent', join(cwd, 'public/link'));
  verify(0, '--staged');
  const output = verify(1, '--deploy');
  const rejected = output.trim().split('\n').slice(1).map(line => JSON.parse(line));
  for (const path of [...paths, 'public/link']) {
    assert.ok(rejected.some(item => item === path || path.startsWith(item + '/')), path);
  }
});

test('deployment checks untracked and linked Functions inputs but permits normal route source', t => {
  const { cwd, write, verify, git } = fixture(t);
  write('functions/api/route.ts');
  write('functions/api/_shared/helper.mjs');
  verify(0, '--deploy');
  write('functions/.dev.vars', synthetic);
  write('functions/notes.md');
  write('functions/api/index.js', synthetic);
  symlinkSync('absent', join(cwd, 'functions/link'));
  const output = verify(1, '--deploy');
  for (const path of ['functions/.dev.vars', 'functions/notes.md', 'functions/api/index.js', 'functions/link']) {
    assert.ok(output.includes(JSON.stringify(path)), path);
  }
  git('add', 'functions/link');
  assert.match(verify(1, '--staged'), /functions\/link/);
});

test('staged and committed public symlinks never become release assets', t => {
  const { cwd, git, verify, commit } = fixture(t);
  symlinkSync('index.html', join(cwd, 'public/link.html'));
  git('add', 'public/link.html');
  assert.match(verify(1, '--staged'), /public\/link\.html/);
  assert.match(verify(1, '--ref', commit()), /public\/link\.html/);
});

test('ignore rules retain tracked reviews and allow product work', t => {
  const { cwd, git, write } = fixture(t);
  write('review/old.md');
  git('add', 'review/old.md');
  copyFileSync(new URL('../.gitignore', import.meta.url), join(cwd, '.gitignore'));
  const ignored = ['.workspace-backups/example', 'outputs/test', '.env.local', '.env.pdc.local', '.ssh/config', '.aws/config', '.gnupg/test', 'mapkai-video-factory/runtime/file', 'mapkai-video-factory/packs/new/file', 'a/.dev.vars.preview', 'review/new.md', '.pnpm-store/foo'];
  assert.deepEqual(git('check-ignore', ...ignored, 'review/old.md', 'question-banks/new/plan.md',
    'public/content/question-banks.js', '.env.example', '.dev.vars.example').split('\n'), ignored);
});

test('missing refs, missing deployment output and unexpected options fail closed', t => {
  const { cwd, verify } = fixture(t);
  verify(2, '--ref', 'f'.repeat(40));
  verify(2, '--ref', '--help');
  verify(2, '--deploy', '--staged');
  rmSync(join(cwd, 'public'), { recursive: true });
  verify(2, '--deploy');
});
