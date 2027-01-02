// Members. A "ready member" has no groupId and is only a pattern to start from.
// Everybody in a group is a record of that group alone, so a change in one group never touches another.
import { store, newId } from './store.js';
import { ENGINES, firstChoice, works } from './engines/index.js';
import { PEOPLE } from './people.js';

const str = (v, n) => String(v ?? '').trim().slice(0, n);
export const MAX_MEMBERS = 40;
const TEXTS = { name: 30, title: 60, about: 1200, skills: 300 };
const COPY = ['name', 'title', 'about', 'skills', 'avatar', 'engine', 'backup', 'model', 'extra', 'can'];

/** Texts come as { bn, en } or as one line that counts for both languages. */
function pair(v, n) {
  if (v && typeof v === 'object') { const bn = str(v.bn, n), en = str(v.en, n); return { bn: bn || en, en: en || bn }; }
  return { bn: str(v, n), en: str(v, n) };
}

/** Takes only what the form may set, each in a safe form. Returns { error } or { value }. */
export function cleanMember(b, old = {}) {
  const m = { ...old };
  for (const [k, n] of Object.entries(TEXTS)) if (b[k] !== undefined || !m[k]) m[k] = pair(b[k] ?? m[k], n);
  if (!m.name.bn) return { error: 'name' };
  if (!m.title.bn) m.title = { bn: 'সদস্য', en: 'Member' };
  m.avatar = PEOPLE.some((p) => p.id === b.avatar) ? b.avatar : m.avatar || 'sohayok';
  m.engine = ENGINES[b.engine] && b.engine !== 'demo' ? b.engine : m.engine || firstChoice();
  if ('backup' in b || m.backup === undefined) m.backup = ENGINES[b.backup] && b.backup !== 'demo' ? b.backup : '';
  if (m.backup === m.engine) m.backup = '';
  if ('model' in b || m.model === undefined) m.model = /^[\w.:/[\]-]{1,80}$/.test(str(b.model, 80)) ? str(b.model, 80) : '';
  if ('extra' in b || m.extra === undefined) m.extra = str(b.extra, 4000);
  const can = b.can || m.can || {};
  m.can = { run: !!can.run, web: !!can.web, browser: !!can.browser };
  return { value: m };
}

/** Only what makes a member who they are, without ids: for copies and saved teams. */
export const pattern = (m) => ({ ...structuredClone(Object.fromEntries(COPY.map((k) => [k, m[k]]))), from: m.from || (m.groupId ? '' : m.id) });

/** Nobody in a group has the same name as another, because the manager and the boss call them by name. */
export function sameName(list) {
  const seen = new Set();
  for (const m of list) {
    const names = new Set([m.name.bn, m.name.en].map((n) => n.toLowerCase().normalize('NFC')));
    for (const n of names) if (seen.has(n)) return m.name.bn;
    for (const n of names) seen.add(n);
  }
  return null;
}

/**
 * The whole team of a group as the form sends it: [{ id? or key?, ...fields }], with managerId and deputyId naming an id or a key.
 * Nothing is stored before all of it is known to be right.
 */
export function planTeam(list, { managerId, deputyId }, group) {
  if (!Array.isArray(list)) return { error: 'members' };
  if (list.length > MAX_MEMBERS) return { error: 'too_many' };
  const rows = [], ids = new Map();
  for (const b of list) {
    const old = group && b.id ? store.get('member', b.id) : null;
    if (b.id && (!old || old.groupId !== group.id)) return { error: 'members' };
    const r = cleanMember(b, old || {});
    if (r.error) return { error: 'member_name' };
    const id = old?.id || newId('m');
    ids.set(b.id || b.key, id);
    rows.push({ ...r.value, id, from: old ? old.from || '' : b.from && store.get('member', b.from) && !store.get('member', b.from).groupId ? b.from : '' });
  }
  const boss = ids.get(managerId);
  if (!boss) return { error: 'manager' };
  if (rows.length < 2) return { error: 'members' };
  const twice = sameName(rows);
  if (twice) return { error: `same_name:${twice}` };
  const deputy = ids.get(deputyId);
  return { rows, managerId: boss, deputyId: deputy && deputy !== boss ? deputy : '', memberIds: [boss, ...rows.map((m) => m.id).filter((id) => id !== boss)] };
}

/** Stores a planned team. People who were taken out stay known by name in the old chat, marked as left. */
export function saveTeam(groupId, team, before = []) {
  for (const m of team.rows) store.put('member', { ...m, groupId, left: false });
  for (const id of before) if (!team.memberIds.includes(id)) store.patch('member', id, { left: true });
}

/** Ready members picked by id become members of the new group. */
export const fromReady = (ids) => ids.map((id) => store.get('member', id)).filter((m) => m && !m.groupId).map((m) => ({ key: m.id, ...onReadyAi(pattern(m)) }));
/** Whoever starts from a ready member starts on an AI that works here. */
function onReadyAi(m) {
  // right after the first start nothing is known yet, and then nobody is moved
  const to = works(m.engine) || !store.get('engine', m.engine) ? m.engine : firstChoice();
  return to === m.engine ? m : { ...m, engine: to, model: '', backup: m.backup === to ? '' : m.backup };
}
