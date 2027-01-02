// The office itself. Who works when, who checks whom, when work counts as done and when it stops
// is decided here in code. The AIs only talk and work.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { DIRS, DEFAULT_GROUP_RULES } from './config.js';
import { store, newId, settings, journal } from './store.js';
import { ENGINES, runEngine, usable } from './engines/index.js';
import { openMcp } from './mcp.js';
import { Hands, BROWSER_TOOLS } from './browser.js';
import { askBoss } from './approvals.js';
import { serveFolder } from './preview.js';
import * as ws from './workspace.js';
import * as P from './prompts.js';

const active = new Map();          // run id -> AbortController
const managerQueue = new Map();    // group id -> { busy, again }
const ticking = new Set();
const OPEN = ['planning', 'discussing', 'plan_ready', 'running', 'paused', 'needs_you'];
const RESTING = ['done', 'cancelled'];

export const rules = (g) => ({ ...DEFAULT_GROUP_RULES, ...(g.rules || {}) });
export const activeJob = (groupId) => store.list('job', (j) => j.groupId === groupId && OPEN.includes(j.status)).at(-1) || null;
export const tasksOf = (jobId) => store.list('task', (t) => t.jobId === jobId).sort((a, b) => a.order - b.order);
const chatOf = (groupId) => store.list('message', (m) => m.groupId === groupId);
const team = (g) => [g.managerId, ...g.memberIds.filter((m) => m !== g.managerId)].map((id) => store.get('member', id)).filter(Boolean);
const envOpt = (g) => ({ showEnv: rules(g).showEnv });
const workDir = (taskId) => path.join(DIRS.work, taskId);

export function say(groupId, from, text, extra = {}) {
  return store.put('message', { id: newId('msg'), groupId, from, text: String(text || '').trim(), ...extra });
}
// Messages from AI Hub itself carry a code, so the screen can show them in the boss's language.
const note = (groupId, code, data = {}, extra = {}) => say(groupId, 'system', NOTES[code] ? NOTES[code](data) : code, { kind: 'note', code, data, ...extra });
const nameOf = (id) => store.get('member', id)?.name.en || id;
const NOTES = {
  no_engine: (d) => `${nameOf(d.member)} can't start: ${d.engine} is ${d.why}.`,
  plan_bad: () => 'The manager did not give a usable plan. Write again or say it in other words.',
  manager_failed: (d) => `The manager could not answer: ${d.error}`,
  member_failed: (d) => `${nameOf(d.member)} could not answer: ${d.error}`,
  retry: (d) => `"${d.title}" stopped halfway, so it starts once more.`,
  handover: (d) => `"${d.title}" goes from ${nameOf(d.from)} to ${nameOf(d.to)}.`,
  backup: (d) => `${nameOf(d.member)} goes on with ${d.engine}, because ${d.was} is used up or not available.`,
  waits_limit: (d) => `"${d.title}" waits until the limit of ${d.engine} comes back.`,
  blocked: (d) => `"${d.title}" is stuck: ${d.why}`,
  clash: (d) => `"${d.title}" changed files that someone else changed too. ${nameOf(d.member)} brings them together.`,
  applied: (d) => `"${d.title}" passed and is now in the folder: ${d.count} file(s).`,
  kept_files: (d) => `The boss kept ${d.count} file(s) that "${d.title}" wanted to delete.`,
  max_runs: (d) => `This job has used ${d.runs} AI runs. It waits for the boss.`,
  stopped: () => 'The boss stopped the work.',
  resumed: () => 'The work goes on.',
  approved: () => 'The boss approved the plan.',
  job_waits: () => 'Nothing more can go on by itself. The boss decides what to do with the stuck work.',
  folder: (d) => `The folder can't be used: ${d.why}`,
};

// ---------- one AI run ----------

function pickEngine(group, member) {
  if (group.demo) return { engine: 'demo' };
  const list = [member.engine, member.backup].filter((e) => e && ENGINES[e]);
  const good = list.find(usable);
  if (good) return { engine: good, was: good !== member.engine ? member.engine : null };
  const first = store.get('engine', member.engine);
  const until = Math.min(...list.map((e) => store.get('engine', e)?.limitUntil || Infinity));
  return { engine: null, name: ENGINES[member.engine].name, until: Number.isFinite(until) ? until : null, why: first?.limitUntil > Date.now() ? 'limit' : first?.state || 'missing' };
}

/**
 * Runs one member once. kind: manage, discuss, direct, work, check, test, report.
 * `prompt` is a function, because it depends on the tool that is really used.
 */
