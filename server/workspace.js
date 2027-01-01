// Folders: what a group may be given, separate copies for each task, and bringing checked work back with undo.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { DATA, DIRS, IS_WIN, OFFICE_DIR } from './config.js';
import { store, newId, journal } from './store.js';

// Never copied, never compared: rebuilt by tools, or not the AI's business.
const SKIP_DIRS = new Set(['node_modules', '.git', '.hg', '.svn', '.next', '.nuxt', '.turbo', '.cache', '__pycache__',
  '.venv', 'venv', '.gradle', '.idea', '.vs', 'vendor', 'bower_components', '$RECYCLE.BIN', 'System Volume Information']);
const MAX_FILES = 20000;
const MAX_BYTES = 1024 * 1024 * 1024;
export const MINE = '.aihub-mine';

const isEnvFile = (name) => /^\.env(\..+)?$/i.test(name) && !/\.(example|sample|template)$/i.test(name);
const isOwnFile = (name) => name.startsWith('.aihub') || name.endsWith(MINE);

export const samePath = (a, b) => (IS_WIN ? a.toLowerCase() === b.toLowerCase() : a === b);

/** True when `file` is `root` or somewhere under it. Links are followed first, so they can't lead outside. */
export function isInside(root, file) {
  const norm = (p) => (IS_WIN ? p.toLowerCase() : p);
  const r = norm(realish(root));
  const f = norm(realish(file));
  return f === r || f.startsWith(r.endsWith(path.sep) ? r : r + path.sep);
}

// realpath for a path whose last parts may not exist yet
function realish(p) {
  let cur = path.resolve(p);
  const rest = [];
  for (;;) {
    try { return path.join(fs.realpathSync.native(cur), ...rest); } catch { /* not there yet */ }
    const up = path.dirname(cur);
    if (up === cur) return path.resolve(p);
    rest.unshift(path.basename(cur));
    cur = up;
  }
}

/** Says why a folder can't be given to a group, or returns null when it can. */
export function folderProblem(dir) {
  if (!dir || !path.isAbsolute(dir)) return 'not_absolute';
  let st;
  try { st = fs.statSync(dir); } catch { return 'missing'; }
  if (!st.isDirectory()) return 'not_folder';
  const full = realish(dir);
  if (path.dirname(full) === full) return 'whole_drive';
  const home = realish(os.homedir());
  if (isInside(full, home)) return 'whole_home'; // the home folder itself, or a folder that holds it
  const system = IS_WIN
    ? [process.env.SystemRoot || 'C:\\Windows', process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.ProgramData, path.join(home, 'AppData')]
    : ['/etc', '/usr', '/bin', '/sbin', '/boot', '/dev', '/proc', '/sys', '/var', '/System', '/Library'];
  if (system.filter(Boolean).some((s) => isInside(s, full)) && !isInside(os.tmpdir(), full)) return 'system';
  if (isInside(DATA, full) || isInside(full, DATA)) return 'aihub_data';
  if (path.basename(full).startsWith('.')) return 'hidden';
  return null;
}

