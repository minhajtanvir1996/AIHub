// Shows a folder as a website, on its own address, and runs a project's own start command for the boss.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { start, killTree, cleanEnv } from './engines/proc.js';
import { isInside } from './workspace.js';
import { store, journal } from './store.js';

const TYPES = { '.html': 'text/html', '.htm': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.woff': 'font/woff', '.txt': 'text/plain', '.md': 'text/plain', '.xml': 'application/xml', '.mp4': 'video/mp4', '.pdf': 'application/pdf' };

/** Where the site starts: the folder itself, or a usual place for finished pages. */
export function siteRoot(dir) {
  for (const sub of ['', 'public', 'dist', 'build', 'out', 'site', 'www', 'src']) if (fs.existsSync(path.join(dir, sub, 'index.html'))) return path.join(dir, sub);
  return null;
}

export function serveFolder(dir) {
  const root = siteRoot(dir);
  if (!root) return Promise.resolve(null);
  const server = http.createServer((req, res) => {
    const host = (req.headers.host || '').replace(/:\d+$/, '');
    let p;
    try { p = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { res.writeHead(400).end(); return; }
    let file = path.join(root, p);
    const hidden = p.split('/').some((s) => s.startsWith('.'));
    if (!['localhost', '127.0.0.1'].includes(host) || hidden || !isInside(root, file)) { res.writeHead(403).end('Not allowed'); return; }
    try { if (fs.statSync(file).isDirectory()) file = path.join(file, 'index.html'); } catch { if (!path.extname(file) && fs.existsSync(`${file}.html`)) file += '.html'; }
    fs.readFile(file, (err, data) => {
      if (err) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('404: this page is not in the folder'); return; }
      const t = TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream';
      res.writeHead(200, { 'Content-Type': /text|json|javascript|xml/.test(t) ? `${t}; charset=utf-8` : t, 'Cache-Control': 'no-store' }).end(data);
    });
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ url: `http://localhost:${server.address().port}/`, close: () => { server.close(); server.closeAllConnections?.(); } })));
}

const shown = new Map();   // group -> server
const running = new Map(); // group -> child

export async function openPreview(group) {
  let s = shown.get(group.id);
  if (s && s.folder !== group.folder) { s.close(); s = null; }
  if (!s) {
    s = await serveFolder(group.folder);
    if (!s) return null;
    s.folder = group.folder;
    shown.set(group.id, s);
  }
  return s.url;
}

/** The boss starts the project with the command the boss wrote. */
export function startProject(group) {
  stopProject(group.id);
  const child = start(group.startCommand, [], { cwd: group.folder, shell: true, env: cleanEnv() });
  running.set(group.id, child);
  const rec = store.put('service', { id: group.id, command: group.startCommand, state: 'running', log: '', url: group.startUrl || '', startedAt: Date.now() });
  journal(`Started: ${group.startCommand}`, { groupId: group.id, by: 'boss' });
  let timer = null;
  const add = (d) => {
    rec.log = (rec.log + d.toString().replace(/\x1b\[[0-9;]*[A-Za-z]/g, '')).slice(-6000);
    if (!group.startUrl && !rec.url) rec.url = rec.log.match(/https?:\/\/(?:localhost|127\.0\.0\.1):\d+\S*/)?.[0] || '';
    timer ??= setTimeout(() => { timer = null; store.put('service', rec); }, 400);
  };
  child.stdin.end();
  child.stdout.on('data', add);
  child.stderr.on('data', add);
  child.on('error', (e) => add(e.message));
  child.on('close', (code) => {
    clearTimeout(timer); timer = null;
    if (running.get(group.id) === child) running.delete(group.id);
    store.put('service', Object.assign(rec, { state: rec.stopping ? 'stopped' : code === 0 ? 'ended' : 'failed', code, stopping: undefined }));
  });
  return rec;
}
export function stopProject(groupId) {
  const c = running.get(groupId);
  if (!c) return;
  const rec = store.get('service', groupId);
  if (rec) rec.stopping = true;
  killTree(c);
}
