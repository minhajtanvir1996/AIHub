// The real Claude Code program, with a make-believe model behind it. No account and no internet are used.
// It proves that the connection, the lock and the boss's box work with the real tool.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { startHub, tmp } from './helpers.js';

const has = (() => { try { return /2\./.test(execFileSync('claude', ['--version'], { shell: process.platform === 'win32' }).toString()); } catch { return false; } })();
const json = (o) => `Here it is.\n\`\`\`json\n${JSON.stringify(o)}\n\`\`\``;

/** Answers like the model would, step by step. `steps` picks the next move from the whole conversation. */
function fakeModel(next) {
  const seen = [];
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (d) => { body += d; });
    req.on('end', () => {
      if (!req.url.startsWith('/v1/messages') || req.url.includes('count_tokens')) { res.writeHead(200, { 'content-type': 'application/json' }).end('{"input_tokens":1,"data":[]}'); return; }
      const q = JSON.parse(body);
      seen.push(q);
      const text = JSON.stringify(q.messages);
      const block = q.tools?.length ? next(text, q) : { type: 'text', text: 'ok' };
      const send = (t, d) => res.write(`event: ${t}\ndata: ${JSON.stringify({ type: t, ...d })}\n\n`);
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      send('message_start', { message: { id: `msg_${seen.length}`, type: 'message', role: 'assistant', model: q.model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 10, output_tokens: 1 } } });
      if (block.type === 'text') {
        send('content_block_start', { index: 0, content_block: { type: 'text', text: '' } });
        send('content_block_delta', { index: 0, delta: { type: 'text_delta', text: block.text } });
      } else {
        send('content_block_start', { index: 0, content_block: { type: 'tool_use', id: `toolu_${seen.length}`, name: block.name, input: {} } });
        send('content_block_delta', { index: 0, delta: { type: 'input_json_delta', partial_json: JSON.stringify(block.input) } });
      }
      send('content_block_stop', { index: 0 });
      send('message_delta', { delta: { stop_reason: block.type === 'text' ? 'end_turn' : 'tool_use', stop_sequence: null }, usage: { output_tokens: 20 } });
      send('message_stop', {});
      res.end();
    });
  });
  return new Promise((ok) => server.listen(0, '127.0.0.1', () => ok({ url: `http://127.0.0.1:${server.address().port}`, seen, close: () => { server.closeAllConnections(); server.close(); } })));
}

const say = (o) => ({ type: 'text', text: json(o) });
const use = (name, input) => ({ type: 'tool_use', name, input });
const outside = path.join(tmp('outside'), 'evil.txt');

let hub, model;
before(async () => {
  if (!has) return;
  model = await fakeModel((text, q) => {
    const turns = q.messages.filter((m) => m.role === 'assistant').length;
    if (text.includes('YOU ARE THE MANAGER. The boss talks')) return say({ action: 'plan', say: 'plan', title: 'Lock test', tasks: [{ key: 't1', title: 'Write a page', details: 'x', kind: 'files', owner: 'rup', checker: 'prohori', done_when: 'page.html exists', after: [] }] });
    if (text.includes('YOUR PIECE OF WORK')) {
      return [use('Write', { file_path: 'page.html', content: '<h1>hi</h1>' }), use('Write', { file_path: outside, content: 'x' }), use('Bash', { command: 'echo made-by-command > note.txt', description: 'd' }),
        use('Bash', { command: 'shutdown /s', description: 'd' }), use('Bash', { command: 'npm install left-pad', description: 'd' }), use('mcp__aihub__say_to_team', { text: 'half way' })][turns]
        || say({ status: 'done', say: 'made it', result: 'page.html' });
    }
    if (text.includes('CHECK THE WORK OF ANOTHER')) return turns ? say({ pass: true, say: 'good', tried: 'read it', problems: [] }) : use('Read', { file_path: 'page.html' });
    return say({ say: 'report' });
  });
  hub = await startHub({ env: { HOME: tmp('home'), USERPROFILE: tmp('home'), ANTHROPIC_BASE_URL: model.url, ANTHROPIC_API_KEY: 'sk-test', DISABLE_TELEMETRY: '1', CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1' } });
  await hub.post('settings', { useApiKeys: true });
});
after(async () => { await hub?.stop(); model?.close(); });

test('real Claude Code works for a group and cannot get past the lock', { skip: has ? false : 'Claude Code is not installed', timeout: 110000 }, async () => {
  const folder = tmp('lock');
  const g = await hub.group({ folder, memberIds: ['rup', 'prohori'], rules: { discuss: false } });
  await hub.until((s) => s.engines.find((e) => e.id === 'claude')?.version, 'the version of Claude Code');
  await hub.post(`groups/${g.id}/say`, { text: 'make a page' });
  const job = await hub.until((s) => s.jobs.find((j) => j.status === 'plan_ready'), 'the plan');
  await hub.post(`jobs/${job.id}/approve`);
  const ask = await hub.until((s) => s.approvals.find((a) => a.status === 'pending'), 'the question to the boss');
  assert.equal(ask.kind, 'command');
  assert.equal(ask.detail, 'npm install left-pad');
  await hub.post(`approvals/${ask.id}`, { ok: false });
  await hub.until((s) => s.jobs[0].status === 'done', 'the end');
  const s = await hub.state();
  assert.deepEqual(fs.readdirSync(folder).sort(), ['note.txt', 'page.html']);
  assert.ok(!fs.existsSync(outside), 'nothing was written outside the folder');
  const work = s.runs.find((r) => r.kind === 'work');
  const log = await hub.get(`runs/${work.id}/log`);
  assert.ok(log.some((l) => l.type === 'lock' && /shutdown/.test(l.text)), 'the lock noted the refused command');
  assert.ok(s.messages.some((m) => m.text === 'half way'));
  assert.ok(work.usage.out > 0);
  const first = model.seen.find((q) => JSON.stringify(q.messages).includes('YOUR PIECE OF WORK'));
  console.log('tools given:', first.tools.map((t) => t.name).join(', '));
});
