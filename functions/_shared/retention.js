const maxBatch = 500;
const day = 86400;

// Keep these cutoffs aligned with rate-limit.js, ai-usage.js and
// founder-sessions.js. All four tables use Unix seconds, not milliseconds.
// Expired PDC passes still identify feedback and prevent pass-code reuse.
function policies(now) {
  return [
    ['rate_limits', 'reset_at <= ?', [now]],
    ['founder_sessions', 'expires_at <= ?', [now]],
    ['gemini_usage', 'started_at <= ? AND started_at < ? AND lease_until <= ?',
      [now - 600, Math.floor(now / day) * day, now]],
    ['founder_events', 'occurred_at <= ?', [now - 30 * day]],
  ];
}

function rows(result) {
  if (result?.success !== true || !Array.isArray(result.results)) throw new Error('Invalid database result');
  return result.results;
}

// One bounded batch per table per run. A dry run counts the same batch, not
// the entire backlog. No row contents or identifiers leave the database.
export async function runRetention(db, nowMs = Date.now(), options = {}) {
  const { dryRun = false, batchSize = maxBatch } = options;
  if (!Number.isSafeInteger(nowMs) || nowMs <= 0 || typeof dryRun !== 'boolean'
    || !Number.isSafeInteger(batchSize) || batchSize < 1 || batchSize > maxBatch) {
    throw new TypeError('Invalid retention settings');
  }
  const rules = policies(Math.floor(nowMs / 1000));
  const counts = Object.fromEntries(rules.map(([name]) => [name, 0]));
  const missing = [];
  try {
    // Lazy initialization means a table may legitimately not exist. Other
    // failures, including a changed schema or a view, are not empty results.
    const names = Object.keys(counts);
    const schema = rows(await db.prepare(`SELECT name, type FROM sqlite_master
      WHERE name IN (${names.map(() => '?').join(', ')})`).bind(...names).all());
    const tables = new Set();
    for (const { name, type } of schema) {
      if (type !== 'table' || !names.includes(name)) throw new Error('Unexpected schema');
      tables.add(name);
    }

    const statements = [];
    const active = [];
    for (const [table, predicate, parameters] of rules) {
      if (!tables.has(table)) {
        missing.push(table);
        continue;
      }
      // Never carry a list of IDs across requests. Eligibility and deletion
      // run in one SQLite statement, so renewed limits and leases survive.
      const eligible = `SELECT rowid FROM ${table} WHERE ${predicate} LIMIT ?`;
      const sql = dryRun
        ? `SELECT COUNT(*) AS n FROM (${eligible})`
        : `DELETE FROM ${table} WHERE rowid IN (${eligible}) RETURNING 1 AS removed`;
      statements.push(db.prepare(sql).bind(...parameters, batchSize));
      active.push(table);
    }
    // A batch may start a write transaction. Keep preview reads usable on
    // read-only connections and reserve transactional batching for deletion.
    const results = dryRun
      ? await Promise.all(statements.map(statement => statement.all()))
      : statements.length ? await db.batch(statements) : [];
    if (!Array.isArray(results) || results.length !== statements.length) throw new Error('Incomplete batch');
    let total = 0;
    for (const [i, table] of active.entries()) {
      const result = rows(results[i]);
      const n = dryRun ? result[0]?.n : result.length;
      if (!Number.isSafeInteger(n) || n < 0 || n > batchSize) throw new Error('Invalid count');
      counts[table] = n;
      total += n;
    }
    return { dryRun, counts, total, missing };
  } catch {
    // Keep driver errors and any query details out of scheduled task logs.
    throw new Error('Retention database operation failed');
  }
}
