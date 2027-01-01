// Takes the README pictures from the real program, running with the demo AI.
// Usage: node scripts/take-pictures.js en|bn   (AIHUB_CHROME names a browser if Chrome or Edge is not found)
import path from 'node:path';
import { chromium } from 'playwright-core';
import { startHub, tmp } from '../test/helpers.js';

const lang = process.argv[2] === 'bn' ? 'bn' : 'en';
const L = (bn, en) => (lang === 'bn' ? bn : en);
const out = (name) => path.resolve(import.meta.dirname, '..', 'docs', lang, `${name}.png`);
const hub = await startHub({ env: { AIHUB_DEMO_FAST: '' } });
await hub.post('settings', { lang, chatLang: lang });
const browser = await chromium.launch(process.env.AIHUB_CHROME ? { executablePath: process.env.AIHUB_CHROME, args: (process.env.AIHUB_CHROME_ARGS || '').split(' ').filter(Boolean) } : { channel: 'chrome' });
const ctx = await browser.newContext({ viewport: { width: 1360, height: 850 } });
const [name, value] = hub.cookie.split('=');
await ctx.addCookies([{ name, value, url: hub.base }]);
const page = await ctx.newPage();
const shoot = async (hash, file) => { await page.goto(`${hub.base}/#/${hash}`); await page.waitForTimeout(700); await page.mouse.move(0, 0); await page.screenshot({ path: out(file) }); };

const web = await hub.group({ name: L('ওয়েবসাইট টিম', 'Website team'), purpose: '', folder: tmp('site'), demo: true, memberIds: ['tuli', 'rup', 'bhit', 'prohori', 'nirikh'] });
const ads = await hub.group({ name: L('মার্কেটিং টিম', 'Marketing team'), purpose: '', folder: tmp('ads'), demo: true, memberIds: ['sondhan', 'kolom', 'chithi', 'chhobi', 'hishab'] });
await hub.post(`groups/${web.id}/say`, { text: L('একটা ছোট দোকানের ওয়েবসাইট বানাও, ফোনে সুন্দর দেখাতে হবে।', 'Build a website for a small shop. It must look good on a phone.') });
await hub.post(`groups/${ads.id}/say`, { text: L('একটা নমুনা পোস্ট লেখো।', 'Write a sample post.') });
const job = await hub.until((s) => s.jobs.find((j) => j.groupId === web.id && j.status === 'plan_ready'));
const job2 = await hub.until((s) => s.jobs.find((j) => j.groupId === ads.id && j.status === 'plan_ready'));
await shoot(`group/${web.id}`, 'chat-plan');
for (const j of [job, job2]) await hub.post(`jobs/${j.id}/approve`);
await hub.until((s) => ['tuli', 'kolom'].every((m) => s.runs.some((r) => r.status === 'running' && r.act && r.memberId === m)));
await shoot('', 'today');
await hub.until((s) => s.tasks.find((t) => t.key === 't2' && t.jobId === job.id)?.status === 'checking');
await shoot(`group/${web.id}/board`, 'board');
await hub.until((s) => s.jobs.every((j) => j.status === 'done'), 'the end', 50000);
await shoot('tests', 'tests');
await shoot('people', 'members');
await browser.close();
await hub.stop();
