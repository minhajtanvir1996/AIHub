// Makes real data with an older AI Hub: node old-data.mjs <folder of the old version> <folder for the group>
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import fs from 'node:fs';

const [old, folder] = process.argv.slice(2);
fs.mkdirSync(folder, { recursive: true });
const { startHub } = await import(pathToFileURL(path.join(old, 'test', 'helpers.js')));
const hub = await startHub({ data: path.join(process.env.LOCALAPPDATA, 'AIHub'), env: { AIHUB_DEMO_FAST: '' } });
const g = await hub.group({ name: 'পুরোনো গ্রুপ', purpose: 'made with 0.2.0', folder, demo: true, memberIds: ['tuli', 'rup', 'prohori'], rules: { discuss: false } });
await hub.post(`groups/${g.id}/say`, { text: 'একটা ছোট সাইট বানাও' });
await hub.until((s) => s.jobs.find((j) => j.status === 'plan_ready'));
await hub.stop();
console.log('data of', JSON.parse(fs.readFileSync(path.join(old, 'package.json'))).version, 'is ready');
