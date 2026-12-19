import { execFileSync } from 'node:child_process';
import { lstatSync, readFileSync, readdirSync } from 'node:fs';

// Run at the repository root. Check the index or commit as a whole, not just
// a diff. Check untracked deploy inputs in both public/ and functions/.
const localOnly = /^(?:\.git|\.svn|\.hg|\.workspace-backups|backups?|\.aws|\.ssh|\.gnupg|\.wrangler|\.codex|\.pnpm-store|node_modules|\.cache|\.venv|__pycache__|runtime|browser-profile|playwright-downloads|playwright-report|test-results|secrets?|credentials)$/i;
const localFile = /^(?:\.ds_store|\.npmrc|\.netrc|\.pypirc|id_(?:rsa|ed25519|ecdsa|dsa)(?:\.pub)?|(?:credentials|secrets?|private[-_]?key|service[-_]?account|application_default_credentials)(?:[._-].*)?|npm-debug\.log.*)$|(?:\.(?:pem|key|p8|ppk|p12|pfx|jks|keystore|kdbx|sqlite3?|db|bak|backup|orig|swp|log)(?:[.-].*)?|~)$/i;
const internal = /^(?:docs?|review|reviews|question-banks?|candidates?|scripts|src|tools|skills|functions|migrations|mapkai-video-factory|private|internal|outputs|generated_images|tests?|fixtures)$/i;
const internalFile = /^(?:mapkai_memory|mapkai_question_bank_for_gpt|data_map|agents|claude|readme|server\.js|wrangler\.(?:toml|jsonc?)|package(?:-lock)?\.json|pnpm-lock\.yaml|yarn\.lock|_worker\.js)(?:\..*)?$|\.(?:md|mdx|sql|csv|tsv|py|sh|mjs|cjs|ts|tsx|map|tar|tgz|gz|zip|7z|rar)$/i;
const envExample = /^\.(?:env|dev\.vars)(?:\.[\w-]+)*\.example$/i;
const deployed = /^(?:public|functions)(?:[\\/]|$)/i;
const blocked = new Set();

function forbidden(path) {
  const parts = path.split(/[\\/]/);
  const shipped = deployed.test(path);
  if (/^(?:outputs|generated_images)$/i.test(parts[0])) return true;
  return parts.some((name, i) => {
    if (localOnly.test(name) || localFile.test(name)) return true;
    if (/^\.(?:env|dev\.vars)(?:\.|$)|\.env$/i.test(name)) {
      return shipped || !envExample.test(name);
    }
    if (!shipped || i === 0) return false;
    if (name.startsWith('.') && name !== '.well-known') return true;
    if (/^functions$/i.test(parts[0]) && /\.(?:mjs|cjs|ts|tsx)$/i.test(name)) return false;
    return internal.test(name) || internalFile.test(name);
  });
}

// Limited to website source and published text. Never inspect a rejected path,
// private review material, local environment files or the contents of a link.
const token = /-----BEGIN (RSA |EC |OPENSSH |DSA |ENCRYPTED )?PRIVATE KEY-----|gh[pousr]_[A-Za-z0-9]{36}|github_pat_[A-Za-z0-9_]{80,}|sk-(proj-|svcacct-|ant-)[A-Za-z0-9_-]{40,}|AIza[A-Za-z0-9_-]{35}|xox[baprs]-[A-Za-z0-9-]{25,}/;
function inspectText(path) {
  return /^public\/(?:_headers|_redirects)$/i.test(path)
    || /^(?:(?:public|functions|scripts|music|learning|speaking|toolbox)\/.*|[^/]+)\.(?:[cm]?js|[jt]sx?|html|css|svg|jsonc?|txt|toml|xml|vtt|webmanifest|ya?ml)$/i.test(path);
}

function git(args) {
  return execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 32 * 1024 * 1024 });
}

