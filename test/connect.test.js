// One press: fetch the tool, sign in, try it. With stand-ins for the makers' tools; the real ones are tried in test/windows.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { sleep, startHub, tmp } from './helpers.js';
import { fakeMakers } from './makers.js';

let hub, m;
const engine = async (id) => (await hub.state()).engines.find((e) => e.id === id);
const press = async (id, o = {}) => assert.equal((await hub.post(`engines/${id}/connect`, { seen: true, ...o })).status, 200);
const wait = (id, f, what) => hub.until((s) => { const e = s.engines.find((x) => x.id === id); return e && f(e) && e; }, what, 120000); // the first PowerShell on a busy Windows takes its time
before(async () => { m = fakeMakers(); m.place('gemini', { version: '1.0.6' }); hub = await startHub({ env: m.env }); await wait('gemini', (e) => e.state === 'old', 'the old Gemini tool'); });
after(async () => { await hub?.stop(); });

test('nothing is fetched or opened before the press', async () => {
  assert.equal((await engine('claude')).state, 'missing');
  assert.equal((await hub.post('engines/claude/connect', {})).status, 400);
  assert.equal(m.calls('claude'), '');
  assert.ok(!/login$/m.test(m.calls('gemini')), m.calls('gemini'));
});

test('an old Gemini tool updates itself, then signs in and answers', async () => {
  await press('gemini');
  const asks = await wait('gemini', (e) => e.setup?.step === 'sign' && e.setup.link, 'the sign-in');
  assert.match(asks.setup.link, /^https:\/\/accounts\.google\.com\//);
  assert.equal(asks.version, '1.6.7');
  m.allow('gemini');
  const e = await wait('gemini', (x) => !x.setup && x.tried, 'the end');
  assert.deepEqual([e.state, e.tried, e.signedIn], ['ready', 'ok', true]);
});

test('a tool that is not there is fetched, and what stays undone is said plainly', async () => {
  m.breakInstall('muse');
  await press('muse');
  const e = await wait('muse', (x) => x.setup?.step === 'failed', 'the failure');
  assert.equal(e.setup.where, 'get');
  assert.match(e.setup.raw, /no such host/);
  assert.equal(e.setup.kind, 'network');
  m.mendInstall('muse');
  await press('muse');
  const asks = await wait('muse', (x) => x.setup?.code, 'the code');
  assert.deepEqual([asks.setup.link, asks.setup.code], ['https://auth.meta.com/oauth/device/?code=QTPG-CBKK', 'QTPG-CBKK']);
  m.allow('muse');
  assert.equal((await wait('muse', (x) => !x.setup && x.tried, 'the end')).state, 'ready');
});

test('cancel ends the sign-in, and it can start again', async () => {
  await press('codex');
  await wait('codex', (e) => e.setup?.step === 'sign', 'the sign-in');
  await hub.post('engines/codex/cancel');
  await wait('codex', (e) => !e.setup, 'the cancel');
  await sleep(300);
  assert.equal((await engine('codex')).state, 'signed_out');
  await press('codex');
  await wait('codex', (e) => e.setup?.step === 'sign', 'the second sign-in');
  m.allow('codex');
  assert.equal((await wait('codex', (e) => !e.setup && e.tried, 'the end')).state, 'ready');
});

test('a sign-in that the maker no longer takes is done once more', async () => {
  m.put('codex', 'refuse'); m.disallow('codex');
  const r = (await hub.post('engines/codex/try')).data;
  assert.equal(r.kind, 'auth');
  assert.equal((await engine('codex')).state, 'signed_out');
  await press('codex');
  await wait('codex', (e) => e.setup?.step === 'sign', 'the sign-in');
  m.allow('codex');
  const e = await wait('codex', (x) => !x.setup && x.tried, 'the end');
  assert.deepEqual([e.state, e.tried], ['ready', 'ok']);
});

test('a used-up limit counts as connected', async () => {
  m.put('codex', 'limit');
  await hub.post('engines/codex/try');
  const e = await engine('codex');
  assert.equal(e.state, 'ready');
  assert.ok(e.limitUntil > Date.now());
  m.drop('codex', 'limit');
  await hub.post('engines/codex/try');
  assert.equal((await engine('codex')).limitUntil, null);
});

test('new people start on an AI that is ready here, and a team moves with one press', async () => {
  const g = await hub.group({ memberIds: ['tuli', 'rup'] });
  let s = await hub.state();
  const inGroup = () => s.members.filter((x) => x.groupId === g.id);
  assert.deepEqual([...new Set(inGroup().map((x) => x.engine))], ['codex'], 'Claude is not there, ChatGPT is the first that is ready');
  const ids = inGroup().map((x) => x.id);
  await hub.post(`members/${ids[0]}`, { engine: 'claude', model: 'opus', backup: 'gemini' });
  await hub.post(`members/${ids[1]}`, { engine: 'muse' });
  await hub.post(`groups/${g.id}/say`, { text: 'hello' });
  assert.equal((await hub.post(`groups/${g.id}/move-ai`, { to: 'claude' })).data.error, 'not_ready');
  assert.equal((await hub.post(`groups/${g.id}/move-ai`, { to: 'gemini' })).data.moved, 1);
  s = await hub.state();
  const first = s.members.find((x) => x.id === ids[0]);
  assert.deepEqual([first.engine, first.model, first.backup], ['gemini', '', '']);
  assert.equal(s.members.find((x) => x.id === ids[1]).engine, 'muse', 'who is on an AI that works stays');
});
