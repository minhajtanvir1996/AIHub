// The real Muse Code, asked through AI Hub's own adapter. Its built-in "echo" answers in place of a model, so no account is used.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.AIHUB_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'aihub-echo-'));
const { default: muse } = await import('../../server/engines/muse.js');
const bin = path.join(process.env.LOCALAPPDATA, 'Programs', 'muse', 'muse.cmd'), dir = process.env.AIHUB_DATA;
assert.equal(await muse.signedIn(bin), false);
const job = { bin, cwd: dir, prompt: 'একটা লাইন', runDir: dir, signal: new AbortController().signal, clock: { paused: false }, onEvent: () => {} };
const no = await muse.run(job);
assert.equal(no.ok, false); assert.match(no.error, /missing meta credentials/);
const r = await muse.run({ ...job, extra: ['--provider', 'echo'] });
assert.ok(r.ok, r.error); assert.match(r.text, /^echo: একটা লাইন/);
const { askOnce } = await import('../../server/engines/proc.js');
console.log('muse sandbox:', (await askOnce(bin, ['sandbox', 'windows', 'check'])).out.trim().slice(0, 1500));
console.log('ok: the real Muse answers through AI Hub');
process.exit(0);
