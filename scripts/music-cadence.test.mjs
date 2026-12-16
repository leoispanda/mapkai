import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

const source = await readFile(new URL('../music/cadence.js', import.meta.url), 'utf8');
const location = new URL('https://mapkai.test/music/');
const track = '/api/music/audio?id=5acde69b-c30b-4b39-8b76-b544737135f5';

// Only the network and codec are simulated. Inspect the final WAV bytes produced
// by the browser module, including the last partial second and channel order.
function harness({ audio, webkit, response, decode, globals } = {}) {
  const requests = [];
  class Decoder {
    constructor(...args) { assert.deepEqual(args, [1, 1, 44100]); }
    decodeAudioData(bytes, success) {
      assert.equal(bytes.byteLength, 3);
      if (webkit) { queueMicrotask(() => success(audio)); return; }
      return decode ? decode() : Promise.resolve(audio);
    }
  }
  const scope = vm.createContext({
    location, URL, Blob, DOMException, document: { hidden: false }, setTimeout,
    [webkit ? 'webkitOfflineAudioContext' : 'OfflineAudioContext']: Decoder,
    fetch: async (url, options) => {
      requests.push({ url, options });
      return response || new Response('mp3', { headers: { 'Content-Type': 'audio/mpeg' } });
    },
    ...globals,
  });
  vm.runInContext(source, scope);
  return { render: scope.MapKAIMusicCadence.render, requests };
}

function pcm(rate, ...channels) {
  return { sampleRate: rate, numberOfChannels: channels.length, length: channels[0].length, getChannelData: index => channels[index] };
}

test('one WAV preserves stereo, duration and native seek offsets with three woodblocks per second', async () => {
  const rate = 44100, frames = 2 * rate + 9876;
  const left = new Float32Array(frames).fill(1);
  const right = new Float32Array(frames).fill(-1);
  left[rate + 5000] = 0.25;
  const { render, requests } = harness({ audio: pcm(rate, left, right) });
  assert.equal(requests.length, 0);
  const blob = await render(track);
  assert.equal(requests.length, 1);
  assert.equal(requests[0].url, location.origin + track);
  assert.equal(requests[0].options.redirect, 'error');
  assert.equal(requests[0].options.mode, 'same-origin');
  assert.equal(blob.type, 'audio/wav');
  const file = Buffer.from(await blob.arrayBuffer());
  assert.equal(file.byteLength, 44 + 4 * frames);
  assert.equal(file.toString('ascii', 0, 4), 'RIFF');
  assert.equal(file.readUInt32LE(4), file.length - 8);
  assert.equal(file.toString('ascii', 8, 16), 'WAVEfmt ');
  assert.equal(file.readUInt32LE(16), 16);
  assert.equal(file.readUInt16LE(20), 1);
  assert.equal(file.readUInt16LE(22), 2);
  assert.equal(file.readUInt32LE(24), rate);
  assert.equal(file.readUInt32LE(28), rate * 4);
  assert.equal(file.readUInt16LE(32), 4);
  assert.equal(file.readUInt16LE(34), 16);
  assert.equal(file.toString('ascii', 36, 40), 'data');
  assert.equal(file.readUInt32LE(40), 4 * frames);
  const pulses = [];
  let last = -Infinity;
  for (let i = 0; i < frames; i++) {
    const l = file.readInt16LE(44 + 4 * i), r = file.readInt16LE(46 + 4 * i);
    assert.ok(l < 32767 && r > -32767, 'full-scale inputs still have room for clicks');
    const click = l - 0.76 * left[i] * 32767;
    assert.ok(Math.abs((r - 0.76 * right[i] * 32767) - click) < 1.01, 'same click in both channels');
    if (Math.abs(click) > 1 && i - last > rate / 10) { pulses.push(i); last = i; }
  }
  assert.deepEqual(pulses, [1, 14701, 29401, 44101, 58801, 73501, 88201]);
  assert.equal(left[rate + 5000], 0.25);
});

test('WebKit callback decoder, mono and nonintegral frames per beat do not drift or wrap', async () => {
  const rate = 8000, samples = new Float32Array(rate * 6 + 400);
  samples[500] = 2;
  samples[501] = -2;
  const { render } = harness({ webkit: true, audio: pcm(rate, samples) });
  const file = Buffer.from(await (await render(location.origin + track)).arrayBuffer());
  assert.equal(file.readUInt16LE(22), 1);
  assert.equal(file.length, 44 + samples.length * 2);
  const value = index => file.readInt16LE(44 + index * 2);
  assert.equal(value(500), 32767);
  assert.equal(value(501), -32767);
  for (let beat = 0; beat <= 18; beat++) {
    const start = Math.round(beat * rate / 3);
    assert.equal(value(start), 0);
    assert.notEqual(value(start + 1), 0);
    assert.equal(value(start + 360), 0);
  }
});

test('rejects foreign, credentialed, ambiguous or non-catalog URLs before any fetch', async () => {
  const { render, requests } = harness();
  for (const url of ['https://other.test' + track, 'https://name@mapkai.test' + track, track + '&id=1', track + '#x',
    track.replace('audio', 'tracks'), '/api/music/audio?id=no', 'blob:https://mapkai.test/123']) {
    await assert.rejects(render(url), /Invalid song URL/);
  }
  await assert.rejects(render(track, { duration: 301 }), /too long/);
  assert.equal(requests.length, 0);
});

test('rejects partial, oversized, empty or non-audio responses, unsupported decoding and long PCM', async () => {
  for (const response of [
    new Response('mp3', { status: 206, headers: { 'Content-Type': 'audio/mpeg' } }),
    new Response('mp3', { headers: { 'Content-Type': 'audio/mpeg', 'Content-Length': String(26 * 1024 * 1024) } }),
    new Response('', { headers: { 'Content-Type': 'audio/wav' } }),
    new Response('<html>'),
  ]) await assert.rejects(harness({ response }).render(track), /unavailable|size/);
  const { render, requests } = harness({ globals: { OfflineAudioContext: undefined } });
  await assert.rejects(render(track), /decoding unavailable/);
  assert.equal(requests.length, 0);
  for (const audio of [{ length: 44100 * 301, numberOfChannels: 2, sampleRate: 44100 },
    { length: 100, numberOfChannels: 6, sampleRate: 44100 }]) {
    await assert.rejects(harness({ audio }).render(track), /Unsupported/);
  }
});

test('cancellation prevents fetching or publishing a late decode or partially encoded mix', async () => {
  const early = new AbortController();
  early.abort();
  const cold = harness();
  await assert.rejects(cold.render(track, { signal: early.signal }), { name: 'AbortError' });
  assert.equal(cold.requests.length, 0);

  const late = new AbortController();
  const pending = harness({ decode: () => { late.abort(); return Promise.resolve(null); } });
  await assert.rejects(pending.render(track, { signal: late.signal }), { name: 'AbortError' });
  assert.equal(pending.requests[0].options.signal, late.signal);

  const active = new AbortController();
  let now = 0;
  const encoding = harness({ audio: pcm(8000, new Float32Array(16000)), globals: {
    Date: { now: () => now += 20 },
    setTimeout: done => { active.abort(); done(); },
  } });
  await assert.rejects(encoding.render(track, { signal: active.signal }), { name: 'AbortError' });
});
