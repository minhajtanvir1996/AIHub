// Opens things on the boss's own screen: the browser, or a visible window of a maker's own tool.
// The installed program does it itself. What it opens does not belong to AI Hub, so closing AI Hub never closes it.
import { spawn } from 'node:child_process';
import { IN_APP, IS_WIN } from './config.js';
import { cleanEnv, commandFor, killTree, start } from './engines/proc.js';

/** One line for the program that started us. Everything else on stdout is for people. */
export const tellApp = (o) => { if (IN_APP) process.stdout.write(`@aihub ${JSON.stringify(o)}\n`); };

export function openInBrowser(address) {
  if (process.env.AIHUB_HEADLESS) return undefined; // the tests
  if (IN_APP) return tellApp({ do: 'browse', url: address });
  const [c, a] = IS_WIN ? ['cmd', ['/c', 'start', '', address]] : process.platform === 'darwin' ? ['open', [address]] : ['xdg-open', [address]];
  spawn(c, a, { detached: true, stdio: 'ignore', windowsHide: true }).on('error', () => {}).unref();
  return undefined;
}

/** A window that stays open, running one fixed command line that nobody but AI Hub's own code has written. */
export function openWindow(commandLine) {
  if (!IS_WIN) return false;
  if (IN_APP) tellApp({ do: 'window', line: commandLine });
  else spawn('cmd.exe', ['/d', '/s', '/c', `"start "AI Hub" ${commandLine}"`], { windowsVerbatimArguments: true, detached: true, stdio: 'ignore' }).on('error', () => {}).unref();
  return true;
}

/**
 * A maker's own sign-in, without a window. It opens the boss's browser itself, and that browser must not end together with AI Hub.
 * So the installed program starts it outside its own circle and passes on what it prints.
 */
const outside = new Map();
let last = 0;
export function runOutside(bin, args, onText) {
  if (!IN_APP || !IS_WIN) {
    const child = start(bin, args);
    child.stdin.on('error', () => {});
    for (const s of [child.stdout, child.stderr]) { s.setEncoding('utf8'); s.on('data', onText); }
    // the browser may keep its lines open, so the end of the tool itself counts
    const done = new Promise((ok) => { child.on('error', (e) => { onText(e.message); ok(-1); }); child.on('exit', (code) => setTimeout(() => ok(code ?? -1), 300)); });
    return { done, end: () => killTree(child) };
  }
  const id = String(++last), c = commandFor(bin, args), env = cleanEnv();
  const line = c.opts.windowsVerbatimArguments ? c.args.join(' ') : c.args.map((a) => (/^[\w./:=\\-]+$/.test(a) ? a : `"${a}"`)).join(' ');
  const done = new Promise((ok) => outside.set(id, { onText, ok }));
  tellApp({ do: 'start', id, file: c.file, line, path: env[Object.keys(env).find((k) => k.toUpperCase() === 'PATH')] });
  return { done, end: () => tellApp({ do: 'end', id }) };
}
/** "out 3 <base64>" and "over 3 0" from the installed program. */
export function heard(words) {
  const [what, id, rest] = words, o = outside.get(id);
  if (!o) return;
  if (what === 'out') o.onText(`${Buffer.from(rest || '', 'base64').toString('utf8')}\n`);
  if (what === 'over') { outside.delete(id); o.ok(Number(rest)); }
}
