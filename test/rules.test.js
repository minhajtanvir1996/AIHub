// What AI Hub does when things go wrong: limits, clashes, endless returns, deletions, bad plans, odd answers.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { startHub, tmp } from './helpers.js';

const FAKE = path.join(import.meta.dirname, 'fake-ai.js');
/** A front for the fake tool that the system can start: a .cmd file on Windows, a shell script elsewhere. */
function front(dir, tool) {
  const win = process.platform === 'win32', file = path.join(dir, win ? `${tool}.cmd` : tool);
  fs.writeFileSync(file, win ? `@"${process.execPath}" "${FAKE}" ${tool} %*\r\n` : `#!/bin/sh\nexec "${process.execPath}" "${FAKE}" ${tool} "$@"\n`, { mode: 0o755 });
  return file;
}
async function withAi(script, fn) {
  const dir = tmp('fake');
  const file = path.join(dir, 'script.mjs');
  fs.writeFileSync(file, `import fs from 'node:fs';\nconst dir = ${JSON.stringify(dir)};\nconst plan = (tasks) => ({ action: 'plan', say: 'plan', title: 'Job', tasks: tasks.map((t) => ({ title: t.key, details: 'do ' + t.key, kind: 'files', done_when: 'x', after: [], ...t })) });\nconst once = (n) => { const f = ${JSON.stringify(dir)} + '/' + n; const c = fs.existsSync(f) ? Number(fs.readFileSync(f)) : 0; fs.writeFileSync(f, String(c + 1)); return c; };\nexport async function reply({ tool, kind, prompt, args }) {\n${script}\n}`);
  const hub = await startHub({ env: { AIHUB_CLAUDE_BIN: front(dir, 'claude'), AIHUB_CODEX_BIN: front(dir, 'codex'), FAKE_AI_SCRIPT: file } });
  try { await hub.until((s) => s.engines.filter((e) => e.state === 'ready').length >= 3, 'the tools'); await fn(hub, dir); } finally { await hub.stop(); }
}
const quick = { discuss: false, approvePlan: false };
const end = (hub, s0 = 'done') => hub.until((s) => s.jobs[0]?.status === s0 && s, s0, 30000);

test('a used-up limit: the backup AI goes on from the same copy', async () => {
  await withAi(`
    if (kind === 'manage') return plan([{ key: 'a', owner: 'rup', checker: 'prohori' }]);
    if (kind === 'work' && tool === 'claude') { fs.writeFileSync('half.txt', 'half'); return { error: "You've hit your usage limit. Resets in 2 hours" }; }
    if (kind === 'work') { fs.writeFileSync('rest.txt', 'rest'); return { status: 'done', say: 'ok', result: 'r' }; }
    return { pass: true, say: 'ok' };`, async (hub) => {
    await hub.post('members/rup', { backup: 'codex' });
    for (const m of ['disha', 'prohori']) await hub.post(`members/${m}`, { engine: 'codex' });
    const folder = tmp('limit'), g = await hub.group({ folder, memberIds: ['rup', 'prohori'], rules: quick });
    await hub.post(`groups/${g.id}/say`, { text: 'go' });
    const s = await end(hub);
    assert.deepEqual(fs.readdirSync(folder).sort(), ['half.txt', 'rest.txt']);
    const e = s.engines.find((x) => x.id === 'claude');
    assert.ok(e.limitUntil > Date.now() + 3600e3 && e.limitUntil < Date.now() + 3 * 3600e3, 'the time was read from the message');
    assert.ok(s.messages.some((m) => m.code === 'backup'));
  });
});

test('no backup: another member takes over, with a note', async () => {
  await withAi(`
    if (kind === 'manage') return plan([{ key: 'a', owner: 'rup', checker: 'prohori' }]);
    if (kind === 'work' && tool === 'claude') return { error: 'usage limit reached' };
    if (kind === 'work') { fs.writeFileSync('a.txt', /YOU TAKE THIS OVER/.test(prompt) ? 'note seen' : 'no note'); return { status: 'done', say: 'ok', result: 'r' }; }
    return { pass: true, say: 'ok' };`, async (hub) => {
    for (const m of ['disha', 'prohori', 'bhit']) await hub.post(`members/${m}`, { engine: 'codex' });
    const folder = tmp('over'), g = await hub.group({ folder, memberIds: ['rup', 'bhit', 'prohori'], rules: quick });
    await hub.post(`groups/${g.id}/say`, { text: 'go' });
    const s = await end(hub);
    assert.equal(hub.role(s, s.tasks[0].owner), 'bhit');
    assert.equal(fs.readFileSync(path.join(folder, 'a.txt'), 'utf8'), 'note seen');
  });
});

