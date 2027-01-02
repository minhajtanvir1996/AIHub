// Claude, through the installed Claude Code. It uses the boss's own sign-in.
import fs from 'node:fs';
import path from 'node:path';
import { askOnce, cleanEnv, runLines } from './proc.js';

const LOOK = ['Read', 'Glob', 'Grep'];

export function argsFor({ mode, can, mcpFile, model }) {
  const tools = [...LOOK];
  if (mode !== 'talk') {
    tools.push('Edit', 'Write', 'TodoWrite');
    if (can.run) tools.push('Bash', ...(process.platform === 'win32' ? ['PowerShell'] : []));
  }
  if (can.web) tools.push('WebSearch', 'WebFetch');
  // --restricted: no user or project settings, hooks or extra folders; every step that is not plain looking
  // goes to the permission tool, which is AI Hub's own lock (policy.js).
  const a = ['-p', '--output-format', 'stream-json', '--verbose', '--restricted', '--strict-mcp-config', '--tools', tools.join(',')];
  if (mcpFile) a.push('--mcp-config', mcpFile, '--permission-prompt-tool', 'mcp__aihub__permission', '--allowedTools', allowedMcp(can).join(','));
  else a.push('--permission-prompts', 'none');
  if (model) a.push('--model', model);
  return a;
}
const allowedMcp = (can) => (can.hubTools || []).filter((t) => t !== 'permission').map((t) => `mcp__aihub__${t}`).concat('TodoWrite');

const short = (s, n = 140) => { const t = String(s ?? '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n)}…` : t; };

export function describeTool(name, input = {}) {
  const file = input.file_path || input.path || input.notebook_path;
  if (name === 'Read') return { tool: 'read', text: short(path.basename(file || '')) };
  if (['Write', 'Edit', 'MultiEdit', 'NotebookEdit'].includes(name)) return { tool: 'write', text: short(path.basename(file || '')) };
  if (name === 'Bash' || name === 'PowerShell') return { tool: 'run', text: short(input.command) };
  if (name === 'Glob' || name === 'Grep') return { tool: 'search', text: short(input.pattern) };
  if (name === 'WebSearch') return { tool: 'web', text: short(input.query) };
  if (name === 'WebFetch') return { tool: 'web', text: short(input.url) };
  if (name.startsWith('mcp__aihub__')) return { tool: 'hub', text: name.slice(12) };
  return { tool: 'other', text: name };
}

export default {
  name: 'Claude', maker: 'Anthropic', bin: 'claude',
  caps: { files: true, run: true, web: true, browser: true },
  source: 'claude.ai',
  tool: 'Claude Code',
  install: { win: 'irm https://claude.ai/install.ps1 | iex', other: 'curl -fsSL https://claude.ai/install.sh | bash' },
  signInHosts: ['claude.ai', 'claude.com', 'anthropic.com'],
  signInArgs: ['auth', 'login'],
  async tooOld(bin) {
    const h = await askOnce(bin, ['--help']);
    return h.out.includes('--restricted') && h.out.includes('--permission-prompts') ? '' : 'needs_update';
  },
  async signedIn(bin) {
    const r = await askOnce(bin, ['auth', 'status']);
    try { return !!JSON.parse(r.out).loggedIn; } catch { return r.code === 0 ? true : /not logged in/i.test(r.out) ? false : null; }
  },
  async run({ bin, mode, can, cwd, prompt, model, mcp, runDir, signal, clock, onEvent }) {
    let mcpFile = null;
    if (mcp) {
      mcpFile = path.join(runDir, 'mcp.json');
      fs.writeFileSync(mcpFile, JSON.stringify({ mcpServers: { aihub: { type: 'http', url: mcp } } }), { mode: 0o600 });
    }
    let result = null, lastText = '', session = '';
    const r = await runLines({
      bin, args: argsFor({ mode, can, mcpFile, model }), cwd, input: prompt, signal, clock,
      env: cleanEnv({ MCP_TOOL_TIMEOUT: '86400000', MCP_TIMEOUT: '30000', DISABLE_AUTOUPDATER: '1', CLAUDE_CODE_DISABLE_BACKGROUND_TASKS: '1' }),
      onLine(line) {
        let m;
        try { m = JSON.parse(line); } catch { return; }
        if (m.session_id) session = m.session_id;
        if (m.type === 'assistant') {
          for (const b of m.message?.content || []) {
            if (b.type === 'text' && b.text.trim()) { lastText = b.text; onEvent({ type: 'text', text: b.text }); }
            if (b.type === 'tool_use') onEvent({ type: 'act', ...describeTool(b.name, b.input) });
          }
        } else if (m.type === 'result') result = m;
      },
    });
    const usage = { in: (result?.usage?.input_tokens || 0) + (result?.usage?.cache_creation_input_tokens || 0), cached: result?.usage?.cache_read_input_tokens || 0, out: result?.usage?.output_tokens || 0 };
    if (r.ended) return { ok: false, kind: r.ended, error: r.stderr || r.ended, text: lastText, usage, session };
    if (!result || result.is_error) return { ok: false, error: result?.result || (result?.errors || []).join(' ') || r.stderr || `claude ended with code ${r.code}`, text: lastText, usage, session };
    return { ok: true, text: result.result || lastText, usage, session };
  },
};
