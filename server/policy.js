// The lock: what an AI may do by itself, what waits for the boss, and what is never done.
// This is code, not a request to the AI. It answers every tool call that Claude Code asks about.
import path from 'node:path';
import os from 'node:os';
import { DATA, IS_WIN, PORT } from './config.js';
import { isInside } from './workspace.js';

const allow = () => ({ decision: 'allow' });
const ask = (reason) => ({ decision: 'ask', reason });
const deny = (reason) => ({ decision: 'deny', reason });

// Programs that only look, or only work on files in the folder.
const FREE = new Set(['ls', 'dir', 'cat', 'type', 'head', 'tail', 'echo', 'printf', 'pwd', 'cd', 'mkdir', 'md', 'touch', 'cp', 'copy', 'mv', 'move',
  'ren', 'rename', 'rm', 'del', 'erase', 'rmdir', 'rd', 'grep', 'rg', 'findstr', 'find', 'sort', 'uniq', 'wc', 'diff', 'fc', 'tree', 'sed', 'awk', 'cut', 'tr', 'test', 'true', 'false',
  'sleep', 'timeout', 'which', 'where', 'whoami', 'date', 'node', 'python', 'python3', 'py', 'php', 'ruby', 'tsc', 'eslint', 'prettier', 'vite', 'next', 'jest', 'vitest', 'pytest',
  'mocha', 'astro', 'webpack', 'rollup', 'esbuild', 'javac', 'java', 'go', 'cargo', 'dotnet', 'make', 'flutter', 'dart', 'curl',
  'git', 'npm', 'pnpm', 'yarn', 'bun', 'composer', 'pip', 'pip3',
  // PowerShell
  'get-childitem', 'get-content', 'set-content', 'add-content', 'new-item', 'copy-item', 'move-item', 'rename-item', 'remove-item', 'test-path', 'select-string',
  'write-output', 'write-host', 'get-location', 'set-location', 'select-object', 'where-object', 'foreach-object', 'measure-object', 'sort-object', 'out-file', 'out-null',
  'get-item', 'join-path', 'split-path', 'resolve-path', 'convertfrom-json', 'convertto-json', 'start-sleep', 'format-table', 'format-list']);

const NEVER = new Set(['format', 'diskpart', 'shutdown', 'restart-computer', 'stop-computer', 'reg', 'regedit', 'bcdedit', 'net', 'net1', 'netsh', 'sc', 'schtasks', 'at', 'crontab',
  'cipher', 'vssadmin', 'wbadmin', 'takeown', 'icacls', 'cacls', 'attrib', 'sudo', 'su', 'runas', 'mkfs', 'dd', 'fdisk', 'passwd', 'chown', 'systemctl', 'launchctl',
  'set-executionpolicy', 'new-service', 'set-service', 'register-scheduledtask', 'clear-recyclebin', 'wmic', 'bitsadmin', 'certutil', 'mshta', 'rundll32', 'regsvr32']);

