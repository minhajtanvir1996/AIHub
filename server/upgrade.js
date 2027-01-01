// Brings data from an older AI Hub up to this version, once, at the start. A copy of the old data is kept beside it.
import fs from 'node:fs';
import path from 'node:path';
import { DATA } from './config.js';
import { store, newId, copyDatabase } from './store.js';

export const DATA_VERSION = 2;

export function upgrade() {
  const meta = store.get('meta', 'seeded');
  if (!meta || meta.version >= DATA_VERSION) return;
  const copy = path.join(DATA, `aihub-before-version-${DATA_VERSION}.db`);
  if (!fs.existsSync(copy)) copyDatabase(copy);
  store.together(() => {
    for (const g of store.list('group')) ownMembers(g);
    store.put('meta', { ...meta, version: DATA_VERSION });
  });
  console.log(`  Your groups were brought to the new version. The old data is kept in ${copy}`);
}

/** Version 1 shared members between groups. Each group gets its own, and its history points to them. */
function ownMembers(g) {
  const own = new Map();
  const mine = (id) => {
    if (!id || id === 'boss' || id === 'system') return id;
    if (own.has(id)) return own.get(id);
    const m = store.get('member', id);
    if (!m || m.groupId) return id;
    const inTeam = g.memberIds.includes(id) || g.managerId === id;
    const made = store.put('member', { ...structuredClone(m), id: newId('m'), groupId: g.id, from: id, builtIn: false, left: !inTeam });
    own.set(id, made.id);
    return made.id;
  };
  const move = (kind, fields) => {
    for (const d of store.list(kind, (x) => x.groupId === g.id)) {
      const next = {};
      for (const f of fields) if (d[f]) next[f] = Array.isArray(d[f]) ? d[f].map(mine) : mine(d[f]);
      if (kind === 'message' && d.data) { next.data = { ...d.data }; for (const f of ['member', 'from', 'to']) if (next.data[f]) next.data[f] = mine(next.data[f]); }
      if (Object.keys(next).length) store.patch(kind, d.id, next);
    }
  };
  const order = [g.managerId, ...g.memberIds.filter((id) => id !== g.managerId)];
  store.patch('group', g.id, { memberIds: order.map(mine), managerId: mine(g.managerId), deputyId: mine(g.deputyId || '') });
  move('task', ['owner', 'checker', 'had', 'hadChecker']);
  move('message', ['from']);
  for (const kind of ['run', 'approval', 'change', 'report', 'draft', 'journal']) move(kind, ['memberId']);
  move('browser', ['by']);
}
