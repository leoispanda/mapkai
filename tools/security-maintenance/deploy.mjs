import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Only the account owner should deploy. Keep the destination address out of
// the public repository, command arguments, bundle, and terminal output.
const root = fileURLToPath(new URL('../../', import.meta.url));
const wrangler = process.env.WRANGLER_BIN || 'wrangler';
const options = { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] };
const worker = 'mapkai-security-maintenance';
const account = 'ad22db3a94b7b8825c077d23e0f521a3';
const [mode, ...rest] = process.argv.slice(2);
if (rest.length || !['--dry-run', '--pause', '--enable'].includes(mode)) {
  throw new Error('Choose --dry-run, --pause or --enable.');
}
const work = join(root, '.wrangler');
mkdirSync(work, { recursive: true, mode: 0o700 });
const tmp = mkdtempSync(join(work, 'maintenance-'));
const config = join(tmp, 'wrangler.json');
const dry = mode === '--dry-run';
let destination;
try {
  const who = dry ? null : JSON.parse(execFileSync(wrangler, ['whoami', '--json'], options));
  if (!dry && (!who.loggedIn || !who.accounts.some(a => a.id === account)
      || !/^[^\s@]+@[^\s@]+$/.test(who.email || ''))) throw new Error('Confirm the deployment account.');
  destination = dry ? 'offline@example.invalid' : who.email;
  const settings = {
    name: worker,
    account_id: account,
    main: '../../tools/security-maintenance/worker.mjs',
    compatibility_date: '2026-12-19',
    workers_dev: false, preview_urls: false, routes: [],
    // Offset from the top of the hour and midnight counter rollover.
    triggers: { crons: mode === '--pause' ? [] : ['3,13,23,33,43,53 * * * *'] },
    observability: { enabled: true, logs: { enabled: true }, traces: { enabled: true } },
    d1_databases: [
      { binding: 'MAPKAI_DB', database_name: 'mapkai', database_id: '842bbe82-191d-47a7-b6b6-59f5d0c98756' },
      { binding: 'CLOUDFLARE_COST_DB', database_name: 'cloudflare-cost-guard', database_id: '3bd3d71b-196b-462c-9b19-6a19e8b6255b' },
    ],
    send_email: [{ name: 'OWNER_ALERT', destination_address: destination }],
  };
  writeFileSync(config, JSON.stringify(settings), { mode: 0o600, flag: 'wx' });
  const args = ['deploy', '--config', config];
  if (dry) args.push('--dry-run', '--outdir', join(tmp, 'bundle'));
  const output = execFileSync(wrangler, args, options);
  console.log(worker, mode, 'completed', output.match(/Current Version ID: [\da-f-]+/i)?.[0] || '');
} catch (error) {
  const err = String(error.stderr || error.message).replace(/[^\s]+@[^\s]+/g, '[redacted]');
  console.error(err.slice(-1200));
  process.exitCode = 1;
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
