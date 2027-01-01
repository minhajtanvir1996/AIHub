// Everything the dashboard can ask for or do. Reached only with the boss's own cookie (see index.js).
import { store, newId, settings, journal } from './store.js';
import { DEFAULT_GROUP_RULES, IS_WIN, VERSION } from './config.js';
import { ENGINES, inspect, inspectAll, openSignIn, runEngine } from './engines/index.js';
import { answer } from './approvals.js';
import { PEOPLE, TEAMS } from './people.js';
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
    version: VERSION, windows: IS_WIN, settings: settings(), book: store.get('book', 'main') || { id: 'main' },
    engines: Object.keys(ENGINES).map((id) => store.get('engine', id)).filter(Boolean).map((e) => ({ ...e, install: ENGINES[e.id]?.install, canOpenSignIn: IS_WIN && !!ENGINES[e.id]?.signInArgs })),
    members: store.list('member'), groups: store.list('group'), jobs: last('job', 300), tasks: last('task', 1500).map(taskView), messages: last('message', 1500),
    runs: last('run', 600), approvals: last('approval', 300), changes: last('change', 300), reports: last('report', 100), drafts: last('draft', 300),
    browsers: store.list('browser'), services: store.list('service'), journal: last('journal', 300), teams: TEAMS, defaultRules: DEFAULT_GROUP_RULES,
  };
}

function groupFields(b, old = {}) {
  const ids = new Set(store.list('member').map((m) => m.id));
  const members = [...new Set((b.memberIds ?? old.memberIds ?? []).filter((m) => ids.has(m)))];
  const managerId = b.managerId ?? old.managerId;
  if (!str(b.name ?? old.name).trim()) return { error: 'name' };
  if (!ids.has(managerId)) return { error: 'manager' };
  if (!members.includes(managerId)) members.unshift(managerId);
  if (members.length < 2) return { error: 'members' };
  const deputy = b.deputyId ?? old.deputyId;
  const r = { ...DEFAULT_GROUP_RULES, ...(old.rules || {}), ...(b.rules || {}) };
  r.maxReturns = Math.min(10, Math.max(1, Number(r.maxReturns) || 3));
  r.maxRuns = Math.min(500, Math.max(5, Number(r.maxRuns) || 40));
  return { value: {
    name: str(b.name ?? old.name, 80).trim(), purpose: str(b.purpose ?? old.purpose), icon: str(b.icon ?? old.icon ?? 'group', 20), managerId, memberIds: members,
    deputyId: members.includes(deputy) && deputy !== managerId ? deputy : '', rules: r, demo: !!(b.demo ?? old.demo), startCommand: str(b.startCommand ?? old.startCommand, 300), startUrl: str(b.startUrl ?? old.startUrl, 300),
    allowPrograms: (b.allowPrograms ?? old.allowPrograms ?? []).map((x) => str(x, 40)),
  } };
}

const routes = {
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
    const doc = store.put('group', { id: newId('group'), ...g.value, folder });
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
    return { data: store.patch('group', id, { ...g.value, folder }) };
  },
  'POST groups/:id/remove': (_, [id]) => {
    for (const j of store.list('job', (x) => x.groupId === id)) office.closeJob(j.id);
    preview.stopProject(id);
    journal(`Group closed: ${store.get('group', id)?.name}. Its folder was left as it is.`, { by: 'boss' });
    for (const kind of ['message', 'task', 'job', 'draft', 'report']) for (const x of store.list(kind, (y) => y.groupId === id)) store.del(kind, x.id);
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

  'POST members': (b) => saveMember({ id: newId('m'), builtIn: false }, b),
  'POST members/:id': (b, [id]) => { const m = store.get('member', id); return m ? saveMember(m, b) : bad('missing', 404); },
  'POST members/:id/remove': (_, [id]) => {
    if (store.list('group', (g) => g.memberIds.includes(id)).length) return bad('in_group');
    if (PEOPLE.some((p) => p.id === id)) return bad('built_in');
    store.del('member', id);
    return {};
  },

  'POST engines/check': async () => { await inspectAll(); },
  'POST engines/:id/sign-in': (_, [id]) => (openSignIn(id) ? {} : bad('by_hand')),
  // a tiny real question: the only sure way to know that a tool works here
  'POST engines/:id/try': async (_, [id]) => {
    if (!ENGINES[id] || id === 'demo') return bad('missing', 404);
    const { mkdtempSync, rmSync } = await import('node:fs');
    const { DIRS } = await import('./config.js');
    const dir = mkdtempSync(`${DIRS.runs}/try-`);
    const r = await runEngine(id, { mode: 'talk', can: {}, cwd: dir, prompt: 'Answer with the single word: ready', model: '', runDir: dir, signal: AbortSignal.timeout(180000), clock: { paused: 0 }, onEvent: () => {}, kind: 'try' });
    rmSync(dir, { recursive: true, force: true });
    await inspect(id);
    if (r.ok) store.patch('engine', id, { state: 'ready', signedIn: true, lastOk: Date.now(), tried: 'ok', tryError: '' }); else store.patch('engine', id, { tried: 'failed', tryError: `${r.kind}: ${str(r.error, 400)}` });
    return { data: { ok: r.ok, kind: r.kind, error: str(r.error, 400) } };
  },
  'GET runs/:id/log': (_, [id]) => ({ data: store.readLog(id) }),
};

function saveMember(m, b) {
  const pair = (k, n) => { if (b[k]) m[k] = { bn: str(b[k].bn || b[k].en, n), en: str(b[k].en || b[k].bn, n) }; };
  pair('name', 30); pair('title', 60); pair('about', 600); pair('skills', 300);
  if (!m.name?.bn?.trim()) return bad('name');
  m.title ??= { bn: 'সদস্য', en: 'Member' }; m.about ??= { bn: '', en: '' }; m.skills ??= { bn: '', en: '' };
  if (PEOPLE.some((p) => p.id === b.avatar)) m.avatar = b.avatar;
  m.avatar ??= 'sohayok';
  if (b.can) m.can = { run: !!b.can.run, web: !!b.can.web, browser: !!b.can.browser };
  m.can ??= { run: false, web: false, browser: false };
  if (ENGINES[b.engine]) m.engine = b.engine;
  m.engine ??= 'claude';
  if ('backup' in b) m.backup = ENGINES[b.backup] && b.backup !== m.engine && b.backup !== 'demo' ? b.backup : '';
  if ('model' in b) m.model = /^[\w.:\[\]-]{0,60}$/.test(b.model || '') ? b.model || '' : m.model || '';
  if ('extra' in b) m.extra = str(b.extra, 3000);
  return { data: store.put('member', m) };
}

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
