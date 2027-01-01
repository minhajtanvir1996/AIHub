// A small store: every record lives in memory and is written to one SQLite file.
import { DatabaseSync } from 'node:sqlite';
import { randomBytes } from 'node:crypto';
import { EventEmitter } from 'node:events';
import path from 'node:path';
import { DATA, DEFAULT_SETTINGS } from './config.js';

export const bus = new EventEmitter();
bus.setMaxListeners(200);

const db = new DatabaseSync(path.join(DATA, 'aihub.db'));
db.exec(`
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS docs (
    kind TEXT NOT NULL, id TEXT NOT NULL, data TEXT NOT NULL, created INTEGER NOT NULL,
    PRIMARY KEY (kind, id)
  );
  CREATE TABLE IF NOT EXISTS log (
    n INTEGER PRIMARY KEY AUTOINCREMENT, run TEXT NOT NULL, ts INTEGER NOT NULL, type TEXT NOT NULL, text TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS log_run ON log (run, n);
`);

const mem = new Map();
const kindMap = (kind) => {
  if (!mem.has(kind)) mem.set(kind, new Map());
  return mem.get(kind);
};
for (const row of db.prepare('SELECT kind, id, data FROM docs ORDER BY created, rowid').all()) {
  kindMap(row.kind).set(row.id, JSON.parse(row.data));
}

const sqlPut = db.prepare(`INSERT INTO docs (kind, id, data, created) VALUES (?, ?, ?, ?)
  ON CONFLICT (kind, id) DO UPDATE SET data = excluded.data`);
const sqlDel = db.prepare('DELETE FROM docs WHERE kind = ? AND id = ?');
const sqlLog = db.prepare('INSERT INTO log (run, ts, type, text) VALUES (?, ?, ?, ?)');
const sqlLogRead = db.prepare('SELECT n, ts, type, text FROM log WHERE run = ? ORDER BY n LIMIT 2000');

export const newId = (prefix) => `${prefix}_${randomBytes(6).toString('hex')}`;

export const store = {
  get: (kind, id) => kindMap(kind).get(id) || null,
  list: (kind, filter) => {
    const all = [...kindMap(kind).values()];
    return filter ? all.filter(filter) : all;
  },
  put(kind, doc) {
    if (!doc.id) doc.id = newId(kind);
    if (!doc.createdAt) doc.createdAt = Date.now();
    doc.updatedAt = Date.now();
    kindMap(kind).set(doc.id, doc);
    sqlPut.run(kind, doc.id, JSON.stringify(doc), doc.createdAt);
    bus.emit('change', { kind, doc });
    return doc;
  },
  patch(kind, id, fields) {
    const doc = kindMap(kind).get(id);
    if (!doc) return null;
    return this.put(kind, Object.assign(doc, fields));
  },
  del(kind, id) {
    kindMap(kind).delete(id);
    sqlDel.run(kind, id);
    bus.emit('change', { kind, id, gone: true });
  },
  log(run, type, text) {
    const clean = hideSecrets(String(text)).slice(0, 8000);
    const ts = Date.now();
    sqlLog.run(run, ts, type, clean);
    bus.emit('change', { kind: 'log', doc: { run, ts, type, text: clean } });
  },
  readLog: (run) => sqlLogRead.all(run),
  /** Several changes that belong together: all of them, or none. */
  together(fn) {
    db.exec('BEGIN');
    try { fn(); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; }
  },
  close: () => db.close(),
};

/** A full copy of the data file, also while it is open. */
export const copyDatabase = (file) => db.prepare('VACUUM INTO ?').run(file);

export const settings = () => ({ ...DEFAULT_SETTINGS, ...(store.get('setting', 'main') || {}) });

// The journal: who did what, when, and with whose permission.
export function journal(what, extra = {}) {
  store.put('journal', { id: newId('j'), what: hideSecrets(what), ...extra });
}

// Keys and passwords never reach the journal or the run log in readable form.
export function hideSecrets(text) {
  return text
    .replace(/\b(sk|pk|rk|ghp|gho|ghs|github_pat|xox[abp]|AKIA|AIza|EAA)[-_A-Za-z0-9]{12,}/g, '[hidden key]')
    .replace(/((?:pass(?:word|wd)?|secret|token|api[-_ ]?key)["']?\s*[:=]\s*["']?)[^\s"',;]{4,}/gi, '$1[hidden]')
    .replace(/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(-----END [A-Z ]*PRIVATE KEY-----|$)/g, '[hidden key]');
}
