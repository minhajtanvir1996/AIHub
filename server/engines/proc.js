// Starting and really stopping the AI tools, on Windows and elsewhere.
import fs from 'node:fs';
import path from 'node:path';
import { spawn, execFile } from 'node:child_process';
import { IS_WIN } from '../config.js';
import { settings } from '../store.js';

// A tool that was installed while AI Hub runs is on the PATH of new windows, not on ours. Ask Windows again.
let newDirs = [], asked = 0;
export async function freshPath() {
  if (!IS_WIN || Date.now() - asked < 3000) return;
  asked = Date.now();
  const read = (key) => new Promise((ok) => execFile('reg.exe', ['query', key, '/v', 'Path'], { windowsHide: true }, (_, out) => ok((String(out || '').match(/REG_(?:EXPAND_)?SZ\s+(.*)/) || ['', ''])[1].trim())));
  const all = (await Promise.all([read('HKCU\\Environment'), read('HKLM\\SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Environment')])).join(';');
  const names = Object.fromEntries(Object.entries(process.env).map(([k, v]) => [k.toUpperCase(), v]));
  newDirs = all.replace(/%([^%;]+)%/g, (m, n) => names[n.toUpperCase()] ?? m).split(';').map((d) => d.trim()).filter(Boolean);
}

/** Find a program the way a terminal would. */
export function findProgram(name, extraDirs = []) {
  const override = process.env[`AIHUB_${name.toUpperCase()}_BIN`];
  if (override) return fs.existsSync(override) ? override : null;
  const key = Object.keys(process.env).find((k) => k.toUpperCase() === 'PATH') || 'PATH';
  const dirs = [...extraDirs, ...(process.env[key] || '').split(path.delimiter), ...newDirs].filter(Boolean);
  const names = IS_WIN ? [`${name}.exe`, `${name}.cmd`, `${name}.bat`] : [name];
  for (const d of dirs) for (const n of names) {
    const full = path.join(d.replace(/^"|"$/g, ''), n);
    try { if (fs.statSync(full).isFile()) return full; } catch { /* next */ }
  }
  return null;
}

/** .cmd files need cmd.exe. Every argument is checked first, so nothing in it can be read as a command. */
export function commandFor(bin, args) {
  if (!IS_WIN || !/\.(cmd|bat)$/i.test(bin)) return { file: bin, args, opts: {} };
  for (const a of args) if (/["%!^&|<>\r\n]/.test(a)) throw new Error(`Unsafe argument for cmd.exe: ${a}`);
  const q = (a) => (/^[\w./:=\\-]+$/.test(a) ? a : `"${a}"`);
  return {
    file: process.env.ComSpec || 'cmd.exe',
    args: ['/d', '/s', '/c', `"${[`"${bin}"`, ...args.map(q)].join(' ')}"`],
    opts: { windowsVerbatimArguments: true },
  };
}

// What an AI tool sees of this computer's environment.
export function cleanEnv(extra = {}) {
  const env = { ...process.env };
  for (const k of Object.keys(env)) {
    if (/^AIHUB_/.test(k) || /^CLAUDECODE$|^CLAUDE_CODE_/.test(k) || /^(NODE_OPTIONS|npm_)/i.test(k)) delete env[k];
    if (!settings().useApiKeys && /^(ANTHROPIC_|OPENAI_|CODEX_API_KEY|GEMINI_API_KEY|GOOGLE_API_KEY)/.test(k)) delete env[k];
  }
  // npm's own front files need node, also where only a newly changed PATH knows it
  const p = Object.keys(env).find((k) => k.toUpperCase() === 'PATH') || 'PATH', have = new Set((env[p] || '').toLowerCase().split(path.delimiter));
  env[p] = [env[p], ...newDirs.filter((d) => !have.has(d.toLowerCase()))].filter(Boolean).join(path.delimiter);
  return { ...env, ...extra };
}

const live = new Set();

/** Ends the program and everything it started. */
export function killTree(child) {
  if (!child || child.exitCode !== null || !child.pid) return;
  if (IS_WIN) {
    execFile('taskkill', ['/pid', String(child.pid), '/T', '/F'], () => {});
  } else {
    const send = (sig) => { try { process.kill(-child.pid, sig); } catch { /* already gone */ } };
    send('SIGTERM');
    setTimeout(() => send('SIGKILL'), 3000).unref();
  }
}

export function killAll() {
  for (const c of live) killTree(c);
}

export function start(bin, args, { cwd, env, shell } = {}) {
  const c = shell ? { file: bin, args: [], opts: { shell: true } } : commandFor(bin, args);
  const child = spawn(c.file, c.args, { cwd, env: env || cleanEnv(), windowsHide: true, detached: !IS_WIN, stdio: ['pipe', 'pipe', 'pipe'], ...c.opts });
  live.add(child);
  child.on('close', () => live.delete(child));
  child.on('error', () => live.delete(child));
  return child;
}

/**
 * Runs a tool that prints one JSON record per line.
 * Ends it when the boss stops it, when it shows nothing new for too long, or at the hard limit.
 * `clock.paused` is true while it waits for the boss, so waiting never counts as being stuck.
 */
export function runLines({ bin, args, cwd, env, input, signal, onLine, onErr, clock }) {
  return new Promise((resolve) => {
    let child;
    try { child = start(bin, args, { cwd, env }); } catch (e) { return resolve({ code: -1, ended: 'crash', stderr: e.message }); }
    let ended = null, buf = '', stderr = '', last = Date.now(), worked = 0, done = false;
    const end = (why) => { if (!ended) { ended = why; killTree(child); } };
    const s = settings();
    const timer = setInterval(() => {
      if (clock.paused) { last = Date.now(); return; }
      worked += 1000;
      if (Date.now() - last > s.idleMinutes * 60000) end('silent');
      else if (worked > s.runMinutes * 60000) end('too_long');
    }, 1000);
    const onAbort = () => end('stopped');
    if (signal.aborted) onAbort(); else signal.addEventListener('abort', onAbort, { once: true });
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (d) => {
      last = Date.now();
      buf += d;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (l) onLine(l); }
    });
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (d) => { last = Date.now(); stderr = (stderr + d).slice(-8000); onErr?.(d); });
    child.stdin.on('error', () => {});
    child.stdin.end(input || '');
    const finish = (code, err) => {
      if (done) return;
      done = true;
      clearInterval(timer);
      signal.removeEventListener('abort', onAbort);
      if (buf.trim()) onLine(buf.trim());
      resolve({ code, ended: ended || (err ? 'crash' : null), stderr: err ? err.message : stderr });
    };
    child.on('error', (e) => finish(-1, e));
    child.on('close', (code) => finish(code));
  });
}

/** One short question to a tool, such as its version. */
export function askOnce(bin, args, ms = 15000) {
  return new Promise((resolve) => {
    let out = '', child;
    try { child = start(bin, args); } catch (e) { return resolve({ code: -1, out: e.message }); }
    const t = setTimeout(() => killTree(child), ms);
    child.stdin.on('error', () => {});
    child.stdin.end();
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { out += d; });
    child.on('error', (e) => { clearTimeout(t); resolve({ code: -1, out: e.message }); });
    child.on('close', (code) => { clearTimeout(t); resolve({ code, out: out.slice(0, 20000) }); });
  });
}
