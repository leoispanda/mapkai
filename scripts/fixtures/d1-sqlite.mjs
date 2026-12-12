import { DatabaseSync } from 'node:sqlite';

export function sqliteBinding() {
  const sqlite = new DatabaseSync(':memory:');
  function statement(sql, values = []) {
    return {
      bind: (...args) => statement(sql, args),
      async first() { return sqlite.prepare(sql).get(...values) ?? null; },
      async run() { sqlite.prepare(sql).run(...values); return { success: true }; },
      all() { return { success: true, results: sqlite.prepare(sql).all(...values) }; },
    };
  }
  return {
    sqlite,
    prepare: statement,
    async batch(statements) {
      sqlite.exec('BEGIN IMMEDIATE');
      try {
        const result = statements.map(item => item.all());
        sqlite.exec('COMMIT');
        return result;
      } catch (error) {
        sqlite.exec('ROLLBACK');
        throw error;
      }
    },
  };
}