test('work that keeps failing its check stops after three returns and asks the boss', async () => {
  await withAi(`
    if (kind === 'manage') return plan([{ key: 'a', owner: 'rup', checker: 'prohori' }]);
    if (kind === 'work') { fs.writeFileSync('a.txt', String(once('w'))); return { status: 'done', say: 'ok', result: 'r' }; }
    if (kind === 'check') return { pass: false, say: 'no', problems: [{ what: 'wrong', where: 'a.txt', how: 'open it' }] };
    return { say: 'x' };`, async (hub) => {
    const folder = tmp('loop'), g = await hub.group({ folder, memberIds: ['rup', 'prohori'], rules: quick });
    await hub.post(`groups/${g.id}/say`, { text: 'go' });
    const s = await end(hub, 'needs_you');
    assert.equal(s.tasks[0].status, 'blocked');
    assert.equal(s.tasks[0].returns, 3);
    assert.equal(s.runs.filter((r) => r.kind === 'work').length, 3);
    assert.deepEqual(fs.readdirSync(folder), [], 'work that did not pass never reaches the folder');
  });
});

test('deleting the boss\'s files waits for the boss, and No keeps them', async () => {
  await withAi(`
    if (kind === 'manage') return plan([{ key: 'a', owner: 'rup', checker: 'prohori' }]);
    if (kind === 'work') { fs.rmSync('old.txt'); fs.writeFileSync('new.txt', 'n'); return { status: 'done', say: 'ok', result: 'r' }; }
    return { pass: true, say: 'ok' };`, async (hub) => {
    const folder = tmp('del');
    fs.writeFileSync(path.join(folder, 'old.txt'), 'keep me');
    const g = await hub.group({ folder, memberIds: ['rup', 'prohori'], rules: quick });
    await hub.post(`groups/${g.id}/say`, { text: 'go' });
    const ask = await hub.until((s) => s.approvals.find((a) => a.status === 'pending'), 'the question');
    assert.equal(ask.detail, 'old.txt');
    assert.ok(fs.existsSync(path.join(folder, 'old.txt')));
    await hub.post(`approvals/${ask.id}`, { ok: false });
    await end(hub);
    assert.deepEqual(fs.readdirSync(folder).sort(), ['new.txt', 'old.txt']);
  });
});

test('two members change the same file: nothing is lost', async () => {
  await withAi(`
    if (kind === 'manage') return plan([{ key: 'a', owner: 'rup', checker: 'prohori' }, { key: 'b', owner: 'bhit', checker: 'prohori' }]);
    if (kind === 'work') {
      const me = prompt.includes('YOUR PIECE OF WORK: a') ? 'A' : 'B';
      if (fs.existsSync('shared.txt.aihub-mine')) { fs.writeFileSync('shared.txt', fs.readFileSync('shared.txt', 'utf8') + fs.readFileSync('shared.txt.aihub-mine', 'utf8').replace('start\\n', '')); return { status: 'done', say: 'merged', result: 'r' }; }
      fs.writeFileSync(dir + '/started-' + me, ''); // both must be at work at the same time
      for (let i = 0; i < 200 && !['A', 'B'].every((x) => fs.existsSync(dir + '/started-' + x)); i++) await new Promise((r) => setTimeout(r, 50));
      fs.appendFileSync('shared.txt', me + '\\n');
      return { status: 'done', say: 'ok', result: 'r' };
    }
    return { pass: true, say: 'ok' };`, async (hub) => {
    const folder = tmp('clash');
    fs.writeFileSync(path.join(folder, 'shared.txt'), 'start\n');
    const g = await hub.group({ folder, memberIds: ['rup', 'bhit', 'prohori'], rules: quick });
    await hub.post(`groups/${g.id}/say`, { text: 'go' });
    const s = await end(hub);
    assert.ok(s.messages.some((m) => m.code === 'clash'));
    assert.deepEqual(fs.readFileSync(path.join(folder, 'shared.txt'), 'utf8').trim().split('\n').sort(), ['A', 'B', 'start']);
    assert.deepEqual(fs.readdirSync(folder), ['shared.txt'], 'no helper files are left behind');
  });
});

