// Run with Node and Playwright. Keep the real dock, audio clocks and Web Audio
// engine, but serve a local audio fixture so this never registers a song play.
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { chromium } from 'playwright';

const root = resolve(process.argv[2] || 'public');
const tracks = [1, 2].map(n => {
  const id = `10000000-0000-4000-8000-00000000000${n}`;
  return { id, title: `Track ${n}`, url: `/api/music/audio?id=${id}` };
});
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  for (const musicFirst of [true, false]) {
    const page = await browser.newPage({ viewport: musicFirst ? { width: 390, height: 844 } : { width: 1280, height: 900 } });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.setDefaultTimeout(8000);
    await page.route('**/*', route => {
      const { pathname } = new URL(route.request().url());
      if (pathname === '/api/music/tracks') return route.fulfill({ json: { tracks } });
      if (pathname === '/api/music/audio') return route.fulfill({
        path: resolve(root, 'toolbox/metronome/audio/beep-180-60min-v1.m4a'), contentType: 'audio/mp4',
      });
      if (pathname.startsWith('/api/')) return route.fulfill({ json: {} });
      return route.fulfill({ path: resolve(root, '.' + pathname + (pathname.endsWith('/') ? 'index.html' : '')) });
    });
    // Chromium has MediaSession but may lack Safari's separate audio session.
    await page.addInitScript(() => Object.defineProperty(navigator, 'audioSession', { value: { type: 'auto' } }));
    await page.goto('https://mapkai.test/toolbox/metronome/' + (musicFirst ? '' : 'en/'));
    const play = page.locator('#play');
    const music = page.locator('#music-dock-mini-play');
    const startMusic = async () => {
      await music.click();
      await page.waitForFunction(() => window.MapKAIMusicDock.snapshot().playing && !window.MapKAIMusicDock.snapshot().pending);
    };
    const startClicks = async () => {
      const previous = await page.locator('#beat-count').textContent();
      await play.click();
      await page.waitForFunction(previous => document.getElementById('beat-count').textContent !== previous, previous);
    };
    if (musicFirst) { await startMusic(); await startClicks(); }
    else { await startClicks(); await startMusic(); }

    const clocks = () => page.evaluate(() => ({
      seconds: document.querySelector('#mapkai-music-dock audio').currentTime,
      beats: Number(document.getElementById('beat-count').textContent),
      title: navigator.mediaSession.metadata?.title,
      state: navigator.mediaSession.playbackState,
      session: navigator.audioSession.type,
      music: window.MapKAIMusicDock.snapshot().playing,
      clicks: document.getElementById('play').getAttribute('aria-pressed') === 'true',
      native: !document.getElementById('background-audio').paused,
    }));
    const before = await clocks();
    assert.ok(before.music && before.clicks && !before.native, JSON.stringify(before));
    assert.equal(before.session, 'playback');
    assert.equal(await page.locator('#cadence').inputValue(), '180');
    await page.waitForFunction(n => Number(document.getElementById('beat-count').textContent) >= n + 4, before.beats);
    assert.ok((await clocks()).seconds > before.seconds + 0.6);
    await page.locator('#increase').click();
    await page.locator('[name=tone][value=beep]').check();
    await play.click();
    await page.locator('#reset').click();
    const reset = await clocks();
    assert.ok(reset.music && !reset.clicks && reset.beats === 0);
    assert.equal(reset.title, before.title);
    assert.equal(reset.state, 'playing');
    await startClicks();
    await page.locator('#music-dock-mini-next').click();
    await page.waitForFunction(title => navigator.mediaSession.metadata?.title !== title && window.MapKAIMusicDock.snapshot().playing, before.title);
    await music.click();
    const paused = await clocks();
    assert.ok(!paused.music && paused.clicks);
    await page.waitForFunction(n => Number(document.getElementById('beat-count').textContent) > n, paused.beats);

    // Explicit lock-screen playback still uses the long native track. Starting
    // music afterwards must give its system controls and title back to the dock.
    await page.locator('[name=play-mode][value=lock]').check();
    await play.click();
    await page.waitForFunction(() => document.getElementById('background-audio').currentTime > 0.1);
    assert.match((await clocks()).title, /节拍器|Metronome/);
    await startMusic();
    await page.waitForFunction(() => document.getElementById('play').getAttribute('aria-pressed') === 'false');
    await page.locator('[name=play-mode][value=mix]').check();
    await startClicks();
    const resumed = await clocks();
    assert.ok(resumed.music && resumed.clicks && !resumed.native, JSON.stringify(resumed));
    assert.match(resumed.title, /^Track /);
    assert.equal(resumed.state, 'playing');
    assert.deepEqual(errors, []);
    console.log(musicFirst ? 'Music first (zh, mobile)' : 'Clicks first (en, desktop)', 'passed');
    await page.close();
  }
} finally {
  await browser.close();
}
