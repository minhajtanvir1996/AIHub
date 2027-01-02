// Everything the dashboard can ask for or do. Reached only with the boss's own cookie (see index.js).
import { store, newId, settings, journal } from './store.js';
import { DEFAULT_GROUP_RULES, IN_APP, IS_WIN, VERSION } from './config.js';
import { ENGINES, inspect, inspectAll, isReady, works } from './engines/index.js';
import { connect, installLine, isGoing, stopConnect, tryOut } from './engines/connect.js';
import { answer } from './approvals.js';
import { PEOPLE, TEAMS } from './people.js';
import { cleanMember, fromReady, pattern, planTeam, sameName, saveTeam } from './members.js';
import * as ws from './workspace.js';
import * as office from './orchestrator.js';
import * as preview from './preview.js';
import * as browser from './browser.js';

const bad = (error, status = 400) => ({ status, data: { error } });
const str = (v, n = 2000) => String(v ?? '').slice(0, n);
const last = (kind, n) => store.list(kind).slice(-n);
const taskView = (t) => ({ ...t, base: undefined });

function state() {
  const today = new Date(); today.setHours(0, 0, 0, 0);
  return {
    version: VERSION, windows: IS_WIN, app: IN_APP, settings: settings(), book: store.get('book', 'main') || { id: 'main' },
    engines: Object.keys(ENGINES).map((id) => store.get('engine', id)).filter(Boolean).map((e) => ({ ...e, tool: ENGINES[e.id]?.tool, source: ENGINES[e.id]?.source, line: e.id === 'demo' ? '' : installLine(e.id) })),
    members: store.list('member'), groups: store.list('group'), jobs: last('job', 300), tasks: last('task', 1500).map(taskView), messages: last('message', 1500),
    runs: last('run', 600), approvals: last('approval', 300), changes: last('change', 300), reports: last('report', 100), drafts: last('draft', 300),
    browsers: store.list('browser'), services: store.list('service'), journal: last('journal', 300), teams: TEAMS, savedTeams: store.list('team'), defaultRules: DEFAULT_GROUP_RULES,
  };
}

const TEAM = ['members', 'managerId', 'deputyId', 'memberIds'];

/** Checks the whole form first and stores nothing until all of it is right. */
function groupFields(b, old = {}) {
  if (!str(b.name ?? old.name).trim()) return { error: 'name' };
  let team = null;
  if (!old.id || TEAM.some((k) => k in b)) {
    const list = b.members || (old.id ? old.memberIds.map((id) => store.get('member', id)) : fromReady([...new Set([b.managerId, ...(b.memberIds || [])])]));
    team = planTeam(list, { managerId: b.managerId ?? old.managerId, deputyId: b.deputyId ?? old.deputyId }, old.id ? old : null);
    if (team.error) return team;
    if (old.id) {
      const gone = old.memberIds.filter((id) => !team.memberIds.includes(id));
      const job = office.activeJob(old.id);
      if (job && office.tasksOf(job.id).some((t) => !['done', 'cancelled'].includes(t.status) && (gone.includes(t.owner) || gone.includes(t.checker)))) return { error: 'has_work' };
    }
  }
  const r = { ...DEFAULT_GROUP_RULES, ...(old.rules || {}), ...(b.rules || {}) };
  r.maxReturns = Math.min(10, Math.max(1, Number(r.maxReturns) || 3));
  r.maxRuns = Math.min(500, Math.max(5, Number(r.maxRuns) || 40));
  return { team, value: {
    name: str(b.name ?? old.name, 80).trim(), purpose: str(b.purpose ?? old.purpose), icon: str(b.icon ?? old.icon ?? 'group', 20), rules: r, demo: !!(b.demo ?? old.demo),
    startCommand: str(b.startCommand ?? old.startCommand, 300), startUrl: str(b.startUrl ?? old.startUrl, 300), allowPrograms: (b.allowPrograms ?? old.allowPrograms ?? []).map((x) => str(x, 40)),
    ...(team && { managerId: team.managerId, deputyId: team.deputyId, memberIds: team.memberIds }),
  } };
}

/** A group's team without its ids, ready to be used for another group. */
const teamPattern = (g) => ({ members: g.memberIds.map((id) => ({ key: id, ...pattern(store.get('member', id)) })), managerKey: g.managerId, deputyKey: g.deputyId || '' });

let quit = () => {};
export const onQuit = (fn) => { quit = fn; };

