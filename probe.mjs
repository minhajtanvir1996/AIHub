import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
const L = process.env.LOCALAPPDATA, H = process.env.USERPROFILE;
const run = (file, args, ms, note = '', opts = {}) => new Promise((ok) => {
  const t0 = Date.now(); let out = '';
  console.log(`\n######## ${note || [path.basename(file), ...args].join(' ')}`);
  const c = spawn(file, args, { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'], ...opts });
  if (!opts.keep) c.stdin.end();
  c.stdin.on('error', () => {});
  const add = (d) => { out += d; };
  c.stdout.on('data', add); c.stderr.on('data', add);
  c.on('error', (e) => { console.log('ERR', e.message); ok(out); });
  let killed = false;
  const t = setTimeout(() => { killed = true; try { console.log('PROCS', execFileSync('powershell', ['-NoProfile', '-Command', 'Get-Process chrome,msedge,firefox,rundll32,cmd -ErrorAction SilentlyContinue | Select -Expand ProcessName | Group | % { $_.Name + "=" + $_.Count }']).toString().replace(/\s+/g, ' ')); execFileSync('taskkill', ['/pid', String(c.pid), '/T', '/F']); } catch (e) { console.log(e.message); } }, ms);
  c.on('exit', async (code) => { await new Promise((r) => setTimeout(r, 1200)); clearTimeout(t); console.log(out.slice(0, opts.max || 6000)); console.log(`-------- code ${code} ${killed ? 'KILLED ' : ''}${Date.now() - t0} ms`); c.stdout.destroy(); c.stderr.destroy(); ok(out); });
});
const ps = (cmd) => ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', cmd];
for (const [id, url] of [['gemini', 'https://antigravity.google/cli/install.ps1'], ['muse', 'https://dev.meta.ai/install.ps1'], ['codex', 'https://chatgpt.com/codex/install.ps1'], ['claude', 'https://claude.ai/install.ps1']]) {
  const r = await fetch(url).catch((e) => ({ text: () => e.message }));
  console.log(`\n@@@@ SCRIPT ${id} ${r.url}`); console.log((await r.text()).slice(0, 16000));
}
for (const [id, url] of [['gemini', 'https://antigravity.google/cli/install.ps1'], ['muse', 'https://dev.meta.ai/install.ps1'], ['codex', 'https://chatgpt.com/codex/install.ps1'], ['claude', 'https://claude.ai/install.ps1']])
  await run('powershell.exe', ps(`irm ${url} | iex`), 300000, `INSTALL ${id}`);
const agy = path.join(L, 'agy', 'bin', 'agy.exe');
const find = (n) => { for (const d of [path.join(L, n, 'bin'), path.join(H, '.local', 'bin'), path.join(L, 'Programs', n), path.join(H, `.${n}`, 'bin')]) if (fs.existsSync(path.join(d, `${n}.exe`))) return path.join(d, `${n}.exe`); try { return execFileSync('powershell', ['-NoProfile', '-Command', `$env:Path=[Environment]::GetEnvironmentVariable('Path','User')+';'+$env:Path; (Get-Command ${n}).Source`]).toString().trim(); } catch { return ''; } };
for (const n of ['agy', 'muse', 'codex', 'claude']) {
  const b = find(n); console.log(`\n@@@@ ${n} -> ${b}`);
  if (!b) continue;
  await run(b, ['--version'], 30000);
  await run(b, ['--help'], 30000, '', { max: 12000 });
  if (n === 'agy') { await run(b, ['login', '--help'], 20000); await run(b, ['login', '--status'], 20000); await run(b, ['login'], 20000); await run(b, ['update', '--help'], 20000); await run(b, ['-p', 'hi', '--output-format', 'json'], 30000); }
  if (n === 'muse') { await run(b, ['login', '--help'], 20000); await run(b, ['auth', '--help'], 20000); await run(b, ['auth', 'status'], 20000); await run(b, ['login'], 25000); await run(b, ['login'], 25000, 'muse login, stdin open', { keep: true }); await run(b, ['update', '--help'], 20000); await run(b, ['exec', '--help'], 20000, '', { max: 9000 }); }
  if (n === 'codex') { await run(b, ['login', 'status'], 20000); await run(b, ['login'], 20000); }
  if (n === 'claude') { await run(b, ['auth', 'status'], 20000); await run(b, ['auth', 'login'], 20000); await run(b, ['auth', 'login'], 20000, 'claude auth login, stdin open', { keep: true }); await run(b, ['auth', 'login', '--help'], 20000); }
}
setTimeout(() => process.exit(0), 500);
console.log(fs.existsSync(path.join(H, '.config', 'muse')) && fs.readdirSync(path.join(H, '.config', 'muse')));
