// The whole way with the demo AI: plan, talk, OK, work in copies, check, return, browser test, report, undo.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { hasBrowser, startHub, tmp } from './helpers.js';

let hub;
before(async () => { hub = await startHub(); });
after(() => hub.stop());

test('a group builds a small site, the check sends bad work back, and it can be undone', { timeout: 120000 }, async () => {
  const folder = tmp('site');
  const ids = hasBrowser() ? ['tuli', 'rup', 'prohori', 'nirikh'] : ['tuli', 'rup', 'prohori'];
  const g = await hub.group({ folder, demo: true, memberIds: ids });
  assert.equal(hub.role(await hub.state(), g.memberIds[0]), 'disha', 'the manager is always a member');
  await hub.post(`groups/${g.id}/say`, { text: 'Build a small website' });
  const job = await hub.until((s) => s.jobs.find((j) => j.status === 'plan_ready'), 'the plan');
  let s = await hub.state();
  const tasks = s.tasks.filter((t) => t.jobId === job.id);
  for (const t of tasks) assert.notEqual(t.owner, t.checker, 'nobody checks their own work');
  assert.ok(s.messages.some((m) => hub.role(s, m.from) === 'rup' && m.kind === 'talk'), 'members answer the plan in the chat');
  assert.deepEqual(fs.readdirSync(folder), [], 'nothing is written before the boss says OK');

  await hub.post(`jobs/${job.id}/approve`);
  await hub.until((x) => x.jobs.find((j) => j.id === job.id)?.status === 'done', 'the end of the job');
  s = await hub.state();
  const two = s.tasks.find((t) => t.key === 't2');
  assert.equal(two.returns, 1, 'the dead link was found once and sent back');
  assert.ok(s.messages.some((m) => m.kind === 'fail' && hub.role(s, m.from) === 'prohori'));
  assert.deepEqual(fs.readdirSync(folder).sort(), ['contact.html', 'index.html', 'style.css']);
  assert.ok(s.jobs.find((j) => j.id === job.id).report);

  if (hasBrowser()) {
    const r = s.reports.at(-1);
    assert.equal(r.status, 'done');
    assert.ok(r.results.length >= 5, JSON.stringify(r.results));
    assert.ok(r.results.every((x) => x.result !== 'broken'), JSON.stringify(r.results));
    assert.ok(r.results.some((x) => x.result === 'not_tested'), 'untested things are named');
    const shot = await fetch(`${hub.base}/shots/${r.results[0].shot}`, { headers: { cookie: hub.cookie } });
    assert.equal(shot.headers.get('content-type'), 'image/jpeg');
  }

  const change = s.changes.find((c) => c.taskId === two.id);
  const diff = await hub.get(`changes/${change.id}/diff?path=index.html`);
  assert.equal(diff.lines[0][0], '+');
  await hub.post(`changes/${change.id}/undo`);
  assert.deepEqual(fs.readdirSync(folder), ['style.css'], 'undo takes back only that piece');
});

test('undo leaves a file alone when the boss edited it later', async () => {
  const s = await hub.state();
  const first = s.changes.find((c) => !c.undone);
  fs.appendFileSync(path.join(first.root, 'style.css'), '/* mine */');
  const r = await hub.post(`changes/${first.id}/undo`);
  assert.deepEqual(r.data.left, ['style.css']);
  assert.ok(fs.existsSync(path.join(first.root, 'style.css')));
});

test('a folder that holds too much of the computer is refused', async () => {
  for (const folder of ['/', process.env.HOME || process.env.USERPROFILE, hub.data, process.platform === 'win32' ? 'C:\\Windows\\System32' : '/etc']) {
    const r = await hub.post('groups', { name: 'x', managerId: 'disha', memberIds: ['rup'], folder });
    assert.match(r.data.error, /^folder:/, folder);
  }
});

test('stop really stops, and the work can go on', { timeout: 60000 }, async () => {
  const slow = await startHub({ env: { AIHUB_DEMO_FAST: '' } });
  try {
    const g = await slow.group({ folder: tmp('stop'), demo: true, memberIds: ['tuli', 'rup', 'prohori'], rules: { discuss: false } });
    await slow.post(`groups/${g.id}/say`, { text: 'site' });
    const job = await slow.until((s) => s.jobs.find((j) => j.status === 'plan_ready'));
    await slow.post(`jobs/${job.id}/approve`);
    await slow.until((s) => s.runs.some((r) => r.status === 'running' && r.kind === 'work'));
    await slow.post('stop-all');
    await slow.until((s) => s.runs.every((r) => r.status !== 'running') && s.jobs[0].status === 'paused');
    await slow.post(`jobs/${job.id}/resume`);
    await slow.until((s) => s.jobs[0].status === 'done', 'the end after going on', 50000);
  } finally { await slow.stop(); }
});

test('after a restart the work waits for the boss, nothing is lost', { timeout: 60000 }, async () => {
  const one = await startHub({ env: { AIHUB_DEMO_FAST: '' } });
  const g = await one.group({ folder: tmp('restart'), demo: true, memberIds: ['tuli', 'rup', 'prohori'], rules: { discuss: false, approvePlan: false } });
  await one.post(`groups/${g.id}/say`, { text: 'site' });
  await one.until((s) => s.runs.some((r) => r.status === 'running' && r.kind === 'work'));
  await one.stop();
  const two = await startHub({ data: one.data, office: one.office });
  try {
    const s = await two.state();
    assert.equal(s.jobs[0].status, 'paused');
    assert.ok(s.tasks.every((t) => t.status === 'todo' || t.status === 'done'));
    await two.post(`jobs/${s.jobs[0].id}/resume`);
    await two.until((x) => x.jobs[0].status === 'done');
  } finally { await two.stop(); }
});