const routes = {
  // the answer goes out first
  'POST quit': () => { setTimeout(quit, 150); },
  'GET state': () => ({ data: state() }),
  'GET folders': (_, __, q) => ({ data: ws.browse(q.get('path') || '') }),
  'POST settings': (b) => {
    const s = settings();
    const pick = (k, ok) => { if (k in b && ok(b[k])) s[k] = b[k]; };
    pick('lang', (v) => ['bn', 'en'].includes(v)); pick('chatLang', (v) => ['bn', 'en'].includes(v)); pick('theme', (v) => ['light', 'dark'].includes(v));
    pick('maxParallel', (v) => Number.isInteger(v) && v >= 1 && v <= 8); pick('runMinutes', (v) => Number.isInteger(v) && v >= 5 && v <= 480); pick('idleMinutes', (v) => Number.isInteger(v) && v >= 2 && v <= 120);
    pick('useApiKeys', (v) => typeof v === 'boolean');
    store.put('setting', s); office.tickAll();
    if ('useApiKeys' in b) inspectAll().catch(() => {});
  },
  'POST book': (b) => { store.put('book', { id: 'main', ...Object.fromEntries(['name', 'about', 'services', 'prices', 'style', 'never', 'links'].map((k) => [k, str(b[k], 6000)])) }); },

  'POST groups': (b) => {
    const g = groupFields(b);
    if (g.error) return bad(g.error);
    let folder = str(b.folder, 1000).trim();
    if (!folder) folder = ws.makeOfficeFolder(g.value.name);
    const no = ws.folderProblem(folder);
    if (no) return bad(`folder:${no}`);
    const id = newId('group');
    saveTeam(id, g.team);
    const doc = store.put('group', { id, ...g.value, folder });
    journal(`Group opened: ${doc.name}`, { groupId: doc.id, by: 'boss' });
    return { data: doc };
  },
  'POST groups/:id': (b, [id]) => {
    const old = store.get('group', id);
    if (!old) return bad('missing', 404);
    const g = groupFields(b, old);
    if (g.error) return bad(g.error);
    const folder = str(b.folder ?? old.folder, 1000).trim();
    if (folder !== old.folder) {
      if (office.activeJob(id)) return bad('busy');
      const no = ws.folderProblem(folder);
      if (no) return bad(`folder:${no}`);
    }
    const before = old.memberIds;
    if (g.team) saveTeam(id, g.team, before);
    const doc = store.patch('group', id, { ...g.value, folder });
    return { data: { ...doc, members: doc.memberIds.map((m) => store.get('member', m)) } };
  },
  // everybody whose AI is not ready here moves to one that is
  'POST groups/:id/move-ai': (b, [id]) => {
    const g = store.get('group', id);
    if (!g || b.to === 'demo' || !isReady(b.to)) return bad(g ? 'not_ready' : 'missing');
    const moved = g.memberIds.map((m) => store.get('member', m)).filter((m) => m && !works(m.engine));
    for (const m of moved) store.patch('member', m.id, { engine: b.to, model: '', backup: m.backup === b.to ? '' : m.backup });
    if (moved.length) journal(`${moved.length} member(s) moved to ${ENGINES[b.to].name}`, { groupId: id, by: 'boss' });
    if (b.real === true && g.demo) { if (office.activeJob(id)) return bad('busy'); store.patch('group', id, { demo: false }); }
    const job = office.activeJob(id);
    if (job && job.status === 'needs_you' && job.why !== 'max_runs') office.resumeJob(job.id); else if (job) office.tickAll();
    return { data: { moved: moved.length } };
  },
  // the boss's own ready-made teams
  'POST groups/:id/save-team': (b, [id]) => {
    const g = store.get('group', id), name = str(b.name, 80).trim();
    if (!g) return bad('missing', 404);
    if (!name) return bad('name');
    return { data: store.put('team', { id: newId('team'), name, purpose: g.purpose, icon: g.icon, rules: g.rules, ...teamPattern(g) }) };
  },
  'POST teams/:id/remove': (_, [id]) => { store.del('team', id); },
  'POST groups/:id/remove': (_, [id]) => {
    for (const j of store.list('job', (x) => x.groupId === id)) office.closeJob(j.id);
    preview.stopProject(id);
    journal(`Group closed: ${store.get('group', id)?.name}. Its folder was left as it is.`, { by: 'boss' });
    for (const kind of ['message', 'task', 'job', 'draft', 'report', 'member']) for (const x of store.list(kind, (y) => y.groupId === id)) store.del(kind, x.id);
    store.del('group', id);
  },
  'POST groups/:id/say': (b, [id]) => {
    const text = str(b.text, 20000).trim();
    if (!store.get('group', id) || !text) return bad('empty');
    office.bossSays(id, text).catch((e) => office.say(id, 'system', e.message, { kind: 'note' }));
    return {};
  },
  'POST groups/:id/preview': async (_, [id]) => { const url = await preview.openPreview(store.get('group', id)); return url ? { data: { url } } : bad('no_index'); },
  'POST groups/:id/start': (_, [id]) => { const g = store.get('group', id); if (!g?.startCommand) return bad('no_command'); preview.startProject(g); return {}; },
  'POST groups/:id/stop': (_, [id]) => { preview.stopProject(id); },
  'POST groups/:id/browser': async (b, [id]) => {
    const g = store.get('group', id);
    if (b.give) { browser.bossGivesBack(id); return {}; }
    try { await browser.bossTakes(g.browserProfile || id, /^https?:\/\//.test(b.url || '') ? b.url : ''); } catch (e) { return bad(e.code || e.message); }
    return {};
  },

  'POST jobs/:id/approve': (_, [id]) => (office.approvePlan(id) ? {} : bad('state')),
  'POST jobs/:id/stop': (_, [id]) => { office.stopJob(id); },
  'POST jobs/:id/resume': (_, [id]) => { office.resumeJob(id); },
  'POST jobs/:id/close': (_, [id]) => { office.closeJob(id); },
  'POST stop-all': () => { office.stopAll(); journal('Everything stopped', { by: 'boss' }); },
  'POST tasks/:id': (b, [id]) => (office.editTask(id, b) ? {} : bad('state')),
  'POST approvals/:id': (b, [id]) => (answer(id, { ok: b.ok === true, remember: b.remember === true }) ? {} : bad('state')),
  'POST changes/:id/undo': async (_, [id]) => ({ data: await ws.undoChange(id) }),
  'GET changes/:id/diff': async (_, [id], q) => { const d = await ws.fileDiff(id, q.get('path')); return d ? { data: d } : bad('missing', 404); },
  'POST drafts/:id': (b, [id]) => {
    const d = store.get('draft', id);
    if (!d) return bad('missing', 404);
    for (const k of ['to', 'subject', 'body']) if (k in b) d[k] = str(b[k], 20000);
    if (['waiting', 'sent', 'dropped'].includes(b.status)) { d.status = b.status; d.decidedAt = Date.now(); journal(`Draft ${b.status === 'sent' ? 'marked as sent by the boss' : b.status}: ${d.subject || d.to}`, { groupId: d.groupId, by: 'boss' }); }
    store.put('draft', d);
    return {};
  },
  'POST reports/:id/send': (b, [id]) => (office.sendProblems(id, b.groupId) ? {} : bad('nothing')),

  // ready members: changing one does not change anybody who already works in a group
  'POST members': (b) => { const r = cleanMember(b); return r.error ? bad(r.error) : { data: store.put('member', { ...r.value, id: newId('m'), builtIn: false }) }; },
  'POST members/:id': (b, [id]) => {
    const m = store.get('member', id);
    if (!m) return bad('missing', 404);
    const r = cleanMember(b, m);
    if (r.error) return bad(r.error);
    const g = m.groupId && store.get('group', m.groupId);
    const twice = g && sameName(g.memberIds.map((x) => (x === id ? r.value : store.get('member', x))));
    return twice ? bad(`same_name:${twice}`) : { data: store.put('member', r.value) };
  },
  'POST members/:id/remove': (_, [id]) => {
    const m = store.get('member', id);
    if (!m || m.groupId) return bad('in_group');
    if (PEOPLE.some((p) => p.id === id)) return bad('built_in');
    store.del('member', id);
    return {};
  },

  'POST engines/check': async () => { await inspectAll(); },
  // fetches the maker's tool if needed, opens the maker's sign-in, tries it once. Only on the boss's press, next to the words that say so
  'POST engines/:id/connect': (b, [id]) => (b.seen === true && connect(id, { window: b.window === true }) ? {} : bad('state')),
  'POST engines/:id/cancel': (_, [id]) => { stopConnect(id); },
  'POST engines/:id/try': async (_, [id]) => {
    if (!ENGINES[id] || id === 'demo') return bad('missing', 404);
    if (isGoing(id)) return bad('state');
    const r = await tryOut(id);
    await inspect(id);
    return { data: { ok: r.ok, kind: r.kind, error: str(r.error, 400) } };
  },
  'GET runs/:id/log': (_, [id]) => ({ data: store.readLog(id) }),
};

const table = Object.entries(routes).map(([k, fn]) => {
  const [method, pat] = k.split(' ');
  return { method, re: new RegExp(`^${pat.replace(/:id/g, '([\\w-]+)')}$`), fn };
});

export async function api(method, p, body, query) {
  for (const r of table) {
    const m = r.method === method && p.match(r.re);
    if (m) return (await r.fn(body, m.slice(1), query)) || {};
  }
  return bad('unknown', 404);
}
