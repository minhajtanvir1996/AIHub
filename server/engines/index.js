// The list of AI tools, and one way to use them all.
import os from 'node:os';
import path from 'node:path';
import { IS_WIN } from '../config.js';
import { store } from '../store.js';
import { openWindow } from '../desk.js';
import { askOnce, findProgram, freshPath } from './proc.js';
import claude from './claude.js';
import codex from './codex.js';
import gemini from './gemini.js';
import muse from './muse.js';
import demo from './demo.js';

export const ENGINES = { claude, codex, gemini, muse, demo };

const extraDirs = () => (IS_WIN
  ? [path.join(os.homedir(), '.local', 'bin'), path.join(process.env.APPDATA || '', 'npm'), path.join(process.env.LOCALAPPDATA || '', 'agy', 'bin'), path.join(process.env.LOCALAPPDATA || '', 'muse', 'bin')]
  : [path.join(os.homedir(), '.local', 'bin')]);

export const binOf = (engine) => (ENGINES[engine].bin ? findProgram(ENGINES[engine].bin, extraDirs()) : 'built-in');

/** What we really know about one tool: is it there, which version, is it signed in. */
export async function inspect(id) {
  await freshPath();
  const e = ENGINES[id];
  const old = store.get('engine', id) || { id };
  const rec = { ...old, id, name: e.name, maker: e.maker, caps: e.caps, checkedAt: Date.now() };
  if (id === 'demo') return store.put('engine', { ...rec, state: 'ready', version: '' });
  const bin = binOf(id);
  if (!bin) return store.put('engine', { ...rec, state: 'missing', version: '', signedIn: null, problem: '' });
  const v = await askOnce(bin, ['--version']);
  rec.version = (v.out.match(/\d+\.\d+(\.\d+)?[\w.-]*/) || [''])[0];
  rec.problem = e.tooOld ? await e.tooOld(bin) : '';
  rec.signedIn = e.signedIn ? await e.signedIn(bin) : (old.signedIn ?? null);
  rec.state = rec.problem ? 'old' : rec.signedIn === false ? 'signed_out' : rec.signedIn ? 'ready' : 'unknown';
  return store.put('engine', rec);
}

export const inspectAll = () => Promise.all(Object.keys(ENGINES).map(inspect));

/** Can this tool take work right now? */
export function usable(id) {
  const r = store.get('engine', id);
  return !!r && ['ready', 'unknown'].includes(r.state) && !(r.limitUntil > Date.now());
}

/**
 * Words that tools print when a plan's limit is used up, or when nobody is signed in.
 * Only read from a failed run's own error, never from what an AI wrote in its answer.
 */
export function errorKind(text) {
  if (/usage limit|rate.?limit|limit reached|hit your .*limit|quota|too many requests|\b429\b|resource.?exhausted|out of credits|insufficient.*(credit|balance)/i.test(text)) return 'limit';
  if (/not logged in|log ?in\b|sign ?in\b|unauthori[sz]ed|authentication|\b401\b|invalid api key|expired.*(token|session)|oauth/i.test(text)) return 'auth';
  return 'crash';
}

/** When a message names the time a limit ends, use it. Otherwise look again in an hour. */
export function limitEnd(text, now = Date.now()) {
  const unix = text.match(/\|(\d{10})\b/) || text.match(/resets?_at"?\s*[:=]\s*(\d{10})\b/);
  if (unix) return Number(unix[1]) * 1000;
  const mins = text.match(/(?:in|after)\s+(?:(\d+)\s*(?:hours?|h)\b)?\s*(?:(\d+)\s*(?:minutes?|mins?|m)\b)?/i);
  if (mins && (mins[1] || mins[2])) return now + (Number(mins[1] || 0) * 60 + Number(mins[2] || 0)) * 60000;
  return now + 3600000;
}

export async function runEngine(id, job) {
  const e = ENGINES[id];
  const bin = binOf(id);
  if (!bin) return { ok: false, kind: 'missing', error: `${e.name} is not installed`, text: '' };
  const res = await e.run({ ...job, bin });
  if (!res.ok && !res.kind) res.kind = errorKind(res.error || '');
  const rec = store.get('engine', id) || { id, name: e.name, maker: e.maker, caps: e.caps, state: 'unknown' };
  if (res.ok) Object.assign(rec, { signedIn: true, state: 'ready', limitUntil: null, problem: '', lastOk: Date.now() });
  else if (res.kind === 'limit') Object.assign(rec, { limitUntil: limitEnd(res.error || ''), limitText: (res.error || '').slice(0, 300) });
  else if (res.kind === 'auth') Object.assign(rec, { signedIn: false, state: 'signed_out' });
  store.put('engine', rec);
  return res;
}

// After an install or a sign-in the boss should not have to press anything: look again until it shows.
const watching = new Map();
function watch(id, done) {
  clearInterval(watching.get(id));
  const end = Date.now() + 15 * 60000;
  let busy = false;
  const t = setInterval(async () => {
    if (busy) return;
    busy = true;
    try { const r = await inspect(id); if (done(r) || Date.now() > end) clearInterval(t); } catch { /* next time */ } finally { busy = false; }
  }, 6000);
  t.unref();
  watching.set(id, t);
}

/** Runs the maker's own installer, from the maker's own address, in a window the boss can read. */
export function openInstall(id) {
  const line = ENGINES[id]?.install?.win;
  if (!line || !IS_WIN || /"/.test(line)) return false;
  const end = "; Write-Host ''; Write-Host 'Go back to AI Hub. The tick there comes by itself when this worked.'";
  openWindow(`powershell.exe -NoLogo -NoExit ${ENGINES[id].install.bypass ? '-ExecutionPolicy Bypass ' : ''}-Command "${line}${end}"`);
  watch(id, (r) => r.state !== 'missing');
  return true;
}

/** Opens the maker's own sign-in in its own window. AI Hub never sees it. */
export function openSignIn(id) {
  const e = ENGINES[id];
  const bin = binOf(id);
  if (!bin || !e.signInArgs || !IS_WIN) return false;
  openWindow(`cmd.exe /d /k ""${bin}" ${e.signInArgs.join(' ')}"`);
  watch(id, (r) => r.signedIn === true);
  return true;
}
