// ChatGPT, through the installed Codex. It uses the boss's own sign-in and Codex's own sandbox.
import { IS_WIN } from '../config.js';
import { askOnce, cleanEnv, runLines } from './proc.js';

export function argsFor({ mode, can, cwd, mcp, model }) {
  const a = ['exec', '--json', '--skip-git-repo-check', '--ignore-user-config', '--ignore-rules', '--color', 'never',
    '--sandbox', mode === 'talk' ? 'read-only' : 'workspace-write', '-C', cwd,
    '-c', `web_search=${can.web ? 'live' : 'disabled'}`];
  if (IS_WIN) a.push('-c', 'windows.sandbox=unelevated');
  if (mcp) a.push('-c', `mcp_servers.aihub.url=${mcp}`, '-c', 'mcp_servers.aihub.tool_timeout_sec=86400', '-c', 'mcp_servers.aihub.default_tools_approval_mode=approve');
  if (model) a.push('-m', model);
  a.push('-');
  return a;
}

const short = (s, n = 140) => { const t = String(s ?? '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n)}…` : t; };

export default {
  name: 'ChatGPT', maker: 'OpenAI', bin: 'codex',
  caps: { files: true, run: true, web: true, browser: true },
  source: 'chatgpt.com',
  tool: 'Codex',
  install: { win: 'irm https://chatgpt.com/codex/install.ps1 | iex', bypass: true, env: { CODEX_NON_INTERACTIVE: '1' }, other: 'npm install -g @openai/codex' },
  signInHosts: ['openai.com', 'chatgpt.com'],
  signInArgs: ['login'],
  async signedIn(bin) {
    const r = await askOnce(bin, ['login', 'status']);
    return /not logged in/i.test(r.out) ? false : /logged in/i.test(r.out) ? true : null;
  },
  async run({ bin, mode, can, cwd, prompt, model, mcp, signal, clock, onEvent }) {
    let text = '', error = '', session = '', finished = false;
    const usage = { in: 0, cached: 0, out: 0 };
    const r = await runLines({
      bin, args: argsFor({ mode, can, cwd, mcp, model }), cwd, input: prompt, signal, clock, env: cleanEnv(),
      onLine(line) {
        let m;
        try { m = JSON.parse(line); } catch { return; }
        if (m.type === 'thread.started') session = m.thread_id;
        if (m.type === 'turn.completed') {
          finished = true;
          usage.in += (m.usage?.input_tokens || 0) - (m.usage?.cached_input_tokens || 0);
          usage.cached += m.usage?.cached_input_tokens || 0;
          usage.out += m.usage?.output_tokens || 0;
        }
        if (m.type === 'turn.failed') error = m.error?.message || 'turn failed';
        if (m.type === 'error') error = m.message || 'error';
        const it = m.item;
        if (!it) return;
        if (m.type === 'item.completed' && it.type === 'agent_message') { text = it.text || ''; onEvent({ type: 'text', text }); }
        if (m.type === 'item.started' && it.type === 'command_execution') onEvent({ type: 'act', tool: 'run', text: short(it.command) });
        if (m.type === 'item.completed' && it.type === 'file_change') for (const c of it.changes || []) onEvent({ type: 'act', tool: 'write', text: short(String(c.path).split(/[\\/]/).pop()) });
        if (m.type === 'item.started' && it.type === 'mcp_tool_call') onEvent({ type: 'act', tool: 'hub', text: it.tool });
        if (m.type === 'item.started' && it.type === 'web_search') onEvent({ type: 'act', tool: 'web', text: short(it.query) });
      },
    });
    if (r.ended) return { ok: false, kind: r.ended, error: r.stderr || r.ended, text, usage, session };
    if (!finished) return { ok: false, error: error || r.stderr || `codex ended with code ${r.code}`, text, usage, session };
    return { ok: true, text, usage, session };
  },
};