async function runMember({ group, member, kind, job, task, prompt, cwd, url, sites, demo }) {
  const pick = pickEngine(group, member);
  if (!pick.engine) return { ok: false, kind: pick.why === 'limit' ? 'limit' : 'missing', error: `${pick.name}: ${pick.why}`, until: pick.until, engineName: pick.name, noRun: true };
  const E = ENGINES[pick.engine];
  if (pick.was && task && task.lastEngine !== pick.engine) note(group.id, 'backup', { member: member.id, engine: E.name, was: ENGINES[pick.was].name });
  if (task) task.lastEngine = pick.engine;
  const mode = ['work', 'check'].includes(kind) ? 'work' : 'talk';
  const can = P.canOf(member, pick.engine);
  const run = store.put('run', { id: newId('run'), groupId: group.id, memberId: member.id, jobId: job?.id, taskId: task?.id, engine: pick.engine, kind, status: 'running', startedAt: Date.now(), act: null });
  const runDir = path.join(DIRS.runs, run.id);
  fs.mkdirSync(runDir, { recursive: true });
  const ctl = new AbortController();
  active.set(run.id, ctl);
  const clock = { paused: 0 };
  const who = { groupId: group.id, jobId: job?.id, taskId: task?.id, memberId: member.id, runId: run.id };
  const onEvent = (e) => {
    if (e.type === 'act') { store.log(run.id, e.tool, e.text); store.patch('run', run.id, { act: { tool: e.tool, text: e.text, at: Date.now() } }); } else store.log(run.id, 'text', e.text);
  };
  let hands = null, mcp = null;
  try {
    const browser = kind === 'test' || (kind === 'check' && url && can.browser);
    can.web = can.web && (kind === 'work' || kind === 'check') && (task?.kind === 'research' || kind === 'work');
    if (browser) hands = new Hands({ ...who, profile: group.browserProfile || group.id, sites: sites || [], openWeb: false, forms: rules(group).formsOnTestSite, signal: ctl.signal, clock, onAct: (a) => onEvent({ type: 'act', tool: 'browser', text: `${a.do} ${a.text || ''}`.trim() }) });
    const tools = [...(['work', 'check', 'test'].includes(kind) ? ['permission'] : []), ...(['work', 'test'].includes(kind) ? ['say_to_team'] : []), ...(kind === 'test' ? ['report_result'] : []), ...(browser ? BROWSER_TOOLS.map((t) => t[0]) : [])];
    can.hubTools = tools;
    const ctx = {
      runId: run.id, tools, who, signal: ctl.signal, clock, hands,
      policy: { root: cwd, canRun: can.run && mode === 'work', canWeb: can.web, canWrite: mode === 'work' },
      say: (text) => say(group.id, member.id, text, { jobId: job?.id, taskId: task?.id }),
      result: (r) => addResult(task, run, hands, r),
    };
    if (tools.length && E.caps.browser) mcp = openMcp(ctx);
    // A tool without a look-only mode answers from an empty folder.
    // The others look at a copy of the folder without its keys; a folder that is too big is only described in words
    let dir = cwd || runDir;
    if (mode === 'talk') dir = E.talkInEmptyFolder || !cwd ? runDir : await ws.mirror(cwd, path.join(DIRS.work, `look_${group.id}`), envOpt(group)).catch(() => runDir);
    const text = prompt({ engine: pick.engine, can });
    store.log(run.id, 'prompt', text);
    const res = await runEngine(pick.engine, { mode, can, cwd: dir, prompt: text, model: pick.engine === member.engine ? member.model : '', mcp: mcp && `http://127.0.0.1:${globalThis.AIHUB_PORT}/mcp/${mcp.token}`, runDir, signal: ctl.signal, clock, onEvent, kind, ctx, demo });
    store.log(run.id, res.ok ? 'answer' : 'error', res.ok ? res.text : `${res.kind}: ${res.error}`);
    store.patch('run', run.id, { status: res.ok ? 'ok' : res.kind === 'stopped' ? 'stopped' : 'failed', problem: res.ok ? '' : res.kind, endedAt: Date.now(), usage: res.usage || null, act: null });
    return { ...res, run, engineName: E.name };
  } catch (e) {
    store.log(run.id, 'error', e.stack || e.message);
    store.patch('run', run.id, { status: ctl.signal.aborted ? 'stopped' : 'failed', problem: 'crash', endedAt: Date.now(), act: null });
    return { ok: false, kind: ctl.signal.aborted ? 'stopped' : e.code === 'no_browser' ? 'no_browser' : 'crash', error: e.message, run, engineName: E.name };
  } finally {
    active.delete(run.id);
    mcp?.close();
    await hands?.close();
    fs.rm(runDir, { recursive: true, force: true }, () => {});
  }
}

const countRuns = (jobId) => store.list('run', (r) => r.jobId === jobId).length;
const isBusy = (memberId, groupId) => store.list('run', (r) => r.status === 'running' && r.memberId === memberId && r.groupId === groupId && ['work', 'check', 'test'].includes(r.kind)).length > 0;
const runningNow = () => store.list('run', (r) => r.status === 'running').length;
/** "Gemini: auth: what the tool printed". The screen turns the first two into plain words and keeps the rest behind a button. */
const errorText = (r) => (r.noRun ? r.error : [r.engineName, r.kind, r.error && String(r.error).slice(0, 1500)].filter(Boolean).join(': '));

async function folderTree(group) {
  try { return ws.treeText(await ws.scan(group.folder, { hash: false, ...envOpt(group) })); } catch (e) { return `(the folder could not be read: ${e.message})`; }
}

// ---------- the boss writes ----------

export async function bossSays(groupId, text) {
  const group = store.get('group', groupId);
  say(groupId, 'boss', text);
  const named = mentioned(group, text);
  if (named && named.id !== group.managerId) return directAnswer(group, named);
  return callManager(groupId);
}

export function mentioned(group, text) {
  // "@Nil" must not catch "@Nila", so the longest name that fits wins
  const t = text.toLowerCase().normalize('NFC');
  const hits = team(group).flatMap((m) => [m.name.bn, m.name.en].map((n) => [n.toLowerCase().normalize('NFC'), m])).filter(([n]) => n && t.includes(`@${n}`));
  return hits.sort((a, b) => b[0].length - a[0].length)[0]?.[1] || null;
}

