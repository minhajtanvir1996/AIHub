// Groups of the boss's own making: own members, names, AIs and duties per group, and nothing shared between groups.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { hasBrowser, startHub, tmp } from './helpers.js';

let hub;
before(async () => { hub = await startHub(); });
after(() => hub.stop());

const one = (key, name, more = {}) => ({ key, name, title: 'Worker', about: `${name} does its part`, engine: 'claude', avatar: 'rup', can: { run: true }, ...more });
const open = (fields) => hub.post('groups', { name: 'Own', purpose: 'own', folder: tmp('own'), demo: true, ...fields });
const of = (s, g) => s.groups.find((x) => x.id === g.id).memberIds.map((id) => s.members.find((m) => m.id === id));

test('a group made from nothing keeps every detail the boss gave', async () => {
  const r = await open({ managerId: 'a', deputyId: 'b', members: [
    one('b', 'রাফি', { title: 'লোগো ডিজাইনার', engine: 'gemini', backup: 'claude', model: 'some-model', extra: 'Only blue', avatar: 'kolom', can: { web: true } }),
    one('a', 'Boss Bhai', { engine: 'codex' }), one('c', 'Rafi 2', { engine: 'gemini', can: { browser: true } })] });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  const s = await hub.state(), team = of(s, r.data);
  assert.deepEqual(team.map((m) => m.name.bn), ['Boss Bhai', 'রাফি', 'Rafi 2'], 'the manager comes first');
  assert.equal(r.data.managerId, team[0].id);
  assert.equal(r.data.deputyId, team[1].id);
  const { engine, backup, model, extra, avatar, can, title, about, groupId } = team[1];
  assert.deepEqual({ engine, backup, model, extra, avatar, can, title: title.bn, about: about.en, groupId }, { engine: 'gemini', backup: 'claude', model: 'some-model', extra: 'Only blue', avatar: 'kolom', can: { run: false, web: true, browser: false }, title: 'লোগো ডিজাইনার', about: 'রাফি does its part', groupId: r.data.id });
});

test('the same ready member in two groups is two members, and a change in one leaves the other alone', async () => {
  const a = (await open({ managerId: 'disha', memberIds: ['rup'] })).data, b = (await open({ managerId: 'disha', memberIds: ['rup'] })).data;
  let s = await hub.state();
  const before = JSON.stringify(of(s, b)), ready = JSON.stringify(s.members.find((m) => m.id === 'rup'));
  const list = of(s, a).map((m) => (m.from === 'rup' ? { ...m, name: 'Mitu', engine: 'codex', about: 'Only logos', can: { web: true } } : m));
  const r = await hub.post(`groups/${a.id}`, { members: list, managerId: a.managerId });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  s = await hub.state();
  assert.equal(of(s, a)[1].name.en, 'Mitu');
  assert.equal(of(s, a)[1].id, a.memberIds[1], 'the same member, with its history');
  assert.equal(JSON.stringify(of(s, b)), before);
  assert.equal(JSON.stringify(s.members.find((m) => m.id === 'rup')), ready);
  await hub.post('members/rup', { engine: 'muse' });
  s = await hub.state();
  assert.equal(JSON.stringify(of(s, b)), before, 'a change of the ready member does not reach a group');
  assert.equal((await hub.post(`groups/${b.id}`, { members: of(s, a), managerId: a.managerId })).data.error, 'members', 'a group can not take the members of another');
});

test('a team that can not work is refused, and nothing of it is stored', async () => {
  const count = (await hub.state()).members.length;
  const two = [one('a', 'A'), one('b', 'B')];
  for (const [fields, error] of [
    [{ managerId: 'a', members: [one('a', 'A')] }, 'members'], [{ managerId: 'zzz', members: two }, 'manager'],
    [{ managerId: 'a', members: [...two, one('c', '  ')] }, 'member_name'], [{ managerId: 'a', members: [...two, one('c', 'b')] }, 'same_name:b'],
    [{ managerId: 'a', members: Array.from({ length: 41 }, (_, i) => one(i ? `k${i}` : 'a', `N${i}`)) }, 'too_many'], [{ managerId: 'a', members: two, name: ' ' }, 'name'],
    [{ managerId: 'a', members: two, folder: '/' }, /^folder:/]]) {
    const r = await open(fields);
    if (error instanceof RegExp) assert.match(r.data.error, error); else assert.equal(r.data.error, error);
  }
  assert.equal((await hub.state()).members.length, count);
});

test('a member who left stays known in the old chat, and one with open work can not be taken out', { timeout: 60000 }, async () => {
  const g = (await open({ managerId: 'a', members: [one('a', 'Lead'), one('b', 'Maker'), one('c', 'Looker')], rules: { discuss: false } })).data;
  await hub.post(`groups/${g.id}/say`, { text: 'site' });
  const job = await hub.until((s) => s.jobs.find((j) => j.groupId === g.id && j.status === 'plan_ready'));
  let s = await hub.state();
  const owner = s.tasks.find((t) => t.jobId === job.id).owner, rest = of(s, g).filter((m) => m.id !== owner);
  const extra = [...rest, one('n', 'New one')];
  const go = () => hub.post(`groups/${g.id}`, { members: extra, managerId: rest[0].id });
  assert.equal((await go()).data.error, 'has_work');
  await hub.post(`jobs/${job.id}/close`);
  assert.equal((await go()).status, 200);
  s = await hub.state();
  assert.equal(s.members.find((m) => m.id === owner).left, true);
  assert.ok(!s.groups.find((x) => x.id === g.id).memberIds.includes(owner));
  await hub.post(`groups/${g.id}/remove`);
  assert.ok(!(await hub.state()).members.some((m) => m.groupId === g.id), 'a closed group takes its members with it');
});

