// The list of AI tools, and one way to use them all.
import os from 'node:os';
import path from 'node:path';
import { IS_WIN } from '../config.js';
import { store } from '../store.js';
import { askOnce, findProgram, freshPath } from './proc.js';
import claude from './claude.js';
import codex from './codex.js';
import gemini from './gemini.js';
import muse from './muse.js';
import demo from './demo.js';

export const ENGINES = { claude, codex, gemini, muse, demo };

const extraDirs = () => (IS_WIN
  ? [path.join(os.homedir(), '.local', 'bin'), ...[['agy', 'bin'], ['Programs', 'OpenAI', 'Codex', 'bin'], ['Programs', 'muse']].map((d) => path.join(process.env.LOCALAPPDATA || '', ...d)), path.join(process.env.APPDATA || '', 'npm')]
  : [path.join(os.homedir(), '.local', 'bin')]);

export const binOf = (engine) => (ENGINES[engine].bin ? findProgram(ENGINES[engine].bin, extraDirs()) : 'built-in');

/** What we really know about one tool: is it there, which version, is it signed in. */
export async function inspect(id) {
  await freshPath();
  const e = ENGINES[id];
  const found = async () => {
    if (id === 'demo') return { state: 'ready', version: '' };
    const bin = binOf(id);
    if (!bin) return { state: 'missing', version: '', signedIn: null, problem: '' };
    const version = ((await askOnce(bin, ['--version'])).out.match(/\d+\.\d+(\.\d+)?[\w.-]*/) || [''])[0];
    const problem = e.tooOld ? await e.tooOld(bin) : '';
    let signedIn = problem ? null : e.signedIn ? await e.signedIn(bin) : null;
    // the tool still has a sign-in, but its maker no longer takes it
    if (signedIn && store.get('engine', id)?.badSignIn) signedIn = false;
    return { version, problem, signedIn, state: problem ? 'old' : signedIn === false ? 'signed_out' : signedIn ? 'ready' : 'unknown' };
  };
  const now = await found();
  // read only now: a run or a setup may have written to it while the tool was asked
  const old = store.get('engine', id) || {};
  // an old failure says nothing about a tool that has changed since
  const changed = old.version !== now.version || old.state !== now.state;
  return store.put('engine', { ...old, ...(changed && old.tried === 'failed' && { tried: '', tryError: '' }), ...now, id, name: e.name, maker: e.maker, caps: e.caps, checkedAt: Date.now() });
}

export const inspectAll = () => Promise.all(Object.keys(ENGINES).map(inspect));

/** Nothing known stands in its way. An AI whose sign-in can't be seen counts as working until it fails. */
export const works = (id) => { const r = store.get('engine', id); return ['ready', 'unknown'].includes(r?.state) && r.tried !== 'failed'; };
/** Signed in, and its last try did not fail. */
export const isReady = (id) => { const r = store.get('engine', id); return r?.state === 'ready' && r.tried !== 'failed'; };
const REAL = Object.keys(ENGINES).filter((id) => id !== 'demo');
/** The AI that somebody new starts on: one that is ready on this computer, else one that is installed. */
export const firstChoice = () => REAL.find(isReady) || REAL.find((id) => !['missing', undefined].includes(store.get('engine', id)?.state)) || 'claude';

/** Can this tool take work right now? */
export function usable(id) {
  const r = store.get('engine', id);
  return !!r && ['ready', 'unknown'].includes(r.state) && !(r.limitUntil > Date.now());
}

/**
 * Words that tools print when a plan's limit is used up, when nobody is signed in, or when they are too old for us.
 * Only read from a failed run's own error, never from what an AI wrote in its answer.
 */
export function errorKind(text) {
  if (/flags? provided but not defined|unknown (option|flag|command|argument)|unrecognized (option|argument|subcommand)|unexpected argument/i.test(text)) return 'old';
  if (/usage limit|rate.?limit|limit reached|hit your .*limit|quota|too many requests|\b429\b|resource.?exhausted|out of credits|insufficient.*(credit|balance)/i.test(text)) return 'limit';
  if (/ENOTFOUND|ECONNREFUSED|ECONNRESET|ETIMEDOUT|EAI_AGAIN|getaddrinfo|no such host|network (error|is unreachable)|could not be resolved|unable to connect|connection (error|refused|reset|timed out)|dial tcp/i.test(text)) return 'network';
  if (/not logged in|log ?in\b|sign ?in\b|missing \w* ?credentials|unauthori[sz]ed|authentication|\b401\b|invalid api key|expired.*(token|session)|oauth/i.test(text)) return 'auth';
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
  if (res.ok && !String(res.text || '').trim()) Object.assign(res, { ok: false, kind: 'crash', error: 'It ended without an answer.' });
  if (!res.ok && !res.kind) res.kind = errorKind(res.error || '');
  const rec = store.get('engine', id) || { id, name: e.name, maker: e.maker, caps: e.caps, state: 'unknown' };
  if (res.ok) Object.assign(rec, { signedIn: true, state: 'ready', limitUntil: null, problem: '', lastOk: Date.now(), tried: 'ok', tryError: '', badSignIn: false });
  else if (res.kind === 'limit') Object.assign(rec, { limitUntil: limitEnd(res.error || ''), limitText: (res.error || '').slice(0, 300) });
  else if (res.kind === 'auth') Object.assign(rec, { signedIn: false, state: 'signed_out', badSignIn: true });
  else if (res.kind === 'old') Object.assign(rec, { state: 'old', problem: 'needs_update' });
  store.put('engine', rec);
  return res;
}