async function directAnswer(group, member) {
  const job = activeJob(group.id);
  const tree = await folderTree(group);
  const r = await runMember({ group, member, kind: 'direct', job, cwd: group.folder, prompt: () => P.directPrompt({ group, me: member, tree, chat: chatOf(group.id), job, tasks: job ? tasksOf(job.id) : [] }), demo: { chat: chatOf(group.id) } });
  if (r.ok) say(group.id, member.id, P.readJson(r.text)?.say || r.text, { jobId: job?.id });
  else if (r.kind !== 'stopped') note(group.id, 'member_failed', { member: member.id, error: errorText(r) });
}

/** The manager reads the chat and answers, plans, asks or changes the plan. One turn at a time per group. */
export async function callManager(groupId) {
  const q = managerQueue.get(groupId) || { busy: false, again: false };
  managerQueue.set(groupId, q);
  if (q.busy) { q.again = true; return; }
  q.busy = true;
  try {
    do { q.again = false; await managerTurn(store.get('group', groupId)); } while (q.again && store.get('group', groupId));
  } finally { q.busy = false; }
}

const managersOf = (g) => [g.managerId, g.deputyId].filter(Boolean).map((id) => store.get('member', id)).filter(Boolean);

async function askManager(group, opts) {
  let r;
  for (const m of managersOf(group)) {
    r = await runMember({ ...opts, group, member: m, cwd: group.folder, prompt: (x) => opts.prompt(m, x) });
    if (r.ok || r.kind === 'stopped') return { ...r, member: m };
  }
  return { ...r, member: store.get('member', group.managerId) };
}

async function managerTurn(group, objections = null) {
  const job = activeJob(group.id);
  const tasks = job ? tasksOf(job.id) : [];
  const tree = await folderTree(group);
  const chat = chatOf(group.id);
  const request = chat.filter((m) => m.from === 'boss').at(-1)?.text || '';
  store.patch('group', group.id, { asking: false });
  const members = team(group);
  const planning = !job || ['planning', 'discussing', 'plan_ready'].includes(job.status);
  const r = await askManager(group, { kind: 'manage', job, prompt: (m) => P.managerPrompt({ group, me: m, members, tree, job, tasks, chat, objections }), demo: { group, members, chat, tasks, request, tree, job } });
  if (!r.ok) { if (r.kind !== 'stopped') note(group.id, 'manager_failed', { error: errorText(r), why: r.kind, engine: r.engineName }); return; }
  const a = P.readJson(r.text);
  const me = r.member.id;
  if (!a?.action) { say(group.id, me, r.text.replace(/```[\s\S]*?```/g, '').trim() || '…'); return; }
  if (a.action === 'ask') {
    const qs = (a.questions || []).slice(0, 3).map(String);
    say(group.id, me, [a.say, ...qs.map((x, i) => `${i + 1}. ${x}`)].filter(Boolean).join('\n'), { kind: 'question', jobId: job?.id });
    store.patch('group', group.id, { asking: true });
    return;
  }
  if (a.action === 'plan' && planning) return takePlan(group, job, a, me, request, !!objections);
  if (a.action === 'update' && job) return takeUpdate(group, job, a, me);
  say(group.id, me, a.say || '', { jobId: job?.id });
}

// ---------- the plan, checked by code ----------

const KINDS = ['files', 'test_site', 'research'];

/** Makes a plan safe to run: real members, a checker who is not the maker, no circles. */
export function cleanTasks(group, list, existing = []) {
  const members = team(group);
  const byId = new Map(members.map((m) => [m.id, m]));
  const find = (x) => { const n = String(x || '').toLowerCase().normalize('NFC').trim(); return byId.get(String(x || '').trim()) || members.find((m) => [m.name.en, m.name.bn].some((y) => y.toLowerCase().normalize('NFC') === n)); };
  const engineCan = (m, what) => group.demo || P.canOf(m)[what];
  const others = members.filter((m) => m.id !== group.managerId);
  const out = [];
  const keys = new Set(existing.map((t) => t.key));
  for (const raw of (Array.isArray(list) ? list : []).slice(0, 20)) {
    if (!raw?.title) continue;
    let key = String(raw.key || `t${keys.size + 1}`).slice(0, 20);
    while (keys.has(key)) key = `${key}x`;
    keys.add(key);
    const kind = KINDS.includes(raw.kind) ? raw.kind : 'files';
    let owner = find(raw.owner);
    const need = kind === 'test_site' ? 'browser' : kind === 'research' ? 'web' : null;
    if (!owner || (need && !engineCan(owner, need) && !(kind === 'research'))) owner = (need && members.find((m) => engineCan(m, need))) || owner || others[0] || members[0];
    let checker = find(raw.checker);
    if (kind === 'test_site') checker = null; // the report itself is the result
    else if (!checker || checker.id === owner.id) {
      const free = members.filter((m) => m.id !== owner.id);
      checker = free.find((m) => m.id !== group.managerId && m.engine !== owner.engine) || free.find((m) => m.id !== group.managerId) || free[0] || null;
    }
    out.push({ key, title: String(raw.title).slice(0, 120), details: String(raw.details || raw.title), done_when: String(raw.done_when || raw.title), kind, owner: owner.id, checker: checker?.id || null,
      after: Array.isArray(raw.after) ? raw.after.map(String) : [], url: kind === 'test_site' ? String(raw.url || '') : '' });
  }
  const all = new Map([...existing.map((t) => [t.key, t.after]), ...out.map((t) => [t.key, t.after])]);
  for (const t of out) {
    t.after = [...new Set(t.after)].filter((k) => k !== t.key && all.has(k));
    all.set(t.key, t.after);
    // a link that leads back to itself is dropped
    const reaches = (k, seen = new Set()) => k === t.key || (!seen.has(k) && seen.add(k) && (all.get(k) || []).some((n) => reaches(n, seen)));
    t.after = t.after.filter((k) => !reaches(k));
    all.set(t.key, t.after);
  }
  return out;
}

