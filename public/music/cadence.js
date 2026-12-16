// Render one native audio source so clicks and music share the same playback
// clock, including while the page is suspended or the listener seeks.
(() => {
  'use strict';
  const maxBytes = 25 * 1024 * 1024; // The public Music upload limit.
  const maxSeconds = 300;
  const trackQuery = /^\?id=[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;

  function checkAbort(signal) {
    if (signal?.aborted) throw signal.reason || new DOMException('Mix cancelled', 'AbortError');
  }

  async function decode(source, signal) {
    const url = new URL(source, location.href);
    if (url.origin !== location.origin || url.username || url.password || url.hash
      || url.pathname !== '/api/music/audio' || !trackQuery.test(url.search)) throw new Error('Invalid song URL');
    const Decoder = globalThis.OfflineAudioContext || globalThis.webkitOfflineAudioContext;
    if (!Decoder) throw new Error('Offline audio decoding unavailable');
    const response = await fetch(url.href, { mode: 'same-origin', redirect: 'error', signal });
    if (response.status !== 200 || Number(response.headers.get('Content-Length')) > maxBytes
      || !/^audio\//i.test(response.headers.get('Content-Type') || '')) {
      await response.body?.cancel();
      throw new Error('Recording unavailable or too large');
    }
    const bytes = await response.arrayBuffer();
    checkAbort(signal);
    if (!bytes.byteLength || bytes.byteLength > maxBytes) throw new Error('Invalid recording size');
    // The one-frame offline context only decodes. It never takes the device's
    // audio session from the player. Older WebKit uses success/error callbacks.
    const decoder = new Decoder(1, 1, 44100);
    return new Promise((resolve, reject) => {
      decoder.decodeAudioData(bytes, resolve, reject)?.then(resolve, reject);
    });
  }

  // Match the Toolbox woodblock. Position each of the three clicks from the
  // start of its second so rounding never accumulates across a long recording.
  function clickPattern(rate) {
    const pattern = new Float32Array(rate);
    const length = Math.floor(rate * 0.045);
    for (let i = 0; i < length; i++) {
      const t = i / rate;
      const envelope = Math.min(1, t / 0.0015, (length - 1 - i) / (rate * 0.006)) * Math.exp(-110 * t);
      const wave = (Math.sin(2 * Math.PI * 820 * t) + 0.4 * Math.sin(2 * Math.PI * 1370 * t)) / 1.4;
      for (let beat = 0; beat < 3; beat++) pattern[Math.round(beat * rate / 3) + i] = 0.28 * envelope * wave;
    }
    return pattern;
  }

  function wavHeader(frames, channels, rate) {
    const header = new DataView(new ArrayBuffer(44));
    const frameBytes = 2 * channels;
    const size = frames * frameBytes;
    const tag = (offset, text) => {
      for (let i = 0; i < text.length; i++) header.setUint8(offset + i, text.charCodeAt(i));
    };
    tag(0, 'RIFF');
    header.setUint32(4, 36 + size, true);
    tag(8, 'WAVEfmt ');
    header.setUint32(16, 16, true);
    header.setUint16(20, 1, true); // Linear PCM
    header.setUint16(22, channels, true);
    header.setUint32(24, rate, true);
    header.setUint32(28, rate * frameBytes, true);
    header.setUint16(32, frameBytes, true);
    header.setUint16(34, 16, true);
    tag(36, 'data');
    header.setUint32(40, size, true);
    return header;
  }

  // Leave room for the woodblock (peak ~0.22) and guard against codec overshoot.
  const pcm16 = (sample, click) => Math.round(Math.max(-1, Math.min(1, 0.76 * sample + click)) * 32767);

  async function render(source, { signal, duration } = {}) {
    checkAbort(signal);
    if (duration > maxSeconds) throw new Error('Song too long to mix');
    const audio = await decode(source, signal);
    checkAbort(signal);
    const { length, sampleRate: rate, numberOfChannels: channels } = audio;
    if (![1, 2].includes(channels) || rate < 8000 || rate > 48000 || !length || length > maxSeconds * rate) {
      throw new Error('Unsupported recording length or format');
    }
    const left = audio.getChannelData(0);
    const right = channels === 2 ? audio.getChannelData(1) : null;
    const pattern = clickPattern(rate);
    const parts = [wavHeader(length, channels, rate)];
    // Blob snapshots let us reuse one second of scratch space instead of
    // allocating a second full-length interleaved buffer on mobile.
    const block = new DataView(new ArrayBuffer(rate * channels * 2));
    let lastYield = Date.now();
    for (let start = 0; start < length; start += rate) {
      checkAbort(signal);
      const count = Math.min(rate, length - start);
      let offset = 0;
      for (let i = 0; i < count; i++) {
        block.setInt16(offset, pcm16(left[start + i], pattern[i]), true);
        offset += 2;
        if (right) {
          block.setInt16(offset, pcm16(right[start + i], pattern[i]), true);
          offset += 2;
        }
      }
      parts.push(new Blob([new Uint8Array(block.buffer, 0, offset)]));
      // Let foreground taps cancel preparation without scheduling background beats.
      if (!document.hidden && Date.now() - lastYield >= 16) {
        await new Promise(resolve => setTimeout(resolve, 0));
        lastYield = Date.now();
      }
    }
    checkAbort(signal);
    return new Blob(parts, { type: 'audio/wav' });
  }

  globalThis.MapKAIMusicCadence = Object.freeze({ render });
})();
