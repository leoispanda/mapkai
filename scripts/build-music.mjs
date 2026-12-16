import { cp, mkdir } from 'node:fs/promises';
const root = new URL('../', import.meta.url);
const target = new URL('public/music/', root);
await mkdir(target, { recursive: true });
for (const name of ['index.html', 'preferences.js', 'listening.js', 'lyrics-sync.js', 'tempo.js', 'cadence.js', 'app.js', 'styles.css', 'dock.js', 'dock.css']) {
  await cp(new URL(`music/${name}`, root), new URL(name, target));
}
for (const folder of ['videos', 'bluetooth']) {
  await cp(new URL(`music/${folder}/`, root), new URL(`${folder}/`, target), { recursive: true });
}
console.log('Built MapKAI Music.');