const addTasks = (group, job, list, from = 0) => list.forEach((t, i) => store.put('task', { id: newId('task'), groupId: group.id, jobId: job.id, order: from + i, status: 'todo', returns: 0, tries: 0, notes: [], ...t }));

async function takePlan(group, job, a, managerId, request, final) {
  const list = cleanTasks(group, a.tasks);
  if (!list.length) { note(group.id, 'plan_bad'); return; }
  if (!job) job = store.put('job', { id: newId('job'), groupId: group.id, title: String(a.title || request).slice(0, 120), request, status: 'planning', allowed: [], runLimit: rules(group).maxRuns, rounds: 0 });
  else {
    for (const t of tasksOf(job.id)) store.del('task', t.id);
    // a new wish of the boss about the same job is added to what was asked first
    store.patch('job', job.id, { title: String(a.title || job.title).slice(0, 120), request: job.request.includes(request) ? job.request : `${job.request}\n${request}` });
  }
  addTasks(group, job, list);
  say(group.id, managerId, a.say || job.title, { kind: 'plan', jobId: job.id });
  const talkers = [...new Set(list.flatMap((t) => [t.owner, t.checker]))].filter((id) => id && id !== managerId).map((id) => store.get('member', id));
  if (rules(group).discuss && talkers.length && !final && job.rounds < 1) {
    store.patch('job', job.id, { status: 'discussing', rounds: job.rounds + 1 });
    await discuss(group, job, talkers);
  } else ready(group, job);
}

async function discuss(group, job, talkers) {
  const objections = [];
  const queue = [...talkers];
  const one = async () => {
    for (let m = queue.shift(); m; m = queue.shift()) {
      const tasks = tasksOf(job.id);
      const r = await runMember({ group, member: m, kind: 'discuss', job, cwd: group.folder, prompt: () => P.discussPrompt({ group, me: m, job, tasks }), demo: { me: m, tasks } });
      if (!r.ok) { if (r.kind !== 'stopped') note(group.id, 'member_failed', { member: m.id, error: errorText(r) }, { jobId: job.id }); continue; }
      const a = P.readJson(r.text) || { say: r.text, agree: true };
      say(group.id, m.id, [a.say, a.agree === false && a.change].filter(Boolean).join('\n'), { kind: a.agree === false ? 'objection' : 'talk', jobId: job.id });
      if (a.agree === false && a.change) objections.push(`${m.name.en}: ${a.change}`);
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, settings().maxParallel) }, one));
  if (store.get('job', job.id)?.status !== 'discussing') return; // stopped meanwhile
  if (objections.length) {
    await managerTurn(group, objections.join('\n'));
    if (store.get('job', job.id)?.status === 'discussing') ready(group, job);
  } else ready(group, job);
}

function ready(group, job) {
  if (rules(group).approvePlan) store.patch('job', job.id, { status: 'plan_ready' });
  else { store.patch('job', job.id, { status: 'running', startedAt: Date.now() }); tick(job.id); }
}

export function approvePlan(jobId) {
  const job = store.get('job', jobId);
  if (job?.status !== 'plan_ready') return false;
  store.patch('job', jobId, { status: 'running', startedAt: Date.now() });
  note(job.groupId, 'approved', {}, { jobId });
  journal(`Plan approved: ${job.title}`, { groupId: job.groupId, by: 'boss' });
  tick(jobId);
  return true;
}

function takeUpdate(group, job, a, managerId) {
  const tasks = tasksOf(job.id);
  const added = cleanTasks(group, a.add, tasks);
  addTasks(group, job, added, tasks.length);
  for (const key of a.cancel || []) { const t = tasks.find((x) => x.key === key); if (t && !['done', 'doing', 'checking'].includes(t.status)) store.patch('task', t.id, { status: 'cancelled' }); }
  for (const n of a.notes || []) { const t = tasks.find((x) => x.key === n.key); if (t && t.status !== 'done') store.patch('task', t.id, { notes: [...t.notes, String(n.note)] }); }
  say(group.id, managerId, a.say || '', { jobId: job.id, kind: added.length ? 'plan' : 'talk' });
  if (job.status === 'needs_you' && added.length) store.patch('job', job.id, { status: 'running' });
  tick(job.id);
}

// ---------- the work ----------

