import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../script.js', import.meta.url), 'utf8');
const code = [
  source.slice(source.indexOf('function normalizeRatingSummary('), source.indexOf('function makeRatingArticle(')),
  source.slice(source.indexOf('function storyRatingQueue('), source.indexOf('function getStoryFieldCodes(')),
].join('\n');
const tick = () => new Promise(resolve => setImmediate(resolve));
function page(saved = new Map(), locks) {
  const requests = [];
  const storage = { getItem: key => saved.get(key), setItem: (key, value) => saved.set(key, value) };
  const ctx = vm.createContext({
    AbortSignal, crypto, URLSearchParams, localStorage: storage, browserStorage: storage, navigator: { locks },
    storyRatingsKey: 'ratings', storyRatingQueues: new Map(), storyRatingSummaries: {}, storyRatingTopList: [],
    window: { location: { pathname: '/article' } }, currentLanguage: 'zh',
    arePublicArticlesVisible: () => true, getRateableArticleById: () => ({}), getVisitorId: () => 'synthetic-only',
    renderStoryRatingPanels() {}, renderTopRatedStories() {},
    fetch(url, { body }) {
      return new Promise(resolve => requests.push({
        body: body && JSON.parse(body),
        finish(data, status = 200) { return resolve(Response.json(data, { status })); },
      }));
    },
  });
  vm.runInContext(code, ctx);
  return { ctx, requests };
}
const receipt = rating => ({ ok: true, userRating: rating, summary: { storyId: 'a', averageRating: rating, ratingCount: 1 } });

test('write order is serialized, intermediate choices coalesce, stale GET cannot overwrite 5', async () => {
  const saved = new Map();
  const { ctx, requests } = page(saved);
  const old = ctx.syncStoryRatingForArticle('a');
  const writing = ctx.rateStory('a', 1);
  ctx.rateStory('a', 3); ctx.rateStory('a', 5);
  assert.equal(requests.length, 2);
  assert.equal(requests[1].body.rating, 1);
  assert.equal(ctx.getUserStoryRating('a'), 5);
  assert.equal(ctx.getStoryRatingStatus('a'), 'ratingSyncing');
  requests[1].finish(receipt(1)); await tick();
  assert.equal(requests.length, 3);
  assert.equal(requests[2].body.rating, 5);
  assert.equal(ctx.getUserStoryRating('a'), 5);
  requests[2].finish(receipt(5)); await writing;
  requests[0].finish({ ok: true, userRatings: { a: 1 }, summaries: [receipt(1).summary] });
  assert.equal(await old, false);
  assert.equal(ctx.getStoryRatingStatus('a'), 'ratingSaved');
  assert.equal(ctx.storyRatingSummaries.a.averageRating, 5);
  assert.equal(page(saved).ctx.getUserStoryRating('a'), 5);
});

test('failed or unconfirmed writes survive reload with retry for this article only', async () => {
  const saved = new Map();
  const { ctx, requests } = page(saved);
  const first = ctx.rateStory('a', 5);
  requests[0].finish({ ok: false }, 503); await first;
  assert.equal(ctx.getStoryRatingStatus('a'), 'ratingPending');
  assert.equal(ctx.getStoryRatingStatus('b'), '');
  const next = page(saved);
  assert.equal(await next.ctx.syncStoryRatingForArticle('a'), false);
  assert.equal(next.ctx.getUserStoryRating('a'), 5);
  const retry = next.ctx.rateStory('a', 5);
  next.requests[0].finish(receipt(1)); await retry;
  assert.equal(next.ctx.getStoryRatingStatus('a'), 'ratingPending');
  const final = next.ctx.rateStory('a', 5);
  next.requests[1].finish(receipt(5)); await final;
  assert.equal(next.ctx.getStoryRatingStatus('a'), 'ratingSaved');
});

test('two tabs sharing a Web Lock send one write at a time', async () => {
  const saved = new Map();
  let end = Promise.resolve();
  const locks = { request(key, operation) { end = end.then(operation); return end; } };
  const x = page(saved, locks), y = page(saved, locks);
  const first = x.ctx.rateStory('a', 1); await tick();
  const second = y.ctx.rateStory('a', 5); await tick();
  assert.equal(y.requests.length, 0);
  x.requests[0].finish(receipt(1)); await first; await tick();
  assert.equal(y.requests.length, 1);
  y.requests[0].finish(receipt(5)); await second;
  assert.equal(x.ctx.getUserStoryRating('a'), 5);
});
