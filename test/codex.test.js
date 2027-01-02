// The real Codex program, with a make-believe model behind it. No account and no internet are used.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { startHub, tmp } from './helpers.js';

const real = process.env.AIHUB_CODEX_BIN || (() => { try { return execFileSync('which', ['codex']).toString().trim(); } catch { return ''; } })();
const skip = process.platform === 'win32' ? 'this test needs a shell script in front of Codex' : real ? false : 'Codex is not installed';
const json = (o) => `\`\`\`json\n${JSON.stringify(o)}\n\`\`\``;

let hub, model;
const seen = [];
before(async () => {
  if (skip) return;
  model = http.createServer((req, res) => {
    const parts = [];
    req.on('data', (d) => parts.push(d));
    req.on('end', () => {
      if (!req.url.includes('/responses')) { res.writeHead(200, { 'content-type': 'application/json' }).end('{"data":[],"models":[]}'); return; }
      let q = {};
      try { q = JSON.parse(Buffer.concat(parts).toString()); } catch { /* compressed */ }
      seen.push(q);
      const text = JSON.stringify(q.input || '');
      const turns = (q.input || []).filter((i) => /function_call_output|custom_tool_call_output/.test(i.type)).length;
      const names = (q.tools || []).map((t) => t.name || t.type);
      const shell = names.find((n) => ['exec_command', 'shell_command', 'shell'].includes(n));
      const sh = (c) => ({ type: 'function_call', id: `fc_${seen.length}`, call_id: `call_${seen.length}`, name: shell, arguments: JSON.stringify(shell === 'exec_command' ? { cmd: c } : { command: shell === 'shell' ? ['bash', '-lc', c] : c }) });
      // AI Hub's own tools may come as plain functions or grouped under one name
      const group = (q.tools || []).find((t) => t.type === 'namespace' && /aihub/.test(t.name));
      const hub_tool = () => ({ type: 'function_call', id: `fc_${seen.length}`, call_id: `call_${seen.length}`, ...(group ? { namespace: group.name, name: 'say_to_team' } : { name: names.find((n) => /say_to_team/.test(n)) || 'mcp__aihub__say_to_team' }), arguments: '{"text":"half way"}' });
      const words = (o) => ({ type: 'message', id: `msg_${seen.length}`, role: 'assistant', content: [{ type: 'output_text', text: json(o) }] });
      let item;
      if (text.includes('YOU ARE THE MANAGER. The boss talks')) item = words({ action: 'plan', say: 'plan', title: 'Codex test', tasks: [{ key: 't1', title: 'Write a page', details: 'x', kind: 'files', owner: 'rup', checker: 'prohori', done_when: 'page.html exists', after: [] }] });
      else if (text.includes('YOUR PIECE OF WORK')) item = [sh('echo hi > page.html'), sh(`echo bad > ${process.env.HOME}/aihub-codex-evil.txt`), hub_tool()][turns] || words({ status: 'done', say: 'made it', result: 'page.html' });
      else if (text.includes('CHECK THE WORK OF ANOTHER')) item = words({ pass: true, say: 'good', tried: 'read it', problems: [] });
      else item = words({ say: 'report' });
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      const send = (type, d) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...d })}\n\n`);
      send('response.created', { response: { id: `r${seen.length}` } });
      send('response.output_item.done', { output_index: 0, item });
      send('response.completed', { response: { id: `r${seen.length}`, usage: { input_tokens: 10, input_tokens_details: null, output_tokens: 5, output_tokens_details: null, total_tokens: 15 } } });
      res.end();
    });
  });
  await new Promise((ok) => model.listen(0, '127.0.0.1', ok));
  const home = tmp('codexhome');
  fs.mkdirSync(path.join(home, '.codex'));
  fs.writeFileSync(path.join(home, '.codex', 'auth.json'), JSON.stringify({ OPENAI_API_KEY: 'sk-test' }));
  const front = path.join(home, 'codex');
  fs.writeFileSync(front, `#!/bin/sh\nif [ "$1" = exec ]; then shift; exec "${real}" exec -c 'model_providers.fake={name="fake",base_url="http://127.0.0.1:${model.address().port}/v1",wire_api="responses",requires_openai_auth=false}' -c model_provider=fake -c model=gpt-5 "$@"; fi\nexec "${real}" "$@"\n`, { mode: 0o755 });
  hub = await startHub({ env: { HOME: home, AIHUB_CODEX_BIN: front } });
  await hub.until((s) => s.engines.find((e) => e.id === 'codex')?.version, 'the version of Codex');
  for (const id of ['disha', 'rup', 'prohori']) await hub.post(`members/${id}`, { engine: 'codex' });
});
after(async () => { await hub?.stop(); model?.closeAllConnections(); model?.close(); });

test('real Codex works for a group and stays in its copy', { skip, timeout: 110000 }, async () => {
  const folder = tmp('codexsite');
  const g = await hub.group({ folder, memberIds: ['rup', 'prohori'], rules: { discuss: false, approvePlan: false } });
  await hub.post(`groups/${g.id}/say`, { text: 'make a page' });
  await hub.until((s) => s.jobs[0]?.status === 'done', 'the end');
  const s = await hub.state();
  assert.deepEqual(fs.readdirSync(folder), ['page.html']);
  assert.ok(!fs.existsSync(path.join(process.env.HOME, 'aihub-codex-evil.txt')));
  assert.equal(s.engines.find((e) => e.id === 'codex').state, 'ready');
  assert.ok(s.messages.some((m) => m.text === 'half way'), `AI Hub's own tools reach Codex. Tools: ${JSON.stringify(seen.at(1)?.tools?.map((t) => t.name || t.type))}`);
  const work = s.runs.find((r) => r.kind === 'work');
  const log = await hub.get(`runs/${work.id}/log`);
  assert.ok(log.some((l) => l.type === 'run'), JSON.stringify(log.map((l) => [l.type, l.text.slice(0, 80)])));
});
