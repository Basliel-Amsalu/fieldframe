import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const migration = fileURLToPath(new URL('../migrations/0001_initial.sql', import.meta.url));

class Prepared {
  constructor(db, sql, values = []) {
    this.db = db;
    this.sql = sql;
    this.values = values;
  }
  bind(...values) { return new Prepared(this.db, this.sql, values); }
  _statement() { return this.db.prepare(this.sql); }
  _run() { return { meta: { changes: Number(this._statement().run(...this.values).changes) } }; }
  async run() { return this._run(); }
  async first() { return this._statement().get(...this.values) ?? null; }
  async all() { return { results: this._statement().all(...this.values) }; }
}

export function localDb(filename = ':memory:') {
  const db = new DatabaseSync(filename);
  db.exec('PRAGMA foreign_keys=ON');
  if (!db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='workspaces'").get()) db.exec(readFileSync(migration, 'utf8'));
  return {
    prepare(sql) { return new Prepared(db, sql); },
    async batch(statements) {
      db.exec('BEGIN IMMEDIATE');
      try {
        const result = statements.map((statement) => statement._run());
        db.exec('COMMIT');
        return result;
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
    close() { db.close(); },
  };
}