/** Looks at the board and starts whatever can start now. Safe to call at any time. */
export async function tick(jobId) {
  if (ticking.has(jobId)) return;
  ticking.add(jobId);
  try {
    const job = store.get('job', jobId);
    if (job?.status !== 'running') return;
    const group = store.get('group', job.groupId);
    const tasks = tasksOf(jobId);
    const finished = (k) => { const t = tasks.find((x) => x.key === k); return !t || RESTING.includes(t.status); };
    for (const t of tasks) {
      if (t.status !== 'todo' || t.notBefore > Date.now() || !t.after.every(finished)) continue;
      if (countRuns(jobId) >= job.runLimit) {
        store.patch('job', jobId, { status: 'needs_you', why: 'max_runs' });
        note(group.id, 'max_runs', { runs: countRuns(jobId) }, { jobId });
        return;
      }
      if (runningNow() >= settings().maxParallel || isBusy(t.owner, group.id)) continue;
      store.patch('task', t.id, { status: 'doing', startedAt: t.startedAt || Date.now(), why: '' });
      doTask(group, job, t).catch((e) => block(group, t, e.message)).finally(() => tickAll());
    }
    const now = tasksOf(jobId);
    if (now.every((t) => RESTING.includes(t.status))) { await finish(group, job); return; }
    const moving = now.some((t) => ['doing', 'checking', 'waiting'].includes(t.status) || (t.status === 'todo' && (t.notBefore > Date.now() || t.after.every(finished))));
    if (!moving) { store.patch('job', jobId, { status: 'needs_you', why: 'blocked' }); note(group.id, 'job_waits', {}, { jobId }); }
  } finally { ticking.delete(jobId); }
}
export function tickAll() { for (const j of store.list('job', (x) => x.status === 'running')) tick(j.id); }

function block(group, task, why) {
  store.patch('task', task.id, { status: 'blocked', why: String(why).slice(0, 600) });
  note(group.id, 'blocked', { title: task.title, why: String(why).slice(0, 300) }, { jobId: task.jobId, taskId: task.id });
}

const stillOn = (task, ...states) => states.includes(store.get('task', task.id)?.status) && store.get('job', task.jobId)?.status === 'running';

async function doTask(group, job, task) {
  if (task.kind === 'test_site') return doTest(group, job, task);
  const dir = workDir(task.id);
  const research = task.kind === 'research';
  if (!task.base || !fs.existsSync(dir)) {
    try {
      if (research) { await fsp.rm(dir, { recursive: true, force: true }); await fsp.mkdir(dir, { recursive: true }); task.base = {}; } else task.base = await ws.makeCopy(group.folder, dir, envOpt(group));
    } catch (e) { return block(group, task, e.code === 'folder_too_big' ? 'The folder has too many or too large files. Choose a smaller folder.' : e.message); }
    store.put('task', task);
  }
  const member = store.get('member', task.owner);
  const tasks = tasksOf(job.id);
  const before = tasks.filter((t) => t.status === 'done').map((t) => `- ${t.title} (${nameOf(t.owner)}): ${t.result || ''}`.slice(0, 700)).join('\n');
  const tree = ws.treeText(await ws.scan(dir, { hash: false, ...envOpt(group) }));
  const site = await serveFolder(dir);
  const r = await runMember({ group, member, kind: 'work', job, task, cwd: dir, url: site?.url,
    prompt: ({ engine }) => P.workPrompt({ group, me: member, job, task: { ...task, engine }, tree, before, problems: task.problems, notes: task.notes, clash: task.clash, handover: task.handover, url: site?.url, showEnv: rules(group).showEnv }), demo: { me: member, task, dir, job, tasks } });
  site?.close();
  if (!stillOn(task, 'doing')) return;
  if (!r.ok) return workFailed(group, task, r);
  const a = P.readJson(r.text) || { status: 'done', say: r.text.slice(0, 600), result: r.text };
  if (a.status === 'stuck') return workFailed(group, task, { kind: 'stuck', error: a.say || a.result, said: a.say });
  if (a.say) say(group.id, member.id, a.say, { jobId: job.id, taskId: task.id });
  const drafts = (Array.isArray(a.drafts) ? a.drafts : []).slice(0, 30).filter((d) => d?.body);
  store.patch('task', task.id, { result: String(a.result || a.say || ''), drafts, clash: null, tries: 0 });
  return check(group, job, task);
}

async function workFailed(group, task, r) {
  if (r.kind === 'stopped') return;
  if (r.kind === 'no_browser') { block(group, task, 'no_browser'); return; }
  if (r.said) say(group.id, task.owner, r.said, { jobId: task.jobId, taskId: task.id, kind: 'stuck' });
  const others = group.memberIds.concat(group.managerId).map((id) => store.get('member', id)).filter((m) => m && m.id !== task.owner && m.id !== task.checker && !(task.had || []).includes(m.id));
  const fresh = others.find((m) => m.id !== group.managerId && !pickIsDead(group, m) && skillsFit(group, task, m));
  if (['limit', 'auth', 'missing', 'old'].includes(r.kind)) {
    if (r.kind !== 'limit' || !r.noRun) { const again = pickEngine(group, store.get('member', task.owner)); if (again.engine) return requeue(task); }
    if (fresh) return handOver(group, task, fresh, r);
    if (r.kind === 'limit') {
      const until = pickEngine(group, store.get('member', task.owner)).until || Date.now() + 3600000;
      store.patch('task', task.id, { status: 'todo', notBefore: until, why: 'limit' });
      note(group.id, 'waits_limit', { title: task.title, engine: r.engineName, until }, { jobId: task.jobId, taskId: task.id });
      return;
    }
    return block(group, task, errorText(r));
  }
  // "I am stuck" needs other eyes or the boss. Asking the same AI again would only use up its limit.
  if (r.kind === 'stuck') return fresh && !(task.had || []).length ? handOver(group, task, fresh, r) : block(group, task, r.error || 'stuck');
  const tries = task.tries + 1;
  store.patch('task', task.id, { tries });
  if (tries < 2) { note(group.id, 'retry', { title: task.title }, { jobId: task.jobId, taskId: task.id }); store.patch('task', task.id, { notes: [...task.notes, `The last try ended like this: ${errorText(r)}`] }); return requeue(task); }
  if (fresh && !(task.had || []).length) return handOver(group, task, fresh, r);
  return block(group, task, errorText(r));
}
const pickIsDead = (g, m) => !pickEngine(g, m).engine;
const skillsFit = (g, t, m) => (t.kind === 'research' ? g.demo || P.canOf(m).web : t.kind === 'test_site' ? g.demo || P.canOf(m).browser : true);
const requeue = (task) => store.patch('task', task.id, { status: 'todo', notBefore: 0 });

