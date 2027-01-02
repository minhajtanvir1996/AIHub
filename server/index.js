// Starts AI Hub: one local web server for the dashboard, its data and the AIs' own tools.
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { DATA, DIRS, IN_APP, PORT, ROOT, VERSION, WEB } from './config.js';
import { bus, settings, store } from './store.js';
import { seed } from './people.js';
import { upgrade } from './upgrade.js';
import { api, onQuit } from './api.js';
import { heard, openInBrowser, tellApp } from './desk.js';
import { handleMcp } from './mcp.js';
import { inspectAll } from './engines/index.js';
import { forgetSetups } from './engines/connect.js';
import { killAll } from './engines/proc.js';
import { closeAll } from './browser.js';
import { expireOld } from './approvals.js';
import { recover, stopAll } from './orchestrator.js';

globalThis.AIHUB_PORT = PORT;
const taken = () => { console.error(`\n  AI Hub is already running, or another program uses port ${PORT}.\n  Close the other AI Hub window first.\n`); process.exit(3); };
// before anything is changed: an AI Hub that is still open works on the same data
await new Promise((free) => { const s = http.createServer().once('error', (e) => (e.code === 'EADDRINUSE' ? taken() : free())).listen(PORT, '127.0.0.1', () => s.close(free)); });
seed();
upgrade();
expireOld();
recover();
for (const b of store.list('browser')) store.patch('browser', b.id, { open: false, by: null, held: false });
for (const s of store.list('service', (x) => x.state === 'running')) store.patch('service', s.id, { state: 'stopped' });
fs.rmSync(DIRS.runs, { recursive: true, force: true });
fs.mkdirSync(DIRS.runs, { recursive: true });

