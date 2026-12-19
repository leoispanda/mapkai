export const BUCKETS = Object.freeze({
  MAPKAI_FINANCE_MEDIA: 'mapkai-finance-media',
  MAPKAI_REVIEW_MEDIA: 'mapkai-video-review',
  MAPKAI_PREVIEW_MEDIA: 'mapkai-preview-media',
  TURNPO_EMBA_MEDIA: 'turnpo-emba-media',
  TURNPO_MEDIA: 'turnpo-media',
  TURNPO_PROFILE_MEDIA: 'turnpo-profile-media',
});

export const MAX_PAGES = 16;
const bindings = Object.keys(BUCKETS);
const incomplete = () => { throw new Error('Incomplete R2 inventory'); };

// Reserve one list operation at a time. No object names, bodies or metadata
// are retained between pages. Cursors are scoped to a single bucket.
export async function scanInventory(env, beforeList, window = null) {
  try {
    if (typeof beforeList !== 'function') incomplete();
    for (const binding of bindings) {
      if (typeof env?.[binding]?.list !== 'function') incomplete();
    }

    const totals = {};
    let pages = 0;
    let totalBytes = 0;
    for (const binding of bindings) {
      const bucket = env[binding];
      const seen = new Set();
      let cursor;
      let count = 0;
      let bytes = 0;
      let recent = 0;
      for (;;) {
        if (++pages > MAX_PAGES) incomplete();
        const allowed = await beforeList();
        if (allowed === false || allowed === null || allowed?.ok === false || allowed?.success === false) incomplete();
        const page = await bucket.list({ limit: 1000, ...(cursor ? { cursor } : {}) });
        if (page?.success === false || page?.ok === false) incomplete();
        const { objects, truncated, cursor: next, delimitedPrefixes } = page;
        if (!Array.isArray(objects) || objects.length > 1000 || typeof truncated !== 'boolean'
          || (delimitedPrefixes !== undefined && (!Array.isArray(delimitedPrefixes) || delimitedPrefixes.length))
          || (!objects.length && (cursor || truncated || binding !== 'MAPKAI_PREVIEW_MEDIA'))) incomplete();

        for (const object of objects) {
          const size = object.size;
          if (!Number.isSafeInteger(size) || size < 0 || object.storageClass !== 'Standard') incomplete();
          bytes += size;
          if (window && recent !== null && binding !== 'MAPKAI_PREVIEW_MEDIA') {
            const at = object.uploaded?.getTime?.();
            if (!Number.isSafeInteger(at) || at < 0 || at > window.until) recent = null;
            else if (at > window.since) recent += size;
          }
        }
        count += objects.length;
        if (!truncated) {
          if (next !== undefined) incomplete();
          break;
        }
        if (typeof next !== 'string' || !next.trim() || /[\u0000-\u001f\u007f]/.test(next) || seen.has(next)) incomplete();
        seen.add(next);
        cursor = next;
      }
      totalBytes += bytes;
      if (!Number.isSafeInteger(totalBytes)) incomplete();
      totals[binding] = { count, bytes };
      if (window && binding !== 'MAPKAI_PREVIEW_MEDIA') totals[binding].recent = recent;
    }
    return totals;
  } catch {
    // Binding and reservation errors can contain private diagnostics.
    incomplete();
  }
}