function handOver(group, task, to, r) {
  note(group.id, 'handover', { title: task.title, from: task.owner, to: to.id }, { jobId: task.jobId, taskId: task.id });
  store.patch('task', task.id, { had: [...(task.had || []), task.owner], owner: to.id, tries: 0, handover: `${nameOf(task.owner)} worked on it until now and stopped (${errorText(r)}). Their files are still in this copy, maybe half finished. Look at what is there, then go on from it.` });
  requeue(task);
}

async function check(group, job, task) {
  const dir = workDir(task.id);
  const diff = await ws.changesIn(dir, task.base, envOpt(group));
  const view = { added: diff.added, changed: diff.changed, deleted: diff.deleted };
  store.patch('task', task.id, { diff: view });
  if (!ws.changeCount(diff) && !task.drafts?.length && task.kind === 'files' && !task.problems) {
    // nothing was made: a check of words alone is still a check, so it goes on, but the checker is told
    task.result = `${task.result}\n(AI Hub: no file was changed.)`;
  }
  const checker = task.checker && store.get('member', task.checker);
  if (!checker) return bring(group, job, task, diff);
  store.patch('task', task.id, { status: 'checking' });
  const copy = `${dir}-check`;
  await fsp.rm(copy, { recursive: true, force: true });
  await fsp.cp(dir, copy, { recursive: true, verbatimSymlinks: true });
  const site = await serveFolder(copy);
  const r = await runMember({ group, member: checker, kind: 'check', job, task, cwd: copy, url: site?.url,
    prompt: ({ engine }) => P.checkPrompt({ group, me: { ...checker, useEngine: engine }, job, task, diff: view, problems: task.problems, url: site?.url }), demo: { me: checker, task, dir: copy, diff: view } });
  site?.close();
  await fsp.rm(copy, { recursive: true, force: true }).catch(() => {});
  if (!stillOn(task, 'checking')) return;
  if (!r.ok) {
    if (r.kind === 'stopped') return;
    // someone else checks; never the maker
    const other = team(group).find((m) => m.id !== task.owner && m.id !== checker.id && !(task.hadChecker || []).includes(m.id) && !pickIsDead(group, m));
    if (other) { store.patch('task', task.id, { checker: other.id, hadChecker: [...(task.hadChecker || []), checker.id] }); note(group.id, 'handover', { title: task.title, from: checker.id, to: other.id }, { jobId: job.id, taskId: task.id }); return check(group, job, task); }
    return block(group, task, `The check could not run. ${errorText(r)}`);
  }
  const a = P.readJson(r.text);
  if (!a || typeof a.pass !== 'boolean') return block(group, task, 'The checker gave no clear answer.');
  const problems = (Array.isArray(a.problems) ? a.problems : []).map((p) => (typeof p === 'string' ? p : [p.what, p.where && `(${p.where})`, p.how && `: ${p.how}`].filter(Boolean).join(' ').replace(' : ', ': '))).join('\n- ');
  store.patch('task', task.id, { checkSays: [a.say, a.tried && `Tried: ${a.tried}`].filter(Boolean).join(' '), passed: a.pass });
  say(group.id, checker.id, [a.say, !a.pass && problems && `- ${problems}`].filter(Boolean).join('\n'), { kind: a.pass ? 'pass' : 'fail', jobId: job.id, taskId: task.id });
  if (a.pass) return bring(group, job, task, diff);
  const returns = task.returns + 1;
  store.patch('task', task.id, { returns, problems: `- ${problems || a.say}` });
  if (returns >= rules(group).maxReturns) return block(group, task, `It came back ${returns} times from the check. Last reason: ${problems || a.say}`);
  requeue(task);
}

