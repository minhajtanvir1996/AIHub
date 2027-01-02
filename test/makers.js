// Puts stand-ins for the makers' tools into a folder of their own (see fake-maker.js).
import fs from 'node:fs';
import path from 'node:path';
import { tmp } from './helpers.js';

const WIN = process.platform === 'win32', BIN = { claude: 'claude', codex: 'codex', gemini: 'agy', muse: 'muse' };
export function fakeMakers() {
  const root = tmp('makers'), maker = path.resolve(import.meta.dirname, 'fake-maker.js'), env = { MUSE_AUTH_PATH: path.join(root, 'muse-auth', 'auth.json') };
  const dir = (id) => path.join(root, `${id}-keeps`), bin = (id) => path.join(root, `${BIN[id]}${WIN ? '.cmd' : ''}`);
  const front = (id) => (WIN ? `@"${process.execPath}" "${maker}" ${BIN[id]} "${dir(id)}" %*\r\n` : `#!/bin/sh\nexec "${process.execPath}" "${maker}" ${BIN[id]} "${dir(id)}" "$@"\n`);
  const put = (id, f, t = 'x') => fs.writeFileSync(path.join(dir(id), f), t), drop = (id, f) => fs.rmSync(path.join(dir(id), f), { force: true });
  const installer = path.join(root, 'install.mjs');
  // the stand-in of a maker's installer: fails while there is a file "broken"
  fs.writeFileSync(installer, `import fs from 'node:fs';\nconst [dir, bin, text] = process.argv.slice(2);\nif (fs.existsSync(dir + '/broken')) { console.error('dial tcp: lookup example.test: no such host'); process.exit(1); }\nsetTimeout(() => { fs.writeFileSync(bin, Buffer.from(text, 'base64'), { mode: 0o755 }); console.log('installed'); }, 300);\n`);
  for (const id of Object.keys(BIN)) {
    fs.mkdirSync(dir(id));
    env[`AIHUB_${BIN[id].toUpperCase()}_BIN`] = bin(id);
    env[`AIHUB_TEST_INSTALL_${id.toUpperCase()}`] = `${WIN ? '& ' : ''}'${process.execPath}' '${installer}' '${dir(id)}' '${bin(id)}' ${Buffer.from(front(id)).toString('base64')}`;
  }
  return {
    root, env, put, drop,
    place(id, files = {}) { fs.writeFileSync(bin(id), front(id), { mode: 0o755 }); for (const [f, t] of Object.entries(files)) put(id, f, t); },
    allow: (id) => put(id, 'allow'), disallow: (id) => drop(id, 'allow'),
    breakInstall: (id) => put(id, 'broken'), mendInstall: (id) => drop(id, 'broken'),
    calls: (id) => { try { return fs.readFileSync(path.join(dir(id), 'calls'), 'utf8'); } catch { return ''; } },
  };
}
