// One press takes an AI from nothing to ready: the maker's own tool is fetched with the maker's own installer,
// the maker's own sign-in opens in the boss's browser, and one tiny question shows that it works.
// AI Hub never sees a password or a token. What it knows is whether the tool says "signed in".
import fs from 'node:fs';
import path from 'node:path';
import { DIRS, IS_WIN } from '../config.js';
import { store } from '../store.js';
import { openInBrowser, openWindow, runOutside } from '../desk.js';
import { ENGINES, binOf, errorKind, inspect, runEngine } from './index.js';
import { cleanEnv, killTree, start } from './proc.js';

const going = new Map(); // id -> AbortController
export const isGoing = (id) => going.has(id);
export const stopConnect = (id) => { const c = going.get(id); c?.abort(); return !!c; };

/** setup: { step: 'get' | 'sign' | 'test' | 'failed', ... } while the boss waits for it, and null when there is nothing to say. */
const show = (id, setup) => store.patch('engine', id, { setup: setup && { at: Date.now(), ...setup } });
/** After a restart nothing of an old setup runs any more. */
export const forgetSetups = () => { for (const e of store.list('engine', (x) => x.setup)) show(e.id, null); };

class Stop extends Error { constructor(where, kind, raw = '') { super(kind); Object.assign(this, { where, kind, raw }); } }
const rest = (ms, signal) => new Promise((ok) => { const t = setTimeout(ok, ms); signal.addEventListener('abort', () => { clearTimeout(t); ok(); }, { once: true }); });
const tidy = (s) => s.replace(/\x1b\[[\d;?]*[A-Za-z]|\x1b\][^\x07]*\x07/g, '').trim().slice(-1500);

/** Runs a fixed program to its end without a window. Its browser or helper may live on, so only its own end counts. */
function quiet(bin, args, env, signal, ms) {
  return new Promise((resolve) => {
    let out = '', child, done = false;
    const end = (code, why) => { if (done) return; done = true; clearTimeout(t); signal.removeEventListener('abort', stop); child?.stdout?.destroy(); child?.stderr?.destroy(); resolve({ code, why, out: tidy(out) }); };
    const stop = () => { killTree(child); end(-1, 'stopped'); };
    const t = setTimeout(() => { killTree(child); end(-1, 'too_long'); }, ms);
    try { child = start(bin, args, { env: cleanEnv(env) }); } catch (e) { out = e.message; return end(-1); }
    signal.addEventListener('abort', stop, { once: true });
    child.stdin.on('error', () => {});
    child.stdin.end();
    for (const s of [child.stdout, child.stderr]) { s.setEncoding('utf8'); s.on('data', (d) => { out = (out + d).slice(-20000); }); }
    child.on('error', (e) => { out += e.message; end(-1); });
    child.on('exit', (code) => setTimeout(() => end(code), 300));
    return undefined;
  });
}

/** The line that the maker's own page tells people to type. It can be replaced only for AI Hub's own tests. */
export const installLine = (id) => process.env[`AIHUB_TEST_INSTALL_${id.toUpperCase()}`] || ENGINES[id].install?.[IS_WIN ? 'win' : 'other'];

function install(id, signal) {
  const e = ENGINES[id], line = installLine(id);
  return IS_WIN
    ? quiet('powershell.exe', ['-NoLogo', '-NoProfile', '-NonInteractive', ...(e.install.bypass ? ['-ExecutionPolicy', 'Bypass'] : []), '-Command', line], e.install.env, signal, 20 * 60000)
    : quiet('/bin/sh', ['-c', line], e.install.env, signal, 20 * 60000);
}

async function fetchTool(id, signal) {
  const e = ENGINES[id];
  show(id, { step: 'get' });
  let r = await inspect(id), last = { code: 0, out: '' };
  if (r.state === 'old' && e.updateArgs) {
    last = await quiet(binOf(id), e.updateArgs, {}, signal, 20 * 60000);
    if (signal.aborted) return;
    r = await inspect(id);
  }
  if (r.state === 'old' || r.state === 'missing') {
    // Some installers leave a tool that is there as it is. Put it aside, and back again if nothing new came.
    const bin = r.state === 'old' && e.updateArgs ? binOf(id) : '', aside = `${bin}.old`;
    if (bin) try { fs.rmSync(aside, { force: true }); fs.renameSync(bin, aside); } catch { /* the installer says what is wrong */ }
    last = await install(id, signal);
    if (bin && !fs.existsSync(bin)) try { fs.renameSync(aside, bin); } catch { /* it is where it was */ } else if (bin) fs.rm(aside, { force: true }, () => {});
    if (signal.aborted) return;
    r = await inspect(id);
  }
  if (r.state === 'missing' || r.state === 'old') throw new Stop('get', last.why || (errorKind(last.out) === 'network' ? 'network' : r.state), last.out || `The installer ended with code ${last.code}.`);
}

