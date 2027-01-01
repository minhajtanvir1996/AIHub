// Opens things on the boss's own screen: the browser, or a visible window of a maker's own tool.
// The installed program does it itself. What it opens does not belong to AI Hub, so closing AI Hub never closes it.
import { spawn } from 'node:child_process';
import { IN_APP, IS_WIN } from './config.js';

/** One line for the program that started us. Everything else on stdout is for people. */
export const tellApp = (o) => { if (IN_APP) process.stdout.write(`@aihub ${JSON.stringify(o)}\n`); };

export function openInBrowser(address) {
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