test('a saved team can be used again and does not change with the group', async () => {
  const g = (await open({ managerId: 'a', deputyId: 'b', rules: { maxRuns: 77 }, members: [one('a', 'Lead'), one('b', 'Maker', { extra: 'Slowly' })] })).data;
  await hub.post(`groups/${g.id}/save-team`, { name: 'My team' });
  const s = await hub.state(), list = of(s, g);
  await hub.post(`groups/${g.id}`, { managerId: g.managerId, members: list.map((m, i) => (i ? { ...m, name: 'Else' } : m)) });
  const t = (await hub.state()).savedTeams.find((x) => x.name === 'My team');
  const r = await open({ name: 'Again', members: t.members, managerId: t.managerKey, deputyId: t.deputyKey, rules: t.rules });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  const again = of(await hub.state(), r.data);
  assert.deepEqual(again.map((m) => [m.name.bn, m.extra]), [['Lead', ''], ['Maker', 'Slowly']]);
  assert.equal(r.data.rules.maxRuns, 77);
  assert.equal(r.data.deputyId, again[1].id);
  assert.ok(again.every((m) => !list.some((x) => x.id === m.id)));
  await hub.post(`teams/${t.id}/remove`);
  assert.ok(!(await hub.state()).savedTeams.some((x) => x.id === t.id));
});

test('members the boss made up do a whole job, and @name reaches the right one', { timeout: 120000 }, async () => {
  const folder = tmp('made-up');
  const members = [one('a', 'প্রধান'), one('b', 'রাফি'), one('c', 'রাফি ২'), one('d', 'মিতু', { can: { browser: hasBrowser() } })];
  const g = (await open({ managerId: 'a', members, folder, rules: { approvePlan: false } })).data;
  await hub.post(`groups/${g.id}/say`, { text: 'সাইট বানাও' });
  await hub.until((s) => s.jobs.find((j) => j.groupId === g.id && j.status === 'done'), 'the end of the job');
  assert.deepEqual(fs.readdirSync(folder).sort(), ['contact.html', 'index.html', 'style.css']);
  await hub.post(`groups/${g.id}/say`, { text: '@রাফি ২ তুমি কেমন আছ?' });
  const s = await hub.until((x) => { const l = x.messages.filter((m) => m.groupId === g.id); const i = l.findLastIndex((m) => m.from === 'boss'); return i < l.length - 1 && x; }, 'an answer');
  assert.equal(s.messages.filter((m) => m.groupId === g.id).at(-1).from, g.memberIds[2]);
});

test('the groups of AI Hub 0.1.0 come along: same people, chat and work, each group with its own members', { timeout: 60000 }, async () => {
  const data = tmp('old'), folders = { 'fixture-one': tmp('old-one'), 'fixture-two': tmp('old-two') };
  fs.copyFileSync(path.join(import.meta.dirname, 'fixtures', 'version-1.db'), path.join(data, 'aihub.db'));
  const db = new DatabaseSync(path.join(data, 'aihub.db'));
  const all = db.prepare('SELECT kind, id, data FROM docs').all();
  const old = (kind) => all.filter((r) => r.kind === kind).map((r) => JSON.parse(r.data));
  for (const g of old('group')) db.prepare("UPDATE docs SET data = ? WHERE kind = 'group' AND id = ?").run(JSON.stringify({ ...g, folder: folders[path.basename(g.folder)] }), g.id);
  db.close();
  // while the old one is still open (same port), the new one changes nothing
  const busy = net.createServer().listen(0, '127.0.0.1'); await once(busy, 'listening');
  const early = spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', path.join(import.meta.dirname, '..', 'server', 'index.js')], { env: { ...process.env, AIHUB_DATA: data, AIHUB_PORT: String(busy.address().port) }, encoding: 'utf8' });
  busy.close();
  assert.match(early.stderr, /already running/);
  assert.ok(!fs.existsSync(path.join(data, 'aihub-before-version-2.db')));
  const next = await startHub({ data });
  try {
    const s = await next.state(), was = Object.fromEntries(old('member').map((m) => [m.id, m]));
    const now = (id) => s.members.find((m) => m.id === id);
    for (const g of old('group')) {
      const n = s.groups.find((x) => x.id === g.id);
      assert.deepEqual(n.memberIds.map((id) => [now(id).name, now(id).engine, now(id).groupId]), [g.managerId, ...g.memberIds.filter((id) => id !== g.managerId)].map((id) => [was[id].name, was[id].engine, g.id]));
      assert.equal(now(n.managerId).name.en, was[g.managerId].name.en);
      if (g.deputyId) assert.equal(now(n.deputyId).name.en, was[g.deputyId].name.en);
    }
    assert.deepEqual(s.messages.map((m) => [now(m.from)?.name.en || m.from, m.text]), old('message').map((m) => [was[m.from]?.name.en || m.from, m.text]));
    const rups = s.members.filter((m) => m.groupId && m.name.en === 'Ruposhi');
    assert.equal(rups.length, 2);
    const job = s.jobs[0], g = s.groups.find((x) => x.id === job.groupId);
    for (const t of s.tasks) assert.ok(g.memberIds.includes(t.owner) && g.memberIds.includes(t.checker));
    assert.ok(fs.existsSync(path.join(data, 'aihub-before-version-2.db')), 'the old data is kept');
    await next.post(`jobs/${job.id}/approve`);
    await next.until((x) => x.jobs[0].status === 'done', 'the old plan to be worked off');
    assert.ok(fs.existsSync(path.join(folders['fixture-one'], 'index.html')));
  } finally { await next.stop(); }
});
