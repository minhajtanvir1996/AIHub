// Muse, through the installed Muse Code. Its output is checked with the real program and its built-in echo, not yet with a signed-in account.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { askOnce, cleanEnv, runLines } from './proc.js';

export function argsFor({ promptFile, model, extra = [] }) {
  const a = ['exec', '--json', '--approval-mode', 'never', '--trust-workspace', '--contributor-mode', 'off', '--prompt-file', promptFile];
  if (model) a.push('--model', model);
  return a.concat(extra);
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
  // Without its sign-in file nobody is signed in. With it, the tool itself is asked. What is in the file is never read.
  async signedIn(bin) {
    const file = process.env.MUSE_AUTH_PATH || path.join(os.homedir(), '.config', 'muse', 'auth.json');
    if (!fs.existsSync(file)) return false;
    return !/not logged in/i.test((await askOnce(bin, ['usage'])).out);
  },
  async run({ bin, cwd, prompt, model, extra, runDir, signal, clock, onEvent }) {
    const promptFile = path.join(runDir, 'prompt.txt');
    fs.writeFileSync(promptFile, prompt, { mode: 0o600 });
    let text = '', error = '', ok = false;
    const usage = { in: 0, cached: 0, out: 0 };
    const r = await runLines({
      bin, args: argsFor({ promptFile, model, extra }), cwd, signal, clock, env: cleanEnv(),
      onLine(line) {
        let m;
        try { m = JSON.parse(line); } catch { return; }
        const type = m.payload_type || '', p = m.payload || {};
        if (type === 'run.output.delta') text += p.text || p.delta || '';
        else if (type === 'run.terminal.completed') { ok = true; if (p.text) text = p.text; }
        else if (type.startsWith('run.terminal.')) error = String(p.reason || p.message || type);
        else if (type === 'task.lifecycle.proposed' && /^tool\./.test(p.event?.task_kind || '')) onEvent({ type: 'act', tool: 'other', text: p.event.task_kind.slice(5, 80) });
        else if (type === 'run.usage') for (const u of p.models || []) { usage.in += (u.input_tokens || 0) - (u.cached_tokens || 0); usage.cached += u.cached_tokens || 0; usage.out += (u.output_tokens || 0) + (u.reasoning_tokens || 0); }
      },
    });
    if (text) onEvent({ type: 'text', text });
    if (r.ended) return { ok: false, kind: r.ended, error: r.stderr || r.ended, text, usage };
    if (!ok) return { ok: false, error: error || r.stderr || `muse ended with code ${r.code}`, text, usage };
    return { ok: true, text, usage };
  },
};
