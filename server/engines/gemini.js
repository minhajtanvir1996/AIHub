// Gemini, through the installed Antigravity CLI (agy). It uses the boss's own sign-in.
// Run from another program it can't stop to ask, and it refuses shell commands by itself, so it gets files and words only.
import { IS_WIN } from '../config.js';
import { askOnce, cleanEnv, runLines } from './proc.js';

export function argsFor({ mode, model }) {
  const a = ['--input-format', 'stream-json', '--output-format', 'stream-json', '--disable-slash-commands', '--mode', mode === 'talk' ? 'plan' : 'accept-edits'];
  if (!IS_WIN) a.push('--sandbox');
  if (model) a.push('--model', model);
  return a;
}

export default {
  name: 'Gemini', maker: 'Google', bin: 'agy',
  caps: { files: true, run: false, web: true, browser: false },
  source: 'antigravity.google',
  tool: 'Antigravity CLI',
  install: { win: 'irm https://antigravity.google/cli/install.ps1 | iex', other: 'curl -fsSL https://antigravity.google/cli/install.sh | bash' },
  // its installer leaves a tool that is already there as it is, so an old one updates itself
  updateArgs: ['update'],
  signInHosts: ['google.com'],
  signInArgs: ['login'],
  // Questions by program came with 1.1.15 and "login" with 1.5.28. Older ones print nothing or only "flags provided but not defined".
  async tooOld(bin) {
    const { out } = await askOnce(bin, ['--help']);
    return /--input-format\b/.test(out) && /--output-format\b/.test(out) && /^\s*login\b/m.test(out) ? '' : 'needs_update';
  },
  async signedIn(bin) {
    const r = await askOnce(bin, ['login', '--status']);
    return r.code === 0 ? true : /not (signed|logged) in|sign in|no (saved|valid|active)/i.test(r.out) ? false : null;
  },
  async run({ bin, mode, cwd, prompt, model, signal, clock, onEvent }) {
    let result = null, text = '';
    const r = await runLines({
      bin, args: argsFor({ mode, model }), cwd, signal, clock, env: cleanEnv(),
      input: `${JSON.stringify({ event: 'user', message: { content: prompt } })}\n`,
      onLine(line) {
        let m;
        try { m = JSON.parse(line); } catch { return; }
        const p = m[m.event] || m; // {"event":"result","result":{...}}
        if (m.event === 'result') result = p;
        if (m.event === 'step_update' && p.step_type === 'tool' && p.state === 'ACTIVE') {
          const t = p.tool_info || {};
          onEvent({ type: 'act', tool: 'other', text: String(p.tool_name || t.name || 'tool').slice(0, 100) });
        }
      },
    });
    const u = result?.usage || {};
    const usage = { in: u.input_tokens || 0, cached: u.cache_read_tokens || 0, out: (u.output_tokens || 0) + (u.thinking_tokens || 0) };
    text = result?.response || '';
    if (text) onEvent({ type: 'text', text });
    if (r.ended) return { ok: false, kind: r.ended, error: r.stderr || r.ended, text, usage };
    if (!result || (result.status && result.status !== 'SUCCESS')) return { ok: false, error: String(result?.error?.message || result?.error || r.stderr || `agy ended with code ${r.code}`), text, usage };
    return { ok: true, text, usage, session: result.conversation_id };
  },
};
