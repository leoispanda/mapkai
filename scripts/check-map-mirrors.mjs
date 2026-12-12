import { execFileSync } from 'node:child_process';
import { cp, readFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const root = new URL('../', import.meta.url);
const maps = ['map3d.js', 'map3d-flora.js', 'map3d-terrain.js', 'map3d.css'];

export async function syncMapMirrors() {
  for (const file of maps) await cp(new URL(file, root), new URL('public/' + file, root));
}

export async function checkMapMirrors({ staged = false } = {}) {
  const contents = file => staged
    ? execFileSync('git', ['show', ':' + file], { cwd: fileURLToPath(root) })
    : readFile(new URL(file, root));
  for (const file of maps) {
    const source = await contents(file);
    const mirror = await contents('public/' + file);
    if (!source.equals(mirror)) throw new Error(`Map asset differs: ${file} and public/${file}`);
  }
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  await checkMapMirrors({ staged: process.argv.includes('--staged') });
}