// ---- who may use the dashboard ----
// Opening it needs the secret address that this window prints and opens. It is traded for a cookie.
// Only a fingerprint of the cookie is stored, so an AI that could read the data folder could still not answer for the boss.
// Each key works once. After that a new one is printed here, for opening a second browser.
let key = crypto.randomBytes(18).toString('base64url');
const hash = (s) => crypto.createHash('sha256').update(s).digest('hex');
const COOKIE = `aihub_${PORT}`;
const sessions = () => store.get('meta', 'sessions') || store.put('meta', { id: 'sessions', list: [] });
function signedIn(req) {
  const c = (req.headers.cookie || '').split(/;\s*/).find((x) => x.startsWith(`${COOKIE}=`));
  return !!c && sessions().list.includes(hash(c.slice(COOKIE.length + 1)));
}
const HOSTS = new Set([`127.0.0.1:${PORT}`, `localhost:${PORT}`]);
const ORIGIN = `http://127.0.0.1:${PORT}`;

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.jpg': 'image/jpeg', '.png': 'image/png', '.txt': 'text/plain; charset=utf-8' };
const SAFE = {
  'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY', 'Cross-Origin-Resource-Policy': 'same-origin',
  'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-src http://localhost:* http://127.0.0.1:*; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
};
function sendFile(res, root, rel) {
  const file = path.join(root, rel);
  if (!file.startsWith(root + path.sep)) return res.writeHead(403).end();
  fs.readFile(file, (err, data) => (err ? res.writeHead(404, SAFE).end('Not found') : res.writeHead(200, { ...SAFE, 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' }).end(data)));
}
const readBody = (req, max = 4_000_000) => new Promise((ok, no) => {
  let n = 0;
  const parts = [];
  req.on('data', (d) => { n += d.length; if (n > max) { no(new Error('too big')); req.destroy(); } else parts.push(d); });
  req.on('end', () => ok(Buffer.concat(parts).toString('utf8')));
  req.on('error', no);
});

const listeners = new Set();
bus.on('change', (e) => { const line = `data: ${JSON.stringify(e)}\n\n`; for (const r of listeners) r.write(line); });
setInterval(() => { for (const r of listeners) r.write(': \n\n'); }, 20000).unref();

const showKey = () => (IN_APP ? tellApp({ do: 'show', url: `${ORIGIN}/?key=${key}` }) : null);
const CLOSED = `<!doctype html><meta charset="utf-8"><title>AI Hub</title><body style="font:18px/1.6 system-ui;max-width:34em;margin:15vh auto;padding:0 20px"><h1>AI Hub</h1><p>এই ঠিকানাটা আপনার জন্য তালা দেওয়া। ডেস্কটপের <b>AI Hub</b> আইকনে ডাবল ক্লিক করুন। start.bat দিয়ে চালালে কালো জানালায় লেখা ঠিকানাটা খুলুন।</p><p>This address is locked. Double-click the <b>AI Hub</b> icon on your desktop. If you use start.bat, open the address written in its window.</p>`;

const server = http.createServer(async (req, res) => {
  try {
    // another website can't reach in through a borrowed name
    if (!HOSTS.has(req.headers.host)) return res.writeHead(403).end();
    const url = new URL(req.url, ORIGIN);
    const p = url.pathname;
    if (p.startsWith('/mcp/')) return await handleMcp(req, res, p.slice(5), await readBody(req));
    if (p === '/' && url.searchParams.has('key')) {
      const given = Buffer.from(hash(url.searchParams.get('key'))), real = Buffer.from(hash(key));
      if (!crypto.timingSafeEqual(given, real)) return res.writeHead(403, { ...SAFE, 'Content-Type': TYPES['.html'] }).end(CLOSED);
      key = crypto.randomBytes(18).toString('base64url');
      if (!IN_APP) console.log(`  Opened. To open it in another browser:  ${ORIGIN}/?key=${key}\n`);
      const token = crypto.randomBytes(32).toString('base64url');
      store.patch('meta', 'sessions', { list: [...sessions().list, hash(token)].slice(-12) });
      return res.writeHead(302, { ...SAFE, Location: '/', 'Set-Cookie': `${COOKIE}=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=31536000` }).end();
    }
    if (req.headers.host !== `127.0.0.1:${PORT}`) return res.writeHead(302, { Location: ORIGIN + p }).end();
    if (!signedIn(req)) return res.writeHead(p.startsWith('/api') ? 401 : 403, { ...SAFE, 'Content-Type': TYPES['.html'] }).end(CLOSED);
    if (req.method !== 'GET' && req.headers.origin !== ORIGIN) return res.writeHead(403).end();
    if (p === '/api/events') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' });
      res.write(': hello\n\n');
      listeners.add(res);
      req.on('close', () => listeners.delete(res));
      return undefined;
    }
    if (p.startsWith('/api/')) {
      const body = req.method === 'GET' ? {} : JSON.parse((await readBody(req)) || '{}');
      const r = await api(req.method, p.slice(5), body, url.searchParams);
      const data = JSON.stringify(r.data ?? { ok: true });
      return res.writeHead(r.status || 200, { ...SAFE, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }).end(data);
    }
    if (req.method !== 'GET') return res.writeHead(405).end();
    if (p.startsWith('/shots/')) return sendFile(res, DIRS.shots, decodeURIComponent(p.slice(7)));
    if (p === '/vendor/preact.js') return sendFile(res, path.join(ROOT, 'node_modules', 'htm', 'preact'), 'standalone.module.js');
    return sendFile(res, WEB, p === '/' ? 'index.html' : decodeURIComponent(p.slice(1)));
  } catch (e) {
    if (!res.headersSent) res.writeHead(e instanceof SyntaxError ? 400 : 500, { 'Content-Type': 'application/json' }).end(JSON.stringify({ error: e.message }));
    else res.end();
    return undefined;
  }
});

server.on('error', (e) => {
  if (e.code === 'EADDRINUSE') taken();
  else console.error(e);
  process.exit(1);
});
server.listen(PORT, '127.0.0.1', () => {
  const address = `${ORIGIN}/?key=${key}`;
  if (IN_APP) { console.log(`AI Hub ${VERSION} is running. Data: ${DATA}`); tellBusy(); showKey(); } else console.log(`\n  AI Hub ${VERSION} is running.\n\n  Open:  ${address}\n\n  Data:  ${DATA}\n  Keep this window open while you work. Close it to stop AI Hub.\n`);
  if (process.argv.includes('--open')) openInBrowser(address);
  forgetSetups();
  inspectAll().catch(() => {});
});
// ---- the installed program ----
// It reads what is going on from our lines and answers with a word: "show" for a new address, "quit" to end everything.
let told = '';
function tellBusy() {
  const s = settings();
  const now = { do: 'state', running: store.list('run', (r) => r.status === 'running').length + store.list('job', (x) => ['planning', 'discussing', 'running', 'finishing'].includes(x.status)).length, waiting: store.list('approval', (a) => a.status === 'pending').length + store.list('job', (x) => x.status === 'plan_ready').length, lang: s.lang, theme: s.theme };
  if (JSON.stringify(now) !== told) { told = JSON.stringify(now); tellApp(now); }
}
if (IN_APP) {
  let t = null;
  bus.on('change', () => { t ??= setTimeout(() => { t = null; tellBusy(); }, 250); });
  let buf = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (d) => {
    buf += d;
    const lines = buf.split(/\r?\n/);
    buf = lines.pop();
    for (const l of lines) { const w = l.trim().split(' '); if (w[0] === 'quit') goodbye(); else if (w[0] === 'show') showKey(); else heard(w); }
  });
  process.stdin.on('end', () => goodbye()); // the program is gone
  process.stdin.on('error', () => goodbye());
}

let closing = false;
async function goodbye() {
  if (closing) return;
  closing = true;
  stopAll();
  killAll();
  await Promise.race([closeAll(), new Promise((r) => setTimeout(r, 4000))]);
  store.close();
  process.exit(0);
}
for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGBREAK']) process.on(s, goodbye);
process.on('uncaughtException', (e) => console.error('AI Hub error:', e));
process.on('unhandledRejection', (e) => console.error('AI Hub error:', e));
onQuit(goodbye);
