// Stand-ins for the makers' tools, for testing the way from "not there" to "ready". Started as: fake-maker.js <tool> <folder> <arguments>
// The folder holds what the tool remembers: version, signed (the sign-in), allow (the person pressed "allow" in the browser), refuse.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const [tool, dir, ...args] = process.argv.slice(2);
const has = (f) => fs.existsSync(path.join(dir, f)), put = (f, t = 'x') => fs.writeFileSync(path.join(dir, f), t);
const read = (f, or) => (has(f) ? fs.readFileSync(path.join(dir, f), 'utf8') : or);
const say = (s) => process.stdout.write(`${s}\n`), no = (s, code = 1) => { process.stderr.write(`${s}\n`); process.exitCode = code; };
const version = read('version', '9.9.9'), old = tool === 'agy' && version === '1.0.6';
put('calls', `${read('calls', '')}${tool} ${args.join(' ').slice(0, 60)}\n`);

const HELP = { claude: '--restricted --permission-prompts', agy: old ? '' : '  --input-format  Input format\n  --output-format  Output format\nAvailable subcommands:\n  login           Sign in to your account', codex: 'codex', muse: 'muse' };
const LINK = { claude: 'https://claude.ai/oauth/authorize?redirect_uri=https%3A%2F%2Fplatform.claude.com%2Fcode', codex: 'https://auth.openai.com/oauth/authorize?redirect_uri=http%3A%2F%2Flocalhost%3A1455%2Fauth', agy: 'https://accounts.google.com/o/oauth2/auth?redirect_uri=http%3A%2F%2Flocalhost%3A51111%2Fauth%2Fcallback', muse: 'https://auth.meta.com/oauth/device/?code=QTPG-CBKK' };

async function signIn() {
  // like a real browser it lives on and keeps the lines of the tool open
  spawn(process.execPath, ['-e', 'setTimeout(() => {}, 20000)'], { stdio: 'inherit', detached: true }).unref();
  if (tool === 'muse') say(`Open this page to sign in:\n  ${LINK.muse}\nconfirm this code matches:\n  QTPG-CBKK\n\nWaiting for approval…`);
  else say(`Opening your browser to sign in...\nIf it does not open, visit:\n\n  ${LINK[tool]}\n`);
  for (let i = 0; i < 300 && !has('allow'); i++) await new Promise((r) => setTimeout(r, 50));
  if (!has('allow')) return no('login timed out');
  put('signed'); fs.rmSync(path.join(dir, 'refuse'), { force: true });
  if (tool === 'muse') { fs.mkdirSync(path.dirname(process.env.MUSE_AUTH_PATH), { recursive: true }); fs.writeFileSync(process.env.MUSE_AUTH_PATH, '{"meta":{}}'); }
  return say('Signed in.');
}

const a = args.join(' ');
if (args[0] === '--version') say(version);
else if (args[0] === '--help') say(HELP[tool]);
else if (old && args[0] === 'update') { if (has('no-update')) no('Error: update failed'); else { put('version', '1.6.7'); say('Updated to 1.6.7'); } }
else if (old) no('flags provided but not defined: -input-format\nUsage of agy.exe:\n  --add-dir  Add a directory to the workspace (repeatable) (default [])', 2);
else if (a === 'auth status') say(JSON.stringify({ loggedIn: has('signed') }));
else if (a === 'login status') { if (has('signed')) say('Logged in using ChatGPT'); else no('Not logged in'); }
else if (a === 'usage') { if (has('signed')) say('Plan: 90% left'); else no('muse usage: not logged in: run `muse login` first'); }
else if (a === 'login --status') { if (has('signed')) say('Signed in'); else no("Error: not signed in; run 'agy login' to sign in"); }
else if (a === 'login' || a === 'auth login') { await signIn(); process.exit(); }
else {
  if (tool !== 'muse') fs.readFileSync(0);
  const why = has('refuse') ? '401 Unauthorized: your sign-in has expired' : has('limit') ? 'You have hit your usage limit' : !has('signed') ? { muse: 'missing meta credentials: run `muse login` or set META_API_KEY' }[tool] || 'Not logged in' : '';
  const print = (o) => say(JSON.stringify(o));
  if (why && ['agy', 'muse'].includes(tool)) no(why);
  else if (tool === 'claude') print({ type: 'result', is_error: !!why, result: why || 'ready', usage: {} });
  else if (tool === 'codex') { if (why) print({ type: 'turn.failed', error: { message: why } }); else { print({ type: 'item.completed', item: { type: 'agent_message', text: 'ready' } }); print({ type: 'turn.completed', usage: {} }); } }
  else if (tool === 'agy') print({ event: 'result', result: { status: 'SUCCESS', response: 'ready\n', usage: {} } });
  else { print({ payload_type: 'run.usage', payload: { models: [{ input_tokens: 9, cached_tokens: 2, output_tokens: 3, reasoning_tokens: 1 }] } }); print({ payload_type: 'run.terminal.completed', payload: { kind: 'run_terminal', terminal: 'completed', text: 'ready\r\n', reason: null } }); }
}