// A sign-in address is shown as a link only when it is the maker's own and comes back to this computer by itself.
const WAY = /https:\/\/[^\s"'<>]+/g;
export function signInAddress(id, text) {
  for (const a of text.match(WAY) || []) {
    try {
      const u = new URL(a);
      if (ENGINES[id].signInHosts.some((h) => u.hostname === h || u.hostname.endsWith(`.${h}`)) && (/localhost|127\.0\.0\.1/.test(decodeURIComponent(u.search)) || ENGINES[id].signInByCode)) return a;
    } catch { /* not an address */ }
  }
  return '';
}

async function signIn(id, signal, { window, again }) {
  const e = ENGINES[id], bin = binOf(id);
  const signed = async () => !again && (await e.signedIn(bin)) === true;
  show(id, { step: 'sign', window: !!window });
  const end = Date.now() + 15 * 60000;
  let over = null, text = '', job = null;
  if (window) {
    if (!openWindow(`cmd.exe /d /k ""${bin}" ${e.signInArgs.join(' ')}"`)) throw new Stop('sign', 'by_hand');
  } else {
    job = runOutside(bin, e.signInArgs, (d) => {
      text = (text + d).slice(-20000);
      const now = store.get('engine', id).setup || {}, link = signInAddress(id, tidy(text)), code = (e.signInByCode && tidy(text).match(e.signInByCode)?.[1]) || '';
      if (signal.aborted || !link || (now.link === link && (now.code || '') === code)) return;
      show(id, { step: 'sign', link, code });
      if (e.signInByCode && now.link !== link) openInBrowser(link);
    });
    job.done.then((code) => { over = { code }; });
  }
  try {
    for (let n = 1; ; n++) {
      await rest(1000, signal);
      if (signal.aborted) return;
      if (over) {
        if (over.code === 0 && (again || await signed())) return;
        if (await signed()) return;
        throw new Stop('sign', errorKind(text) === 'network' ? 'network' : /timed? ?out/i.test(text) ? 'too_long' : 'not_signed', tidy(text) || `It ended with code ${over.code}.`);
      }
      if (n % 4 === 0 && await signed()) return;
      if (Date.now() > end) throw new Stop('sign', 'too_long', tidy(text));
    }
  } finally {
    // it may still be telling the browser page "you are done"
    if (job && !over) setTimeout(job.end, signal.aborted ? 0 : 4000);
  }
}

/** A tiny real question: the only sure way to know that a tool works here. */
export async function tryOut(id) {
  const dir = fs.mkdtempSync(path.join(DIRS.runs, 'try-'));
  const r = await runEngine(id, { mode: 'talk', can: {}, cwd: dir, prompt: 'Answer with the single word: ready', model: '', runDir: dir, signal: AbortSignal.timeout(180000), clock: { paused: 0 }, onEvent: () => {}, kind: 'try' });
  fs.rm(dir, { recursive: true, force: true }, () => {});
  if (!r.ok && r.kind !== 'limit') store.patch('engine', id, { tried: 'failed', tryError: `${r.kind}: ${String(r.error || '').slice(0, 1500)}` });
  return r;
}

/** Does everything that is still missing, one step after the other. Answers at once; the page follows `setup`. */
export function connect(id, { window = false } = {}) {
  if (!ENGINES[id]?.signInArgs) return false;
  const now = going.get(id);
  if (now) {
    // the page did not open by itself: the same once more, in a window
    if (window && store.get('engine', id).setup?.step === 'sign') { now.again = { window }; now.abort(); }
    return true;
  }
  const ctl = new AbortController(), { signal } = ctl;
  going.set(id, ctl);
  // said at once, so that the button can't be pressed twice
  store.patch('engine', id, { tried: '', tryError: '', limitUntil: null, setup: { at: Date.now(), step: ['missing', 'old'].includes(store.get('engine', id)?.state) ? 'get' : 'sign' } });
  (async () => {
    try {
      let r = await inspect(id);
      if (r.state === 'missing' || r.state === 'old') { await fetchTool(id, signal); if (signal.aborted) return; r = await inspect(id); }
      for (let round = 0; ; round++) {
        if (r.signedIn !== true) {
          await signIn(id, signal, { window, again: !!r.badSignIn });
          if (signal.aborted) return;
          store.patch('engine', id, { badSignIn: false });
          await inspect(id);
        }
        show(id, { step: 'test' });
        const t = await tryOut(id);
        if (signal.aborted) return;
        r = await inspect(id);
        if (t.ok || t.kind === 'limit') return;
        // an old sign-in that the maker no longer takes: sign in once more, then it must work
        if (t.kind !== 'auth' || round > 0) throw new Stop('test', t.kind, t.error);
      }
    } catch (e) {
      if (!signal.aborted) show(id, { step: 'failed', where: e.where || 'get', kind: e.kind || 'crash', raw: String(e.raw ?? e.message).slice(0, 1500) });
    } finally {
      going.delete(id);
      if (ctl.again) connect(id, ctl.again);
      else if (store.get('engine', id).setup?.step !== 'failed') show(id, null);
    }
  })();
  return true;
}
