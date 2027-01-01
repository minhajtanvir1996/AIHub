// How the installed Windows program talks to the server: lines out, words in, and an end that leaves nothing running.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import net from 'node:net';
import { once } from 'node:events';
import path from 'node:path';
import { tmp, sleep } from './helpers.js';

const start = (port, data = tmp('app')) => {
  const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', path.join(import.meta.dirname, '..', 'server', 'index.js')], { env: { ...process.env, AIHUB_APP: '1', AIHUB_DATA: data, AIHUB_OFFICE: tmp('office'), AIHUB_PORT: String(port), AIHUB_DEMO_FAST: '' }, stdio: ['pipe', 'pipe', 'pipe'] });
  const lines = [];
  let buf = '';
  child.stdout.on('data', (d) => { buf += d; const l = buf.split('\n'); buf = l.pop(); for (const x of l) if (x.startsWith('@aihub ')) lines.push(JSON.parse(x.slice(7))); });
  const line = async (ok) => { for (let i = 0; i < 400; i++) { const l = lines.find(ok); if (l) { lines.splice(lines.indexOf(l), 1); return l; } await sleep(25); } throw new Error(`no such line: ${JSON.stringify(lines)}`); };
  return { child, line, ended: once(child, 'exit') };
};
const free = async () => { const s = net.createServer().listen(0, '127.0.0.1'); await once(s, 'listening'); const p = s.address().port; s.close(); return p; };

test('the program gets an address, hears about running work, and "quit" ends it all', { timeout: 60000 }, async () => {
  const port = await free(), base = `http://127.0.0.1:${port}`, h = start(port);
  const { url } = await h.line((l) => l.do === 'show');
  const r = await fetch(url, { redirect: 'manual' });
  assert.equal(r.status, 302);
  assert.equal((await fetch(url, { redirect: 'manual' })).status, 403, 'an address works once');
  h.child.stdin.write('\uFEFF\nshow\n');
  const again = await h.line((l) => l.do === 'show');
  assert.notEqual(again.url, url);
  const headers = { cookie: r.headers.get('set-cookie').split(';')[0], origin: base, 'content-type': 'application/json' };
  const post = async (u, b) => (await fetch(`${base}/api/${u}`, { method: 'POST', headers, body: JSON.stringify(b || {}) })).json();
  const g = await post('groups', { name: 'x', folder: tmp('site'), demo: true, managerId: 'disha', memberIds: ['rup', 'prohori'], rules: { discuss: false, approvePlan: false } });
  await post(`groups/${g.id}/say`, { text: 'site' });
  await h.line((l) => l.do === 'state' && l.running > 0);
  h.child.stdin.write('quit\n');
  assert.equal((await h.ended)[0], 0);
});

test('the server ends when the program is gone, and says so when its place is taken', { timeout: 30000 }, async () => {
  const port = await free(), h = start(port);
  await h.line((l) => l.do === 'show');
  const second = start(port);
  assert.equal((await second.ended)[0], 3);
  h.child.stdin.end();
  assert.equal((await h.ended)[0], 0);
});

test('a tool is installed only after the boss has seen what it is', async () => {
  const { startHub } = await import('./helpers.js');
  const hub = await startHub();
  try {
    assert.equal((await hub.post('engines/claude/install')).status, 400);
    for (const e of (await hub.state()).engines.filter((x) => x.id !== 'demo')) assert.ok(e.install.win.includes(`https://${e.source}/`), e.id);
  } finally { await hub.stop(); }
});