/** Passed work goes into the real folder. Files that would be deleted wait for the boss. */
async function bring(group, job, task, diff) {
  const dir = workDir(task.id);
  const no = ws.folderProblem(group.folder);
  if (no) return block(group, task, `The work folder can't be used: ${no}`);
  const clash = async (conflicts) => {
    const clashes = (task.clashes || 0) + 1;
    if (clashes > 3) return block(group, task, `These files keep being changed by someone else: ${conflicts.join(', ')}`);
    task.base = await ws.rebase(group.folder, dir, diff, conflicts, envOpt(group));
    store.patch('task', task.id, { clashes, clash: conflicts, base: task.base });
    note(group.id, 'clash', { title: task.title, member: task.owner, files: conflicts }, { jobId: job.id, taskId: task.id });
    return requeue(task);
  };
  // looked at now, so the boss is not asked about files that change again anyway, and once more when they are written
  const early = await ws.conflictsOf(group.folder, task.base, diff);
  if (early.length) return clash(early);
  let keepDeleted = false;
  if (diff.deleted.length) {
    store.patch('task', task.id, { status: 'waiting' });
    const ctl = new AbortController();
    const id = `delete_${task.id}`;
    active.set(id, ctl);
    const a = await askBoss({ kind: 'delete', title: `${diff.deleted.length}`, detail: diff.deleted.join('\n'), groupId: group.id, jobId: job.id, taskId: task.id, memberId: task.owner }, ctl.signal);
    active.delete(id);
    if (a.expired) return;
    keepDeleted = !a.ok;
    if (keepDeleted) note(group.id, 'kept_files', { title: task.title, count: diff.deleted.length }, { jobId: job.id, taskId: task.id });
  }
  let changeId = null;
  const count = diff.added.length + diff.changed.length + (keepDeleted ? 0 : diff.deleted.length);
  if (count) {
    const r = await ws.applyChanges({ root: group.folder, copy: dir, base: task.base, diff, keepDeleted, info: { groupId: group.id, jobId: job.id, taskId: task.id, memberId: task.owner, title: task.title } });
    if (r.conflicts) return clash(r.conflicts);
    changeId = r.change.id;
  }
  for (const d of task.drafts || []) store.put('draft', { id: newId('draft'), groupId: group.id, jobId: job.id, taskId: task.id, memberId: task.owner, type: d.type === 'post' ? 'post' : 'email', to: String(d.to || ''), subject: String(d.subject || ''), body: String(d.body), why: String(d.why || ''), status: 'waiting' });
  store.patch('task', task.id, { status: 'done', doneAt: Date.now(), changeId, base: null, why: '' });
  if (count) note(group.id, 'applied', { title: task.title, count }, { jobId: job.id, taskId: task.id, changeId });
  await fsp.rm(dir, { recursive: true, force: true }).catch(() => {});
}

// ---------- testing a website by hand ----------

async function doTest(group, job, task) {
  const member = store.get('member', task.owner);
  let site = null, url = task.url;
  if (!/^https?:\/\//i.test(url)) {
    if (/^[\w-]+(\.[\w-]+)+/.test(url)) url = `https://${url}`;
    else if (group.startUrl) url = group.startUrl;
    else { site = await serveFolder(group.folder); url = site?.url; }
  }
  if (!url) return block(group, task, 'No address to test was given, and the folder has no index.html.');
  const report = store.put('report', { id: newId('report'), groupId: group.id, jobId: job.id, taskId: task.id, memberId: member.id, title: task.title, url: site ? '' : url, results: [], status: 'running' });
  store.patch('task', task.id, { reportId: report.id });
  const r = await runMember({ group, member, kind: 'test', job, task, cwd: undefined, url, sites: [new URL(url).hostname],
    prompt: () => P.testPrompt({ group, me: member, job, task, url, forms: rules(group).formsOnTestSite }), demo: { me: member, task, url } });
  site?.close();
  const done = store.get('report', report.id);
  store.patch('report', report.id, { status: r.ok ? 'done' : 'partial' });
  if (!stillOn(task, 'doing')) return;
  if (!r.ok) return workFailed(group, task, r);
  const a = P.readJson(r.text) || { say: r.text };
  if (a.status === 'stuck' || !done.results.length) return workFailed(group, task, { kind: 'stuck', error: a.say || 'No result was written down.', said: a.say });
  if (a.say) say(group.id, member.id, a.say, { jobId: job.id, taskId: task.id, kind: 'report', reportId: report.id });
  store.patch('task', task.id, { status: 'done', doneAt: Date.now(), result: String(a.result || a.say || ''), passed: true });
}

async function addResult(task, run, hands, r) {
  const report = task?.reportId && store.get('report', task.reportId);
  if (!report) return 'There is no report open.';
  // no result without having opened a page: nothing may be called tested that was not looked at
  if (r.result !== 'not_tested' && !hands?.n) return 'Open the site first. A function counts as tested only after you tried it.';
  const shot = hands?.n ? `${run.id}/${hands.n}.jpg` : null;
  const row = { feature: String(r.feature).slice(0, 160), result: ['works', 'broken', 'not_tested'].includes(r.result) ? r.result : 'not_tested', seen: String(r.seen || '').slice(0, 800), severity: r.result === 'broken' ? (r.severity || 'medium') : '', shot: r.result === 'not_tested' ? null : shot, url: hands?.page?.url() || '', at: Date.now() };
  const i = report.results.findIndex((x) => x.feature === row.feature);
  if (i >= 0) report.results[i] = row; else report.results.push(row);
  store.put('report', report);
  return 'Written down.';
}

/** The boss sends the broken functions of a report to a team as work. */
export function sendProblems(reportId, groupId) {
  const report = store.get('report', reportId);
  const bad = report?.results.filter((r) => r.result === 'broken') || [];
  if (!bad.length || !store.get('group', groupId)) return false;
  const from = store.get('group', report.groupId);
  say(groupId, 'boss', `${settings().chatLang === 'en' ? 'Fix these problems found in the test' : 'টেস্টে পাওয়া এই সমস্যাগুলো ঠিক করো'}${report.url ? ` (${report.url})` : ''}:\n${bad.map((b, i) => `${i + 1}. ${b.feature}: ${b.seen}`).join('\n')}`, { kind: 'handoff', fromGroup: from?.id, reportId });
  callManager(groupId);
  return true;
}

