import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import vm from 'node:vm';
import pages from '../functions/_shared/search-pages.js';
import articles from '../functions/_shared/article-share-data.js';

const read = file => readFileSync(new URL('../' + file, import.meta.url));
const html = read('public/index.html').toString();
const js = read('public/script.js').toString();
const site = 'https://www.mapkai.com';
const meta = key => html.match(new RegExp('<meta\\s+(?:name|property)="' + key + '"\\s+content="([^"]+)"'))?.[1];

test('the homepage declares the approved square and wide images and permits its structured data', () => {
  for (const file of ['index.html', 'script.js', 'manifest.json', 'sitemap.xml',
    'assets/mapkai-compass-summit-square.jpg', 'assets/mapkai-compass-summit.jpg']) {
    assert.deepEqual(read(file), read('public/' + file), file);
  }
  const ld = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1];
  const digest = createHash('sha256').update(ld).digest('base64');
  assert.ok(read('public/_headers').toString().split('script-src ')[1].split(';')[0].includes("'sha256-" + digest + "'"));
  const graph = JSON.parse(ld)['@graph'];
  const item = type => graph.find(node => node['@type'] === type);
  assert.equal(item('WebSite').name, 'MapKAI');
  assert.equal(item('Organization').logo.url, site + '/assets/icons/icon-512.png');
  const linkedIn = 'https://www.linkedin.com/company/mapkai/';
  assert.ok(item('Organization').sameAs.includes(linkedIn));
  const about = html.split('data-page="/about"')[1].split('data-page=')[0];
  assert.ok(about.includes('href="' + linkedIn + '"'));
  assert.equal(item('WebPage').primaryImageOfPage.url, site + '/assets/mapkai-compass-summit-square.jpg');
  assert.equal(meta('og:image'), site + '/assets/mapkai-compass-summit.jpg');
  assert.equal(meta('twitter:image'), meta('og:image'));
  assert.equal(meta('twitter:image:alt'), meta('og:image:alt'));
  assert.equal(item('WebPage').name, meta('og:title'));
  assert.equal(item('WebPage').description, meta('description'));
  assert.match(meta('robots'), /max-image-preview:large/);
  assert.doesNotMatch(js + html, /mapkai-og-image\.png/);
});

test('direct loads and browser navigation agree on titles, descriptions, URLs and indexing rules', () => {
  const values = {};
  const document = { querySelector: key => ({ setAttribute(_, value) { values[key] = value; } }) };
  const ctx = vm.createContext({ document, getAllRateableArticles: () => [] });
  vm.runInContext(js.match(/^const routeMeta = \{[\s\S]*?^\};/m)[0] + '\n' +
    js.match(/^function updateRouteMeta\(route\) \{[\s\S]*?^\}/m)[0], ctx);
  ctx.updateRouteMeta('/toolbox/pdc/session');
  assert.equal(values['meta[name="robots"]'], 'noindex, nofollow');
  for (const [path, page] of Object.entries({ ...pages, '/': {title: meta('og:title'), description: meta('description')} })) {
    ctx.updateRouteMeta(path);
    assert.equal(document.title, page.title);
    assert.equal(values['meta[name="description"]'], page.description);
    assert.equal(values['meta[name="robots"]'], meta('robots'));
    assert.equal(values['link[rel="canonical"]'], site + path);
    assert.equal(values['meta[property="og:url"]'], site + path);
  }
  assert.equal(document.title, html.match(/<title>(.+)<\/title>/)[1]);
});

test('the sitemap only includes public routes and reciprocal translations of admitted articles', () => {
  const expected = new Set(['/', ...Object.keys(pages), '/mcp', '/mcp?lang=zh']);
  for (const path of Object.keys(articles)) {
    if (!/^\/(concept-fables|lens-stories)\//.test(path)) continue;
    for (const lang of ['en', 'zh']) expected.add(path + '?lang=' + lang);
  }
  const entries = read('public/sitemap.xml').toString().matchAll(/<url>([\s\S]*?)<\/url>/g);
  for (const [, entry] of entries) {
    const loc = new URL(entry.match(/<loc>(.*?)<\/loc>/)[1]);
    assert.equal(loc.origin, site);
    assert.ok(expected.delete(loc.pathname + loc.search), loc.href);
    assert.doesNotMatch(loc.pathname, /^\/(?:api|admin|founder|internal|fields|categories|toolbox|learning|emba|pdc)(?:\/|$)/);
    if (articles[loc.pathname]) {
      for (const lang of ['en','zh']) {
        assert.ok(entry.includes('hreflang="' + lang + '" href="' + site + loc.pathname + '?lang=' + lang + '"'));
      }
    }
  }
  assert.equal(expected.size, 0);
});
