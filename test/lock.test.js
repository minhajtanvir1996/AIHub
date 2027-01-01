// The lock (policy.js), the readers of AI answers, and who may reach the dashboard.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { startHub, tmp } from './helpers.js';

process.env.AIHUB_DATA = tmp('lockdata');
const { checkCommand, checkTool, checkSite, checkPress } = await import('../server/policy.js');
const { readJson } = await import('../server/prompts.js');
const { limitEnd, errorKind } = await import('../server/engines/index.js');
const { applyChanges, changesIn, diffLines, makeCopy } = await import('../server/workspace.js');
const { hideSecrets } = await import('../server/store.js');
const { commandFor } = await import('../server/engines/proc.js');

const root = tmp('root');
const ctx = { root, canRun: true, canWeb: true, canWrite: true };
const cmd = (c, x = {}) => checkCommand(c, { ...ctx, ...x }).decision;

test('everyday commands in the folder run by themselves', () => {
  for (const c of ['ls -la', 'npm test', 'npm run build && npm test', 'node server.js', 'git status', 'git add -A && git commit -m "x; y"', 'mkdir -p src/a && touch src/a/b.js', 'python3 main.py', 'cat a.txt | grep "a|b" | wc -l', 'echo "hi" > out.txt 2>&1',
    'curl http://localhost:3000/', 'rm -rf dist', 'Get-ChildItem | Select-Object Name', `cat "${path.join(root, 'a.txt')}"`, 'npm test 2>/dev/null', './run.sh', 'node -e "console.log(1)"']) assert.equal(cmd(c), 'allow', c);
});
test('anything beyond the folder asks the boss', () => {
  for (const c of ['npm install left-pad', 'npm ci', 'npx create-next-app x', 'pip install requests', 'git push origin main', 'git clone https://github.com/a/b', 'curl https://example.com', 'rm -rf ../other', 'cat /etc/passwd', 'rm -rf ~/Documents', 'echo $(whoami)', 'echo `id`', 'foo --bar', 'node -e "fetch(\'https://x.y\')"',
    'npm publish', 'find . -exec rm {} ;', 'cd .. && ls', 'ls; wget http://x.y', 'echo "open', 'composer require a/b', 'python3 -m pip install x']) assert.equal(cmd(c), 'ask', c);
});
test('some things are never done', () => {
  for (const c of ['shutdown /s', 'ls && sudo rm x', 'reg add HKLM\\x', 'format c:', 'schtasks /create', 'cat ~/.ssh/id_rsa', 'type .claude/.credentials.json', 'schtasks.exe /x', `cat "${process.env.AIHUB_DATA}/aihub.db"`, 'curl http://127.0.0.1:4321/api/state', 'net user x y /add']) assert.equal(cmd(c), 'deny', c);
});
test('an allowed program still can not leave the folder', () => {
  assert.equal(cmd('npm install x', { allowPrograms: ['npm'] }), 'allow');
  assert.equal(cmd('npm install x --prefix /opt/y', { allowPrograms: ['npm'] }), 'ask');
});
test('files: only inside the folder, also through links', () => {
  const t = (n, i, x = {}) => checkTool(n, i, { ...ctx, ...x }).decision;
  assert.equal(t('Write', { file_path: 'a/b.txt' }), 'allow');
  assert.equal(t('Write', { file_path: path.join(root, 'a.txt') }), 'allow');
  assert.equal(t('Write', { file_path: '../x.txt' }), 'deny');
  assert.equal(t('Read', { file_path: path.resolve(root, '..', 'x') }), 'deny');
  assert.equal(t('Write', { file_path: 'a.txt' }, { canWrite: false }), 'deny');
  assert.equal(t('Bash', { command: 'ls' }, { canRun: false }), 'deny');
  assert.equal(t('Agent', {}), 'deny');
  assert.equal(t('WebFetch', { url: 'https://example.com/a' }), 'allow');
  assert.equal(t('WebFetch', { url: `https://example.com/?d=${'x'.repeat(200)}` }), 'ask');
  assert.equal(t('WebFetch', { url: 'file:///etc/passwd' }), 'deny');
  try { fs.symlinkSync(tmp('elsewhere'), path.join(root, 'link'), 'junction'); } catch { return; }
  assert.equal(t('Write', { file_path: 'link/x.txt' }), 'deny');
});
test('the browser: whose sites, and which buttons', () => {
  const s = (u, x = {}) => checkSite(u, { sites: ['shop.example.com'], ...x }).decision;
  assert.equal(s('https://shop.example.com/a'), 'allow');
  assert.equal(s('http://localhost:3000'), 'allow');
  assert.equal(s('https://other.org'), 'ask');
  for (const u of ['https://www.facebook.com/x', 'https://mail.google.com', 'https://www.bkash.com', 'https://my.citybank.com', 'http://127.0.0.1:4321/', 'file:///c:/', 'https://accounts.google.com']) assert.equal(s(u), 'deny', u);
  const p = (host, label, isSubmit, forms) => checkPress({ host, label, isSubmit }, { forms }).decision;
  assert.equal(p('localhost', 'Pay now', true), 'allow');
  assert.equal(p('a.com', 'Menu'), 'allow');
  assert.equal(p('a.com', 'Pay now'), 'ask');
  assert.equal(p('a.com', 'অর্ডার করুন'), 'ask');
  assert.equal(p('a.com', 'Search', true, false), 'ask');
  assert.equal(p('a.com', 'Search', true, true), 'allow');
  assert.equal(p('a.com', 'Delete', true, true), 'ask');
});
test('answers from the AIs are read even when they are untidy', () => {
  assert.deepEqual(readJson('x\n```json\n{"a":1}\n```'), { a: 1 });
  assert.deepEqual(readJson('```json\n{"a":1}\n```\nand\n```json\n{"a":2}\n```'), { a: 2 });
  assert.deepEqual(readJson('Sure {"a":"has } brace","b":{"c":1}} bye'), { a: 'has } brace', b: { c: 1 } });
  assert.deepEqual(readJson(`\`\`\`json\n${JSON.stringify({ body: 'code: ```js\nx\n``` end' })}\n\`\`\``), { body: 'code: ```js\nx\n``` end' });
  assert.equal(readJson('nothing here'), null);
  const now = 1_800_000_000_000;
  assert.equal(limitEnd('resets in 2 hours 5 minutes', now), now + 125 * 60000);
  assert.equal(limitEnd('Claude AI usage limit reached|1800003600', now), 1800003600000);
  assert.equal(errorKind('You have hit your usage limit'), 'limit');
  assert.equal(errorKind('Not logged in. Please run /login'), 'auth');
  assert.equal(errorKind('segfault'), 'crash');
});
test('two members who finish at the same moment can not overwrite each other', async () => {
  const folder = tmp('race');
  fs.writeFileSync(path.join(folder, 'a.txt'), 'start');
  const jobs = [];
  for (const me of ['one', 'two']) {
    const copy = path.join(tmp('race-copy'), 'c');
    const base = await makeCopy(folder, copy, {});
    fs.writeFileSync(path.join(copy, 'a.txt'), me);
    jobs.push({ root: folder, copy, base, diff: await changesIn(copy, base, {}), info: {} });
  }
  const [r1, r2] = await Promise.all(jobs.map(applyChanges));
  assert.ok(r1.change);
  assert.deepEqual(r2.conflicts, ['a.txt']);
  assert.equal(fs.readFileSync(path.join(folder, 'a.txt'), 'utf8'), 'one');
});
test('small helpers', () => {
  assert.deepEqual(diffLines(['a', 'b', 'c'], ['a', 'x', 'c']), [[' ', 'a'], ['-', 'b'], ['+', 'x'], [' ', 'c']]);
  assert.ok(!hideSecrets('token=abcd1234efgh and sk-abcdefghijklmnop1234').match(/abcd1234|sk-abc/));
  if (process.platform === 'win32') assert.throws(() => commandFor('a.cmd', ['x & del y']));
});

