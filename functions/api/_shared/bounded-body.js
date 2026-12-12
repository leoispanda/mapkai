function tooLarge() {
  return Object.assign(new Error('Request body is too large.'), { status: 413 });
}

// Bound the actual body as well as Content-Length; chunked requests cannot
// bypass the limit or allocate arbitrary amounts of Worker memory.
export async function readBoundedBody(request, maximum) {
  const suppliedLength = request.headers.get('Content-Length');
  if (suppliedLength !== null && (!/^\d+$/.test(suppliedLength) || Number(suppliedLength) > maximum)) {
    await request.body?.cancel().catch(() => {});
    throw tooLarge();
  }
  const chunks = [];
  let size = 0;
  if (request.body) {
    const reader = request.body.getReader();
    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > maximum) {
          await reader.cancel().catch(() => {});
          throw tooLarge();
        }
        chunks.push(value);
      }
    } finally { reader.releaseLock(); }
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return bytes;
}
