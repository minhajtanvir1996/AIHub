// Muse, through the installed Muse Code. Whether a Muse subscription sign-in works this way is not confirmed yet.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { cleanEnv, runLines } from './proc.js';

export function argsFor({ promptFile, model }) {
  const a = ['exec', '--json', '--approval-mode', 'never', '--trust-workspace', '--contributor-mode', 'off', '--prompt-file', promptFile];
  if (model) a.push('--model', model);
  return a;
}

export default {
  name: 'Muse', maker: 'Meta', bin: 'muse',
  caps: { files: true, run: true, web: false, browser: false },
  // it has no look-only mode that we know of, so talk runs start in an empty folder
  talkInEmptyFolder: true,
  source: 'dev.meta.ai',
  tool: 'Muse Code',
  install: { win: 'irm https://dev.meta.ai/install.ps1 | iex', other: 'curl -fsSL https://dev.meta.ai/install.sh | sh' },
  signInHosts: ['meta.com', 'meta.ai', 'facebook.com'],
  signInArgs: ['login'],
  // it prints a page and a code and opens nothing itself
  signInByCode: /code matches:\s+([A-Z0-9]{3,8}-[A-Z0-9]{3,8})/,
  // It has no command that tells, so look whether its sign-in file is there. What is in the file is never read.
  async signedIn() {
    const file = process.env.MUSE_AUTH_PATH || path.join(os.homedir(), '.config', 'muse', 'auth.json');
    try { return fs.statSync(file).size > 2; } catch { return false; }
  },
  async run({ bin, cwd, prompt, model, runDir, signal, clock, onEvent }) {
    const promptFile = path.join(runDir, 'prompt.txt');
    fs.writeFileSync(promptFile, prompt, { mode: 0o600 });
    let text = '', error = '', ok = false;
    const usage = { in: 0, cached: 0, out: 0 };
    const r = await runLines({
      bin, args: argsFor({ promptFile, model }), cwd, signal, clock, env: cleanEnv(),
      onLine(line) {
        let m;
        try { m = JSON.parse(line); } catch { return; }
        const type = m.payload_type || '', p = m.payload || {};
        if (type === 'run.output.delta') text += p.text || p.delta || '';
        else if (type === 'run.terminal.completed') { ok = true; if (p.text) text = p.text; }
        else if (type.startsWith('run.terminal.')) error = String(p.reason || p.message || type);
        else if (type === 'task.lifecycle.proposed' && String(p.kind || '').startsWith('tool.')) onEvent({ type: 'act', tool: 'other', text: String(p.kind).slice(5, 80) });
        else if (type === 'run.usage') { usage.in = p.input_tokens || usage.in; usage.out = p.output_tokens || usage.out; }
      },
    });
    if (text) onEvent({ type: 'text', text });
    if (r.ended) return { ok: false, kind: r.ended, error: r.stderr || r.ended, text, usage };
    if (!ok) return { ok: false, error: error || r.stderr || `muse ended with code ${r.code}`, text, usage };
    return { ok: true, text, usage };
  },
};
