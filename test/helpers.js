// Starts a real AI Hub with its own empty data folder and talks to it the way the dashboard does.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
export const tmp = (name) => fs.mkdtempSync(path.join(os.tmpdir(), `aihub-${name}-`));
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let port = 20000 + (process.pid * 37) % 30000;

/** A browser for the tests: AIHUB_CHROME, or Chrome or Edge on this computer. */
export function hasBrowser() {
  if (process.env.AIHUB_CHROME) return fs.existsSync(process.env.AIHUB_CHROME);
  const places = process.platform === 'win32'
    ? [process.env['ProgramFiles(x86)'], process.env.ProgramFiles].flatMap((p) => [`${p}\\Google\\Chrome\\Application\\chrome.exe`, `${p}\\Microsoft\\Edge\\Application\\msedge.exe`])
    : ['/opt/google/chrome/chrome', '/opt/microsoft/msedge/msedge', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'];
  return places.some((p) => fs.existsSync(p));
}

export async function startHub({ data = tmp('data'), office = tmp('office'), env = {} } = {}) {
  const p = ++port;
  const clean = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(ANTHROPIC_|CLAUDE|OPENAI_|CODEX)/.test(k)));
  const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', path.join(ROOT, 'server', 'index.js')], { env: { ...clean, AIHUB_DATA: data, AIHUB_OFFICE: office, AIHUB_PORT: String(p), AIHUB_DEMO_FAST: '1', AIHUB_HEADLESS: '1', ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  child.stdout.on('data', (d) => { out += d; });
  child.stderr.on('data', (d) => { out += d; if (process.env.SHOW) process.stderr.write(d); });
  for (let i = 0; i < 200 && !/key=(\S+)/.test(out); i++) await sleep(50);
  const key = out.match(/key=(\S+)/)?.[1];
  if (!key) throw new Error(`AI Hub did not start:\n${out}`);
  const base = `http://127.0.0.1:${p}`;
  const r = await fetch(`${base}/?key=${key}`, { redirect: 'manual' });
  const cookie = r.headers.get('set-cookie').split(';')[0];
  const call = async (method, url, body) => {
    const res = await fetch(`${base}/api/${url}`, { method, headers: { cookie, origin: base, 'content-type': 'application/json' }, body: method === 'GET' ? undefined : JSON.stringify(body || {}) });
    return { status: res.status, data: await res.json() };
  };
  const hub = {
    base, port: p, cookie, key, data, office, out: () => out,
    get: async (u) => (await call('GET', u)).data,
    post: (u, b) => call('POST', u, b),
    state: async () => (await call('GET', 'state')).data,
    async until(test, what = 'the expected state', ms = 60000) {
      const end = Date.now() + ms;
      let s;
      while (Date.now() < end) { s = await hub.state(); const v = test(s); if (v) return v; await sleep(80); }
      throw new Error(`Waited too long for ${what}.\njobs: ${JSON.stringify(s.jobs.map((j) => [j.status, j.why]))}\ntasks: ${JSON.stringify(s.tasks.map((t) => [t.key, t.status, t.why]))}\nchat:\n${s.messages.map((m) => `${m.from}: ${m.text}`).join('\n')}\n${out}`);
    },
    async group(fields) { const r2 = await call('POST', 'groups', { name: 'Team', purpose: 'test', managerId: 'disha', memberIds: ['tuli', 'rup', 'prohori', 'nirikh'], ...fields }); if (r2.status !== 200) throw new Error(JSON.stringify(r2.data)); return r2.data; },
    /** Who it is, by the ready member they started from. */
    role: (s, id) => s.members.find((m) => m.id === id)?.from || id,
    stop: () => new Promise((ok) => { child.on('close', ok); child.kill('SIGTERM'); }),
  };
  return hub;
}
