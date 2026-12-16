// One build entry keeps public pages on the same shell and source versions.
import { cp } from 'node:fs/promises';
import { buildQuestionBanks } from './build-question-banks.mjs';
import { checkMapMirrors, syncMapMirrors } from './check-map-mirrors.mjs';
const root = new URL('../', import.meta.url);
await import('./build-finance-pages.mjs');
await import('./build-speaking.mjs');
await import('./build-toolbox.mjs');
await import('./build-music.mjs');
await import('./build-field-fable-assets.mjs');
buildQuestionBanks();
await import('./build-article-share.mjs');
for (const file of ['assets/mapkai-compass-summit.jpg', 'assets/mapkai-compass-summit-square.jpg', 'content-share.js', 'content-share.css', 'shared-work.js']) {
  await cp(new URL(file, root), new URL(`public/${file}`, root));
}
for (const file of ['site-shell.css', 'site-shell.js', 'home-toolbox.css', 'home-toolbox.js', 'map-progress.js', 'subject-practice.js', 'script.js', 'styles.css', 'finance-course.js', 'factory-review.html', 'factory-review.js']) {
  await cp(new URL(file, root), new URL(`public/${file}`, root));
}
await syncMapMirrors();
await import('./update-asset-version.js');
await checkMapMirrors();
console.log('Built all public UI with shared navigation, themes, and versioned assets.');