function checkGit(ref) {
  // Keep the existing public record editable. Do not let a forced add publish
  // a new review draft or video pack. A shallow Pages checkout may have no
  // parent, so the index and pre-push checks enforce this before upload.
  const dirs = ['review/', 'mapkai-video-factory/packs/'];
  const additions = ['--no-renames', '--diff-filter=A', '--name-only', '-z', '--', ...dirs];
  if (!ref) {
    for (const path of git(['diff', '--cached', ...additions]).split('\0')) if (path) blocked.add(path);
  } else {
    const [, parent] = git(['rev-list', '--parents', '-1', ref]).trim().split(' ');
    if (parent) {
      for (const path of git(['diff', parent, ref, ...additions]).split('\0')) if (path) blocked.add(path);
    }
  }
  const listing = git(ref ? ['ls-tree', '-rz', ref] : ['ls-files', '--stage', '-z']);
  const textFiles = [];
  for (const record of listing.split('\0')) {
    if (!record) continue;
    const tab = record.indexOf('\t');
    const [mode, , stage] = record.slice(0, tab).split(' ');
    const path = record.slice(tab + 1);
    if (!ref && stage !== '0') throw new Error('Unmerged index');
    if (forbidden(path) || (deployed.test(path) && !/^100(?:644|755)$/.test(mode))) {
      blocked.add(path);
    } else if (mode.startsWith('100') && (inspectText(path) || envExample.test(path.split('/').at(-1)))) {
      textFiles.push(path);
    }
  }

  // -l returns names only. Literal pathspecs keep filenames out of glob syntax.
  for (let i = 0; i < textFiles.length; i += 128) {
    const paths = textFiles.slice(i, i + 128).map(path => ':(literal)' + path);
    let matches;
    try {
      matches = git(['grep', '-IlzE', '-e', token.source, ...(ref ? [ref] : ['--cached']), '--', ...paths]);
    } catch (error) {
      if (error.status === 1) continue; // git grep found no matches
      throw error;
    }
    for (const path of matches.split('\0')) {
      if (path) blocked.add(ref ? path.slice(ref.length + 1) : path);
    }
  }
}

function checkOutput(path) {
  if (forbidden(path)) return blocked.add(path);
  const info = lstatSync(path);
  if (info.isDirectory()) {
    for (const name of readdirSync(path)) checkOutput(path + '/' + name);
  } else if (path === 'public' || path === 'functions' || !info.isFile() || (inspectText(path) && token.test(readFileSync(path, 'utf8')))) {
    blocked.add(path);
  }
}

const [mode, ref, ...extra] = process.argv.slice(2);
try {
  if (mode === '--local' && ref === undefined) {
    // Local Wrangler uploads bypass the Pages Git integration and can otherwise
    // replace production with a snapshot from a stale working tree.
    const [main] = git(['ls-remote', '--exit-code', 'origin', 'refs/heads/main']).split(/\s/);
    try {
      git(['merge-base', '--is-ancestor', main, 'HEAD']);
    } catch {
      console.error('Local deployment stopped. Fetch and integrate the current origin/main before building.');
      process.exit(1);
    }
  }
  else if (mode === '--staged' && ref === undefined) checkGit();
  else if (mode === '--ref' && !extra.length && /^(?:HEAD|[0-9a-f]{7,64})$/i.test(ref ?? '')) checkGit(ref);
  else if (mode === '--deploy' && ref === undefined) {
    checkGit('HEAD');
    checkOutput('public');
    if (lstatSync('functions', { throwIfNoEntry: false })) checkOutput('functions');
  } else {
    throw new Error('Unexpected arguments');
  }
  if (blocked.size) {
    console.error('Release blocked. Inspect these paths privately.');
    for (const path of [...blocked].sort()) console.error(JSON.stringify(path));
    process.exitCode = 1;
  } else {
    console.log('Release file checks passed', mode);
  }
} catch {
  // Avoid printing Git output, file contents or untrusted command arguments.
  console.error('Could not verify release files. Run at the repository root with --local, --staged, --ref <SHA> or --deploy.');
  process.exitCode = 2;
}