export function makeOfficeFolder(name) {
  const safe = name.replace(/[<>:"/\\|?*\x00-\x1f]/g, ' ').replace(/\s+/g, ' ').replace(/[. ]+$/, '').trim().slice(0, 60) || 'Group';
  let dir = path.join(OFFICE_DIR, safe);
  for (let i = 2; fs.existsSync(dir) && fs.readdirSync(dir).length; i++) dir = path.join(OFFICE_DIR, `${safe} ${i}`);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

/** Folders on this computer, for the folder picker. */
export function browse(dir) {
  if (!dir) {
    const places = [];
    const home = os.homedir();
    for (const p of [path.join(home, 'Documents'), path.join(home, 'Desktop'), path.join(home, 'Downloads'), home]) {
      if (fs.existsSync(p)) places.push({ name: path.basename(p), path: p });
    }
    if (IS_WIN) for (const c of 'CDEFGHIJKLMNOPQRSTUVWXYZ') if (fs.existsSync(`${c}:\\`)) places.push({ name: `${c}:`, path: `${c}:\\` });
    return { path: '', up: null, folders: places, problem: 'choose' };
  }
  const full = path.resolve(dir);
  let names = [];
  try { names = fs.readdirSync(full, { withFileTypes: true }); } catch { return { path: full, up: path.dirname(full), folders: [], problem: 'missing' }; }
  const folders = names.filter((d) => d.isDirectory() && !d.name.startsWith('.') && !d.name.startsWith('$'))
    .map((d) => ({ name: d.name, path: path.join(full, d.name) })).sort((a, b) => a.name.localeCompare(b.name));
  const up = path.dirname(full);
  return { path: full, up: up === full ? '' : up, folders, problem: folderProblem(full) };
}

const hashFile = async (file) => createHash('sha1').update(await fsp.readFile(file)).digest('hex');

/** List every file worth keeping: { "src/a.js": { size, hash? } }. */
export async function scan(root, { hash = true, showEnv = false } = {}) {
  const out = {};
  let count = 0, bytes = 0;
  const walk = async (dir, rel) => {
    for (const d of await fsp.readdir(dir, { withFileTypes: true })) {
      const r = rel ? `${rel}/${d.name}` : d.name;
      const full = path.join(dir, d.name);
      if (d.isSymbolicLink()) continue;
      if (d.isDirectory()) {
        if (!SKIP_DIRS.has(d.name)) await walk(full, r);
      } else if (d.isFile()) {
        if (isOwnFile(d.name) || (!showEnv && isEnvFile(d.name))) continue;
        const size = (await fsp.stat(full)).size;
        bytes += size;
        if (++count > MAX_FILES || bytes > MAX_BYTES) throw Object.assign(new Error('folder_too_big'), { code: 'folder_too_big' });
        out[r] = { size, hash: hash ? await hashFile(full) : undefined };
      }
    }
  };
  await walk(root, '');
  return out;
}

/** Copy a folder's files for one task. Returns the list of files as they were. */
export async function makeCopy(root, dest, opts) {
  const base = await scan(root, opts);
  await fsp.rm(dest, { recursive: true, force: true });
  await fsp.mkdir(dest, { recursive: true });
  for (const rel of Object.keys(base)) {
    const to = path.join(dest, rel);
    await fsp.mkdir(path.dirname(to), { recursive: true });
    await fsp.copyFile(path.join(root, rel), to);
  }
  return base;
}

/**
 * A copy of the folder for members who only look and talk, such as a manager who plans.
 * It is kept up to date, so only new and changed files are copied. Keys (.env) never get into it.
 */
export function mirror(root, dest, opts) {
  return oneAtATime(dest, async () => {
    await fsp.mkdir(dest, { recursive: true });
    const [want, have] = [await scan(root, { ...opts, hash: false }), await scan(dest, { hash: false, showEnv: true })];
    for (const rel of Object.keys(have)) if (!want[rel]) await fsp.rm(path.join(dest, rel), { force: true });
    for (const rel of Object.keys(want)) {
      const from = path.join(root, rel), to = path.join(dest, rel);
      const st = await fsp.stat(from).catch(() => null);
      if (!st) continue;
      const old = have[rel] && await fsp.stat(to);
      if (old && old.size === st.size && Math.abs(old.mtimeMs - st.mtimeMs) < 2) continue;
      await copyTo(from, to);
      await fsp.utimes(to, st.atime, st.mtime);
    }
    return dest;
  });
}

/** What one task changed in its copy. */
export async function changesIn(copy, base, opts) {
  const now = await scan(copy, opts);
  const added = [], changed = [], deleted = [];
  for (const [rel, f] of Object.entries(now)) {
    if (!base[rel]) added.push(rel);
    else if (base[rel].hash !== f.hash) changed.push(rel);
  }
  for (const rel of Object.keys(base)) if (!now[rel]) deleted.push(rel);
  return { added: added.sort(), changed: changed.sort(), deleted: deleted.sort(), now };
}

export const changeCount = (c) => c.added.length + c.changed.length + c.deleted.length;

async function hashOrNull(file) {
  try { return await hashFile(file); } catch { return null; }
}

/** Files that someone else changed in the real folder while this task was working on its copy. */
export async function conflictsOf(root, base, diff) {
  const out = [];
  for (const rel of [...diff.added, ...diff.changed, ...diff.deleted]) {
    const real = await hashOrNull(path.join(root, rel));
    const before = base[rel]?.hash || null;
    const mine = diff.now[rel]?.hash || null;
    if (real !== before && real !== mine) out.push(rel);
  }
  return out;
}

const applyQueue = new Map(); // one folder takes one change at a time
function oneAtATime(key, job) {
  const next = (applyQueue.get(key) || Promise.resolve()).then(job, job);
  applyQueue.set(key, next.catch(() => {}));
  return next;
}

/**
 * Bring a checked copy into the real folder. The old files are kept first, so it can be undone.
 * The look for clashes and the writing are one step, so two members who finish together can't overwrite each other.
 * Returns { conflicts } and touches nothing when someone else changed the same files.
 */
export function applyChanges({ root, copy, base, diff, keepDeleted, info }) {
  return oneAtATime(root, async () => {
    const conflicts = await conflictsOf(root, base, diff);
    if (conflicts.length) return { conflicts };
    const id = newId('change');
    const store1 = path.join(DIRS.backups, id);
    const files = [];
    const ops = [...diff.added.map((p) => [p, 'added']), ...diff.changed.map((p) => [p, 'changed']),
      ...(keepDeleted ? [] : diff.deleted.map((p) => [p, 'deleted']))];
    // 1. keep what is there now and what will be there
    for (const [rel, op] of ops) {
      const real = path.join(root, rel);
      const beforeHash = await hashOrNull(real);
      if (beforeHash) await copyTo(real, path.join(store1, 'before', rel));
      if (op !== 'deleted') await copyTo(path.join(copy, rel), path.join(store1, 'after', rel));
      files.push({ path: rel, op: op === 'added' && beforeHash ? 'changed' : op, beforeHash, afterHash: op === 'deleted' ? null : diff.now[rel].hash });
    }
    // 2. only then touch the real folder
    for (const f of files) {
      const real = path.join(root, f.path);
      if (!isInside(root, real)) throw new Error(`outside the folder: ${f.path}`);
      if (f.op === 'deleted') await fsp.rm(real, { force: true });
      else await copyTo(path.join(store1, 'after', f.path), real);
    }
    const change = store.put('change', { id, root, files, undone: false, ...info });
    journal(`${files.length} file(s) changed in ${root}`, { groupId: info.groupId, memberId: info.memberId, taskId: info.taskId, changeId: id });
    return { change };
  });
}

/** Put the files of one change back. Files that were edited again later are left alone and named. */
export function undoChange(id) {
  const change = store.get('change', id);
  if (!change || change.undone) return Promise.resolve({ ok: false, left: [] });
  return oneAtATime(change.root, async () => {
    const left = [];
    for (const f of change.files) {
      const real = path.join(change.root, f.path);
      if ((await hashOrNull(real)) !== f.afterHash) { left.push(f.path); continue; }
      if (f.beforeHash) await copyTo(path.join(DIRS.backups, id, 'before', f.path), real);
      else await fsp.rm(real, { force: true });
    }
    store.patch('change', id, { undone: true, left });
    journal(`Change undone in ${change.root}`, { groupId: change.groupId, changeId: id, by: 'boss' });
    return { ok: true, left };
  });
}

async function copyTo(from, to) {
  await fsp.mkdir(path.dirname(to), { recursive: true });
  await fsp.copyFile(from, to);
}

/** After a clash: a fresh copy of the folder with this task's own changes put back in, clashing files side by side. */
export async function rebase(root, copy, diff, conflicts, opts) {
  const keep = `${copy}-old`;
  await fsp.rm(keep, { recursive: true, force: true });
  await fsp.rename(copy, keep);
  const base = await makeCopy(root, copy, opts);
  const clash = new Set(conflicts);
  for (const rel of [...diff.added, ...diff.changed]) {
    await copyTo(path.join(keep, rel), path.join(copy, clash.has(rel) ? rel + MINE : rel));
  }
  for (const rel of diff.deleted) if (!clash.has(rel)) await fsp.rm(path.join(copy, rel), { force: true });
  await fsp.rm(keep, { recursive: true, force: true });
  return base;
}

/** A short drawing of the folder for the AIs. */
export function treeText(files, limit = 180) {
  const names = Object.keys(files).sort();
  if (!names.length) return '(the folder is empty)';
  const shown = names.slice(0, limit).map((n) => `${n}  (${size(files[n].size)})`);
  if (names.length > limit) shown.push(`... and ${names.length - limit} more files`);
  return shown.join('\n');
}
const size = (b) => (b < 1024 ? `${b} B` : b < 1048576 ? `${Math.round(b / 1024)} KB` : `${(b / 1048576).toFixed(1)} MB`);

const TEXT = /\.(html?|css|scss|less|jsx?|mjs|cjs|tsx?|json|md|txt|csv|ya?ml|xml|svg|py|php|rb|go|rs|java|kt|cs|c|h|cpp|sh|bat|ps1|sql|toml|ini|vue|svelte|env|gitignore)$/i;

/** Before and after of one file, line by line, for the screen. */
export async function fileDiff(changeId, rel) {
  const change = store.get('change', changeId);
  const f = change?.files.find((x) => x.path === rel);
  if (!f) return null;
  const read = async (side) => {
    try { return await fsp.readFile(path.join(DIRS.backups, changeId, side, rel)); } catch { return null; }
  };
  const [before, after] = [await read('before'), await read('after')];
  if (!TEXT.test(rel) || [before, after].some((b) => b && (b.length > 400000 || b.includes(0)))) return { binary: true, op: f.op };
  const lines = (b) => (b ? b.toString('utf8').replace(/\r\n/g, '\n').split('\n') : []);
  return { binary: false, op: f.op, lines: diffLines(lines(before), lines(after)) };
}

/** Line diff. Common start and end are cut first, the middle uses a longest-common-subsequence table. */
export function diffLines(a, b) {
  let s = 0;
  while (s < a.length && s < b.length && a[s] === b[s]) s++;
  let ea = a.length, eb = b.length;
  while (ea > s && eb > s && a[ea - 1] === b[eb - 1]) { ea--; eb--; }
  const out = a.slice(0, s).map((t) => [' ', t]);
  const A = a.slice(s, ea), B = b.slice(s, eb);
  if (A.length * B.length > 4_000_000) {
    out.push(...A.map((t) => ['-', t]), ...B.map((t) => ['+', t]));
  } else {
    const w = B.length + 1;
    const t = new Uint32Array((A.length + 1) * w);
    for (let i = A.length - 1; i >= 0; i--) for (let j = B.length - 1; j >= 0; j--) {
      t[i * w + j] = A[i] === B[j] ? t[(i + 1) * w + j + 1] + 1 : Math.max(t[(i + 1) * w + j], t[i * w + j + 1]);
    }
    let i = 0, j = 0;
    while (i < A.length || j < B.length) {
      if (i < A.length && j < B.length && A[i] === B[j]) { out.push([' ', A[i]]); i++; j++; }
      else if (j >= B.length || (i < A.length && t[(i + 1) * w + j] >= t[i * w + j + 1])) out.push(['-', A[i++]]);
      else out.push(['+', B[j++]]);
    }
  }
  out.push(...a.slice(ea).map((x) => [' ', x]));
  return out;
}
