const maxResponseBytes = 1024 * 1024;

export function pdcProviderError(code, status) {
  const error = new Error(code);
  error.code = code;
  error.status = status;
  return error;
}

export function safePdcProviderError(error) {
  if (/^ASTRA_(CONTEXT_LIMIT|BUDGET_LIMIT|DUPLICATE|UNAVAILABLE|QUOTA|USAGE_PENDING|AUTH|ACCESS|MODEL|FORMAT|REQUEST)$/.test(error?.code || '')) return error;
  if (/^MODEL_(NOT_CONFIGURED|TIMEOUT|RATE_LIMITED|UNAVAILABLE|INVALID_RESPONSE|BLOCKED)$/.test(error?.code || '')) return error;
  const message = String(error?.message || '');
  if (/timeout|abort/i.test(message)) return pdcProviderError('MODEL_TIMEOUT', 504);
  if (/429|rate limit/i.test(message)) return pdcProviderError('MODEL_RATE_LIMITED', 429);
  if (/missing.*key|not configured/i.test(message)) return pdcProviderError('MODEL_NOT_CONFIGURED', 503);
  return pdcProviderError('MODEL_INVALID_RESPONSE', 502);
}

export async function readProviderJson(response, signal) {
  if (Number(response.headers.get('Content-Length')) > maxResponseBytes) {
    await response.body?.cancel().catch(() => {});
    throw pdcProviderError('MODEL_INVALID_RESPONSE', 502);
  }
  const reader = response.body?.getReader();
  if (!reader) throw pdcProviderError('MODEL_INVALID_RESPONSE', 502);
  const chunks = [];
  let size = 0;
  let onAbort;
  const aborted = new Promise((_, reject) => {
    onAbort = () => { reader.cancel().catch(() => {}); reject(pdcProviderError('MODEL_TIMEOUT', 504)); };
    signal.addEventListener('abort', onAbort, { once: true });
    if (signal.aborted) onAbort();
  });
  try {
    while (true) {
      const { done, value } = await Promise.race([reader.read(), aborted]);
      if (done) break;
      size += value.byteLength;
      if (size > maxResponseBytes) { await reader.cancel(); throw pdcProviderError('MODEL_INVALID_RESPONSE', 502); }
      chunks.push(value);
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    try { return JSON.parse(new TextDecoder().decode(bytes)); } catch { throw pdcProviderError('MODEL_INVALID_RESPONSE', 502); }
  } finally {
    signal.removeEventListener('abort', onAbort);
    reader.releaseLock();
  }
}

export function matchesSchema(value, schema) {
  const type = value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value;
  const allowedTypes = Array.isArray(schema.type) ? schema.type : [schema.type];
  if (schema.type && !allowedTypes.includes(type)) return false;
  if (schema.enum && !schema.enum.includes(value)) return false;
  if (type === 'object') {
    if ((schema.required || []).some(key => !Object.hasOwn(value, key))) return false;
    const properties = schema.properties || {};
    if (schema.additionalProperties === false && Object.keys(value).some(key => !Object.hasOwn(properties, key))) return false;
    return Object.entries(properties).every(([key, child]) => !Object.hasOwn(value, key) || matchesSchema(value[key], child));
  }
  if (type === 'array') return value.every(item => matchesSchema(item, schema.items || {}));
  return true;
}