// ---------- the end of a job ----------

async function finish(group, job) {
  const tasks = tasksOf(job.id);
  store.patch('job', job.id, { status: 'finishing' });
  const reports = store.list('report', (r) => r.jobId === job.id).map((r) => `${r.title}: ${r.results.map((x) => `${x.feature} = ${x.result}`).join('; ')}`).join('\n');
  const r = await askManager(group, { kind: 'report', job, prompt: (m) => P.reportPrompt({ group, me: m, job, tasks, reports }), demo: { job, tasks } });
  if (store.get('job', job.id)?.status !== 'finishing') return;
  const text = r.ok ? (P.readJson(r.text)?.say || r.text) : '';
  store.patch('job', job.id, { status: 'done', doneAt: Date.now(), report: text });
  if (text) say(group.id, r.member.id, text, { kind: 'report', jobId: job.id });
  else note(group.id, 'manager_failed', { error: errorText(r) }, { jobId: job.id });
}

// ---------- the boss's buttons ----------

const stopRuns = (test) => { for (const [id, ctl] of active) { const run = store.get('run', id); const t = id.startsWith('delete_') && store.get('task', id.slice(7)); if (test(run || t)) ctl.abort(); } };

export function stopJob(jobId) {
  const job = store.get('job', jobId);
  if (!job || ['done', 'stopped'].includes(job.status)) return;
  const early = ['planning', 'discussing', 'plan_ready'].includes(job.status);
  store.patch('job', jobId, { status: early ? 'stopped' : 'paused', why: 'boss' });
  for (const t of tasksOf(jobId)) if (['doing', 'checking', 'waiting'].includes(t.status)) store.patch('task', t.id, { status: 'todo' });
  stopRuns((x) => x?.jobId === jobId);
  note(job.groupId, 'stopped', {}, { jobId });
  journal(`Stopped: ${job.title}`, { groupId: job.groupId, by: 'boss' });
}
export function stopAll() {
  for (const j of store.list('job', (x) => ['planning', 'discussing', 'running', 'finishing'].includes(x.status))) stopJob(j.id);
  for (const ctl of active.values()) ctl.abort();
}
export function resumeJob(jobId) {
  const job = store.get('job', jobId);
  if (!job || !['paused', 'needs_you'].includes(job.status)) return;
  if (job.why === 'max_runs') job.runLimit = countRuns(jobId) + 20;
  for (const t of tasksOf(jobId)) if (t.status === 'blocked') store.patch('task', t.id, { status: 'todo', tries: 0, returns: 0, clashes: 0, had: [], why: '' });
  store.patch('job', jobId, { status: 'running', why: '' });
  note(job.groupId, 'resumed', {}, { jobId });
  tick(jobId);
}
/** Ends a job for good. What already passed stays in the folder. */
export function closeJob(jobId) {
  stopJob(jobId);
  store.patch('job', jobId, { status: 'stopped' });
  for (const t of tasksOf(jobId)) if (t.status !== 'done') { store.patch('task', t.id, { status: 'cancelled' }); fs.rm(workDir(t.id), { recursive: true, force: true }, () => {}); }
}

/** The boss edits one line of the plan or helps a stuck piece. */
export function editTask(taskId, f) {
  const t = store.get('task', taskId);
  const group = t && store.get('group', t.groupId);
  if (!t || ['doing', 'checking', 'waiting', 'done'].includes(t.status)) return false;
  const ids = [group.managerId, ...group.memberIds];
  const next = {};
  if (f.title) next.title = String(f.title).slice(0, 120);
  if (f.details) next.details = String(f.details);
  if (f.owner && ids.includes(f.owner)) next.owner = f.owner;
  if (f.checker && ids.includes(f.checker)) next.checker = f.checker;
  if ((next.owner || t.owner) === (next.checker || t.checker) && t.checker) return false; // nobody passes their own work
  if (f.note) next.notes = [...t.notes, `From the boss: ${String(f.note)}`];
  if (f.action === 'retry') Object.assign(next, { status: 'todo', tries: 0, returns: 0, had: [], why: '', notBefore: 0 });
  if (f.action === 'cancel') next.status = 'cancelled';
  store.patch('task', taskId, next);
  const job = store.get('job', t.jobId);
  if (f.action && job.status === 'needs_you') store.patch('job', job.id, { status: 'running', why: '' });
  tick(t.jobId);
  return true;
}

/** After a restart nothing is running. Say so plainly and let the boss press "go on". */
export function recover() {
  for (const r of store.list('run', (x) => x.status === 'running')) store.patch('run', r.id, { status: 'stopped', problem: 'restart', endedAt: Date.now(), act: null });
  for (const t of store.list('task', (x) => ['doing', 'checking', 'waiting'].includes(x.status))) store.patch('task', t.id, { status: 'todo' });
  for (const r of store.list('report', (x) => x.status === 'running')) store.patch('report', r.id, { status: 'partial' });
  for (const j of store.list('job', (x) => ['planning', 'discussing', 'running', 'finishing'].includes(x.status))) {
    const has = tasksOf(j.id).length;
    store.patch('job', j.id, { status: has ? (j.status === 'discussing' || j.status === 'planning' ? 'plan_ready' : 'paused') : 'stopped', why: 'restart' });
  }
}
setInterval(tickAll, 20000).unref(); // wakes work that waited for a limit to come back
