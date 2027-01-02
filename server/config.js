// Paths, limits and defaults used everywhere.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const VERSION = '0.4.0';
export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const WEB = path.join(ROOT, 'web');
export const IS_WIN = process.platform === 'win32';
// a newer PowerShell leaves its own list here, and then the one of Windows, which the makers' installers use, can't find its parts
if (IS_WIN) for (const k of Object.keys(process.env)) if (k.toUpperCase() === 'PSMODULEPATH') delete process.env[k];

function defaultDataDir() {
  if (process.env.AIHUB_DATA) return path.resolve(process.env.AIHUB_DATA);
  if (IS_WIN) return path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'AIHub');
  return path.join(os.homedir(), '.aihub');
}

export const DATA = defaultDataDir();
export const DIRS = {
  work: path.join(DATA, 'work'),       // separate copies, one per task
  backups: path.join(DATA, 'backups'), // files as they were before each change
  runs: path.join(DATA, 'runs'),       // short-lived files for one AI run
  shots: path.join(DATA, 'shots'),     // browser pictures
  browser: path.join(DATA, 'browser'), // sign-ins of the built-in browser
};
for (const d of [DATA, ...Object.values(DIRS)]) fs.mkdirSync(d, { recursive: true });

// Folders AI Hub makes for groups that were not given one.
export const OFFICE_DIR = process.env.AIHUB_OFFICE
  ? path.resolve(process.env.AIHUB_OFFICE)
  : path.join(os.homedir(), 'Documents', 'AI Hub');

// Started by the installed Windows program (installer/AIHub.cs), which shows the window and can open others.
export const IN_APP = process.env.AIHUB_APP === '1';

export const PORT = Number(process.env.AIHUB_PORT || 4321);

export const DEFAULT_SETTINGS = {
  id: 'main',
  lang: 'bn',
  chatLang: 'bn',
  theme: 'light',
  maxParallel: 3,        // AIs working at the same moment
  runMinutes: 60,        // hard end of one run
  idleMinutes: 12,       // a run that shows nothing new for this long is ended
  useApiKeys: false,     // keep API keys in the environment away from the AI tools, so nothing is billed by surprise
};

export const DEFAULT_GROUP_RULES = {
  discuss: true,         // members answer the plan once before work starts
  approvePlan: true,     // you press OK on the plan
  maxReturns: 3,         // times a piece of work may come back from the check
  maxRuns: 40,           // AI runs in one job before you are asked
  showEnv: false,        // let AIs see .env files
  formsOnTestSite: false // testers may submit forms on the test site without asking
};