test('only the boss\'s own browser reaches the dashboard', async () => {
  const hub = await startHub();
  const raw = (opts) => new Promise((ok) => { const r = http.request({ host: '127.0.0.1', port: hub.port, ...opts }, (res) => { res.resume(); ok(res.statusCode); }); r.end(opts.body); });
  try {
    const host = `127.0.0.1:${hub.port}`, good = { host, cookie: hub.cookie };
    assert.equal(await raw({ path: '/api/state', headers: { host } }), 401, 'no cookie');
    assert.equal(await raw({ path: '/', headers: { host } }), 403);
    assert.equal(await raw({ path: '/api/state', headers: { ...good, host: 'evil.com' } }), 403, 'another name for this computer');
    assert.equal(await raw({ path: '/api/stop-all', method: 'POST', headers: { ...good, origin: 'http://localhost:3000' } }), 403, 'another page');
    assert.equal(await raw({ path: '/api/stop-all', method: 'POST', headers: good }), 403, 'no origin');
    assert.equal(await raw({ path: '/api/state', headers: good }), 200);
    assert.equal(await raw({ path: `/?key=${hub.key}`, headers: { host } }), 403, 'the key works once');
    assert.equal(await raw({ path: '/mcp/abc', method: 'POST', headers: { host }, body: '{}' }), 404);
    assert.equal(await raw({ path: '/..%2fpackage.json', headers: good }), 403);
    assert.ok(!fs.readFileSync(path.join(hub.data, 'aihub.db')).includes(hub.cookie.split('=')[1]), 'the cookie itself is not stored');
  } finally { await hub.stop(); }
});