const SECRET_PLACES = /(^|[\\/\s"'=])(\.ssh|\.aws|\.azure|\.gnupg|\.claude|\.codex|\.gemini|\.config[\\/]gcloud|\.kube|\.docker|\.npmrc|\.netrc|\.git-credentials|id_rsa|id_ed25519)([\\/]|$)|[\\/]AppData[\\/]|[\\/]User Data[\\/]|login data|cookies\.sqlite/i;

/** Split a command line into parts, respecting quotes. Returns null when it can't be read safely. */
export function splitCommand(line) {
  const parts = [[]];
  let word = '', has = false, quote = '', sub = false;
  const endWord = () => { if (has) parts.at(-1).push(word); word = ''; has = false; };
  const endPart = () => { endWord(); if (parts.at(-1).length) parts.push([]); };
  for (let i = 0; i < line.length; i++) {
    const c = line[i], n = line[i + 1];
    if (quote) {
      if (c === quote) quote = '';
      else {
        if (quote === '"' && (c === '`' || (c === '$' && n === '('))) sub = true;
        if (quote === '"' && c === '\\' && (n === '"' || n === '\\') && !IS_WIN) { word += n; i++; } else word += c;
      }
      continue;
    }
    if (c === '"' || c === "'") { quote = c; has = true; continue; }
    if (c === '`' || (c === '$' && n === '(') || (c === '<' && n === '(')) sub = true;
    if (c === '\n' || c === ';' || c === '|' || c === '&') {
      // 2>&1 and &> are redirects, not separators
      if (c === '&' && (line[i - 1] === '>' || n === '>')) { continue; }
      endPart(); continue;
    }
    if (c === '>' || c === '<') {
      if (/^\d$/.test(word)) { word = ''; has = false; }
      endWord();
      while (line[i + 1] === '>') i++;
      parts.at(-1).push(c === '>' ? '\u0000>' : '\u0000<');
      continue;
    }
    if (/\s/.test(c)) { endWord(); continue; }
    word += c; has = true;
  }
  if (quote) return null;
  endPart();
  return { parts: parts.filter((p) => p.length), sub };
}

const programName = (w) => path.win32.basename(w).toLowerCase().replace(/\.(exe|cmd|bat|ps1|com)$/, '');

// Words that name a place on disk
function asPath(word, cwd) {
  let w = word.replace(/^--?[\w-]+=/, '');
  if (!w || /^https?:/i.test(w)) return null;
  if (IS_WIN) {
    if (/^\/[a-zA-Z?]{1,6}(:\S*)?$/.test(w)) return null;                 // /s /q style switches
    const m = w.match(/^\/([a-zA-Z])\/(.*)$/);                            // /c/Users from Git Bash
    if (m) w = `${m[1]}:\\${m[2]}`;
  }
  if (/^(~|\$HOME|%USERPROFILE%|\$env:USERPROFILE)/i.test(w)) return path.join(os.homedir(), w.replace(/^(~|\$HOME|%USERPROFILE%|\$env:USERPROFILE)/i, ''));
  if (path.isAbsolute(w) || /^[a-zA-Z]:/.test(w) || /^\\\\/.test(w)) return IS_WIN || w.startsWith('/') ? path.resolve(w) : `/outside/${w}`;
  if (/(^|[\\/])\.\.([\\/]|$)/.test(w)) return path.resolve(cwd, w.replace(/\\/g, '/'));
  return null;
}

function withoutRoot(text, root) {
  let out = text;
  for (const form of new Set([root, root.replace(/\\/g, '/'), root.replace(/\\/g, '\\\\'), root.replace(/^([A-Za-z]):\\/, '/$1/').replace(/\\/g, '/')])) {
    const safe = form.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    out = out.replace(new RegExp(safe, IS_WIN ? 'gi' : 'g'), '.');
  }
  return out;
}

const INLINE_RISK = /child_process|https?:|\bfetch\s*\(|socket|\brm(Sync)?\b|unlink|rmdir|urllib|requests|subprocess|os\.system|shutil|exec\(|spawn|eval\(/;
const LOCAL_URL = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:(\d+))?(\/|$)/i;

export function checkCommand(line, ctx) {
  const text = String(line || '').trim();
  if (!text) return allow();
  // the work copy itself may live under AppData, so its own path is taken out before looking for private places
  const scrub = withoutRoot(text, ctx.root);
  if (SECRET_PLACES.test(scrub) || withoutRoot(scrub, DATA) !== scrub) return deny('This touches a place that holds sign-ins or private data.');
  const split = splitCommand(text);
  if (!split) return ask('The command has an open quote, so it could not be read safely.');
  const allowed = new Set(ctx.allowPrograms || []);
  const reasons = [];
  if (split.sub) reasons.push('It runs a command inside another command.');
  for (const words of split.parts) {
    let w = [...words];
    while (w.length && /^[A-Za-z_]\w*=/.test(w[0])) w.shift();
    if (!w.length) continue;
    if (w[0].startsWith('\u0000')) { reasons.push('Its form is unusual.'); continue; }
    const name = programName(w[0]);
    if (NEVER.has(name)) return deny(`"${name}" changes the computer itself, so AI Hub never runs it.`);
    const args = w.slice(1).filter((x) => !x.startsWith('\u0000'));
    const nullDev = (x) => x === '/dev/null' || /^nul$/i.test(x);
    for (const a of w) {
      if (nullDev(a) || a.startsWith('\u0000')) continue;
      const p = asPath(a, ctx.root);
      if (p && !isInside(ctx.root, p)) reasons.push(`It points outside the work folder: ${a}`);
      if (/%\w+%|\$env:/i.test(a) && !p) reasons.push(`It uses a system variable: ${a}`);
      const url = a.match(/https?:\/\/\S+/i)?.[0];
      if (url) {
        const local = url.match(LOCAL_URL);
        if (!local) reasons.push(`It goes to the internet: ${url}`);
        else if (Number(local[3]) === PORT) return deny('The AI Hub dashboard is only for the boss.');
      }
    }
    if (allowed.has(name)) continue;
    if (!FREE.has(name) && !w[0].match(/^\.[\\/]/)) { reasons.push(`"${name}" is not on the list of everyday programs.`); continue; }
    const first = args.find((a) => !a.startsWith('-')) || '';
    if (['node', 'python', 'python3', 'py', 'php', 'ruby'].includes(name)) {
      const i = args.findIndex((a) => /^(-e|-c|-r|-p|--eval|--print)$/.test(a));
      if (i >= 0 && INLINE_RISK.test(args.slice(i).join(' '))) reasons.push('It runs code that could reach the internet or remove files.');
      if (args.includes('-m') && /^(pip|http\.server|smtplib|ensurepip)$/.test(args[args.indexOf('-m') + 1] || '') && args[args.indexOf('-m') + 1] !== 'http.server') reasons.push('It installs software.');
    }
    if (['npm', 'pnpm', 'yarn', 'bun'].includes(name)) {
      if (['install', 'i', 'add', 'ci', 'update', 'up', 'upgrade', 'exec', 'dlx', 'x', 'create', 'init', 'link'].includes(first) || (name === 'yarn' && !first)) reasons.push('It installs software from the internet.');
      else if (['publish', 'login', 'adduser', 'token', 'owner', 'access', 'deprecate', 'unpublish', 'config', 'set'].includes(first)) reasons.push('It changes or publishes something outside the folder.');
    }
    if (['pip', 'pip3', 'composer'].includes(name) && /^(install|require|update|global|uninstall|download)$/.test(first)) reasons.push('It installs software from the internet.');
    if (name === 'cargo' && /^(install|publish|login)$/.test(first)) reasons.push('It installs or publishes software.');
    if (name === 'go' && /^(install|get)$/.test(first)) reasons.push('It installs software from the internet.');
    if (name === 'dotnet' && /^(tool|nuget|add|workload)$/.test(first)) reasons.push('It installs software from the internet.');
    if (name === 'git' && !/^(status|diff|log|show|init|add|commit|branch|checkout|switch|restore|stash|merge|rev-parse|ls-files|blame|tag|mv|rm)$/.test(first)) reasons.push(`"git ${first}" can reach outside the folder.`);
    if (name === 'find' && args.some((a) => /^-(exec|execdir|ok|delete|fprint)/.test(a))) reasons.push('It runs or deletes what it finds.');
    if (name === 'curl' && !args.some((a) => LOCAL_URL.test(a))) reasons.push('It goes to the internet.');
  }
  return reasons.length ? { ...ask([...new Set(reasons)].join(' ')), programs: split.parts.map((p) => programName(p[0])) } : allow();
}

const LOOK = new Set(['Read', 'Glob', 'Grep', 'LS', 'NotebookRead']);
const WRITE = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit']);

/**
 * ctx: { root, canRun, canWeb, canWrite, allowPrograms }
 */
export function checkTool(name, input = {}, ctx) {
  if (LOOK.has(name) || WRITE.has(name)) {
    if (WRITE.has(name) && !ctx.canWrite) return deny('This step is only for looking.');
    const p = input.file_path || input.notebook_path || input.path;
    if (!p) return LOOK.has(name) ? allow() : deny('No file was named.');
    const full = path.resolve(ctx.root, p);
    if (!isInside(ctx.root, full)) return deny(`Outside the folder the boss gave: ${p}`);
    if (SECRET_PLACES.test(path.relative(ctx.root, full))) return deny('This file holds sign-ins or keys.');
    return allow();
  }
  if (name === 'Bash' || name === 'PowerShell') {
    if (!ctx.canRun) return deny('This member has no permission to run commands.');
    return checkCommand(input.command, ctx);
  }
  if (name === 'WebSearch') return ctx.canWeb ? allow() : deny('This member has no permission to use the internet.');
  if (name === 'WebFetch') {
    if (!ctx.canWeb) return deny('This member has no permission to use the internet.');
    let u;
    try { u = new URL(input.url); } catch { return deny('Not a web address.'); }
    if (!/^https?:$/.test(u.protocol)) return deny('Only web pages can be opened.');
    // a long query could carry the boss's data out
    if (u.search.length > 120 || u.username || u.href.length > 400) return ask(`It opens a long address: ${u.href}`);
    return allow();
  }
  if (['TodoWrite', 'TaskCreate', 'TaskUpdate', 'TaskList', 'TaskGet', 'BashOutput', 'KillShell', 'TaskOutput', 'TaskStop', 'ToolSearch'].includes(name)) return allow();
  return deny(`"${name}" is not one of the tools AI Hub gives out.`);
}

// ---- the built-in browser ----

// People, mail and money: only the boss uses these, by hand.
const HANDS_OFF = [/(^|\.)facebook\.com$/, /(^|\.)fb\.com$/, /(^|\.)messenger\.com$/, /(^|\.)instagram\.com$/, /(^|\.)whatsapp\.com$/, /(^|\.)threads\.(net|com)$/,
  /(^|\.)linkedin\.com$/, /(^|\.)(x|twitter)\.com$/, /(^|\.)tiktok\.com$/, /^mail\./, /^(accounts|myaccount|pay|mail)\.google\.com$/, /(^|\.)outlook\.(com|live\.com)$/, /^login\.(live|microsoftonline)\.com$/,
  /(^|\.)paypal\.com$/, /(^|\.)stripe\.com$/, /(^|\.)bkash\.com$/, /(^|\.)nagad\.com\.bd$/, /(^|\.)rocket\.com\.bd$/, /(^|\.)sslcommerz\.com$/, /(^|[.-])bank([.-]|$)/, /bank\.(com|net)(\.bd)?$/, /(^|\.)binance\.com$/,
  /^(claude\.ai|chatgpt\.com|gemini\.google\.com)$/];

export function checkSite(address, ctx) {
  let u;
  try { u = new URL(address); } catch { return deny('Not a web address.'); }
  if (!/^https?:$/.test(u.protocol)) return deny('Only web pages can be opened.');
  const host = u.hostname.toLowerCase();
  if (isLocal(host) && Number(u.port) === PORT) return deny('The AI Hub dashboard is only for the boss.');
  if (HANDS_OFF.some((r) => r.test(host))) return deny(`${host} is for the boss only. AI hands stay off social media, mail, sign-in and money sites.`);
  if (isLocal(host)) return allow();
  if (ctx.openWeb) return allow();
  if ((ctx.sites || []).some((s) => sameSite(s, host))) return allow();
  return ask(`It wants to open a site that is not part of this work: ${host}`);
}

export const isLocal = (host) => host === 'localhost' || host === '127.0.0.1' || host === '[::1]' || host.endsWith('.localhost');
export const sameSite = (a, b) => a === b || b.endsWith(`.${a}`) || a.endsWith(`.${b}`) || a.replace(/^www\./, '') === b.replace(/^www\./, '');

const RISKY_WORDS = /\b(pay|buy|purchase|order|checkout|donate|subscribe|delete|remove|send|post|publish|transfer|withdraw|confirm|deactivate|unsubscribe|sign ?up|register|create account|i agree|accept)\b|পেমেন্ট|পরিশোধ|কিনুন|কিনি|অর্ডার|মুছ|ডিলিট|বাতিল|পাঠান|পাঠাও|পোস্ট|নিশ্চিত|নিবন্ধন|রেজিস্ট্রেশন|রাজি|সম্মত/i;

/** A press in the browser. On the boss's own computer (localhost) the testers may press anything. */
export function checkPress({ host, label, isSubmit }, ctx) {
  if (isLocal(host)) return allow();
  if (RISKY_WORDS.test(label || '')) return ask(`It wants to press "${label}" on ${host}.`);
  if (isSubmit && !ctx.forms) return ask(`It wants to send a form on ${host} ("${label}").`);
  return allow();
}