test('a bad plan is put right by code: unknown people, own checker, circles', async () => {
  await withAi(`
    if (kind === 'manage') return plan([{ key: 'a', owner: 'rup', checker: 'rup', after: ['b'] }, { key: 'b', owner: 'nobody', checker: 'ghost', after: ['a', 'zzz'] }, { key: 'c', owner: 'rup', kind: 'test_site', url: 'https://example.com' }]);
    return { pass: true, say: 'x' };`, async (hub) => {
    const g = await hub.group({ folder: tmp('plan'), memberIds: ['rup', 'prohori', 'nirikh'], rules: { discuss: false } });
    await hub.post(`groups/${g.id}/say`, { text: 'go' });
    await hub.until((s) => s.jobs[0]?.status === 'plan_ready');
    const s = await hub.state(), [a, b, c] = s.tasks;
    assert.notEqual(a.owner, a.checker);
    assert.ok(g.memberIds.includes(b.owner) && b.owner !== b.checker);
    assert.ok(!(a.after.includes('b') && b.after.includes('a')), 'no circle');
    assert.equal(hub.role(s, c.owner), 'nirikh', 'only someone with a browser tests a site');
    const r = await hub.post(`tasks/${a.id}`, { checker: a.owner });
    assert.equal(r.status, 400, 'the boss can not make the maker the checker by accident');
  });
});

test('an objection in the chat leads to a second plan', async () => {
  await withAi(`
    if (kind === 'manage') return /ANSWERED YOUR PLAN/.test(prompt) ? plan([{ key: 'a', owner: 'bhit', checker: 'rup' }]) : plan([{ key: 'a', owner: 'rup', checker: 'bhit' }]);
    if (kind === 'discuss') return /You are Rup/.test(prompt) ? { say: 'not me', agree: false, change: 'Bhit should do it' } : { say: 'fine', agree: true };
    return { pass: true, say: 'x' };`, async (hub) => {
    const g = await hub.group({ folder: tmp('obj'), memberIds: ['rup', 'bhit'] });
    await hub.post(`groups/${g.id}/say`, { text: 'go' });
    await hub.until((s) => s.jobs[0]?.status === 'plan_ready');
    const s = await hub.state();
    assert.equal(s.tasks.length, 1);
    assert.equal(hub.role(s, s.tasks[0].owner), 'bhit');
    assert.ok(s.messages.some((m) => m.kind === 'objection'));
  });
});

test('a member who is stuck hands over, the deputy steps in for the manager, and @name answers directly', async () => {
  await withAi(`
    if (kind === 'manage') return tool === 'claude' ? { error: 'not logged in' } : plan([{ key: 'a', owner: 'rup', checker: 'prohori' }]);
    if (kind === 'direct') return { say: 'I am here' };
    if (kind === 'work') { if (once('t') < 1) return { status: 'stuck', say: 'I can not' }; fs.writeFileSync('a.txt', 'x'); return { status: 'done', say: 'ok', result: 'r' }; }
    return { pass: true, say: 'ok' };`, async (hub) => {
    for (const m of ['tuli', 'rup', 'bhit', 'prohori']) await hub.post(`members/${m}`, { engine: 'codex' });
    const g = await hub.group({ folder: tmp('dep'), memberIds: ['tuli', 'rup', 'bhit', 'prohori'], deputyId: 'tuli', rules: quick });
    await hub.post(`groups/${g.id}/say`, { text: 'go' });
    const s = await end(hub);
    assert.ok(s.messages.some((m) => m.kind === 'plan' && hub.role(s, m.from) === 'tuli'));
    assert.notEqual(hub.role(s, s.tasks[0].owner), 'rup');
    await hub.post(`groups/${g.id}/say`, { text: '@রূপ are you there?' });
    await hub.until((x) => x.messages.some((m) => hub.role(x, m.from) === 'rup' && m.text === 'I am here'));
  });
});

test('.env files stay away from the AIs', async () => {
  await withAi(`
    if (kind === 'manage') { fs.writeFileSync(dir + '/manager', fs.readdirSync('.').join(',')); return plan([{ key: 'a', owner: 'rup', checker: 'prohori' }]); }
    if (kind === 'work') { fs.writeFileSync('seen.txt', fs.readdirSync('.').join(',') + (prompt.includes('TOPSECRET') ? 'LEAK' : '')); return { status: 'done', say: 'ok', result: 'r' }; }
    return { pass: true, say: 'ok' };`, async (hub, dir) => {
    const folder = tmp('env');
    fs.writeFileSync(path.join(folder, '.env'), 'KEY=TOPSECRET');
    fs.writeFileSync(path.join(folder, 'app.js'), '');
    const g = await hub.group({ folder, memberIds: ['rup', 'prohori'], rules: quick });
    await hub.post(`groups/${g.id}/say`, { text: 'go' });
    await end(hub);
    assert.equal(fs.readFileSync(path.join(folder, 'seen.txt'), 'utf8'), 'app.js');
    assert.equal(fs.readFileSync(path.join(dir, 'manager'), 'utf8'), 'app.js', 'the manager looks at a copy without keys');
    assert.equal(fs.readFileSync(path.join(folder, '.env'), 'utf8'), 'KEY=TOPSECRET');
  });
});
