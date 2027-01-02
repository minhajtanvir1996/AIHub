// Takes the README pictures from the real program, running with the demo AI.
// Usage: node scripts/take-pictures.js en|bn   (AIHUB_CHROME names a browser if Chrome or Edge is not found)
import path from 'node:path';
import { chromium } from 'playwright-core';
import { startHub, tmp } from '../test/helpers.js';
import { fakeMakers } from '../test/makers.js';

const lang = process.argv[2] === 'bn' ? 'bn' : 'en';
const L = (bn, en) => (lang === 'bn' ? bn : en);
const out = (name) => path.resolve(import.meta.dirname, '..', 'docs', lang, `${name}.png`);
// stand-ins for the makers' tools: two are ready, one waits for its sign-in, one is not there yet
const makers = fakeMakers();
for (const id of ['gemini', 'codex']) { makers.place(id); makers.put(id, 'signed'); }
makers.place('muse');
const hub = await startHub({ env: { ...makers.env, AIHUB_DEMO_FAST: '' } });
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
await hub.until((s) => ['tuli', 'kolom'].every((m) => s.runs.some((r) => r.status === 'running' && r.act && hub.role(s, r.memberId) === m)));
await shoot('', 'today');
await hub.until((s) => s.tasks.find((t) => t.key === 't2' && t.jobId === job.id)?.status === 'checking');
await shoot(`group/${web.id}/board`, 'board');
await hub.until((s) => s.jobs.every((j) => j.status === 'done'), 'the end', 50000);
await shoot('tests', 'tests');
await shoot('people', 'members');
for (const id of ['gemini', 'codex']) await hub.post(`engines/${id}/try`);
await hub.post('engines/muse/connect', { seen: true });
await hub.until((s) => s.engines.find((e) => e.id === 'muse').setup?.link);
await shoot('ai', 'ai');
await hub.post('engines/muse/cancel');

// the boss's own team, with one member opened
const own = (name, title, about, more) => ({ key: title, name, title, about, skills: '', engine: 'gemini', can: {}, ...more });
const shop = (await hub.post('groups', { name: L('শাড়ির দোকান', 'Saree shop'), purpose: L('দোকানের সাইট আর অনলাইন বিক্রি', 'The shop site and selling online'), folder: tmp('shop'), demo: false, managerId: 'a', deputyId: 'b', members: [
  own(L('রাফি', 'Rafi'), L('দোকানের প্রধান', 'Head of the shop'), L('আমার কথা শুনে সবার কাজ ভাগ করে, শেষে এক পাতার রিপোর্ট দেয়।', 'Listens to me, splits the work and ends with one page of report.'), { key: 'a', avatar: 'bhit' }),
  own(L('মিতু', 'Mitu'), L('পণ্যের লেখা', 'Product texts'), L('প্রতিটা শাড়ির নাম, বিবরণ আর দামের লেখা।', 'The name, text and price line of every saree.'), { key: 'b', avatar: 'kolom', engine: 'gemini', backup: 'codex', extra: L('ছোট বাক্যে লিখবে। ইংরেজি শব্দ কম। দাম কখনো নিজে থেকে বদলাবে না।', 'Short sentences. Few foreign words. Never change a price on its own.') }),
  own(L('আরিফ', 'Arif'), L('সাইট বানানো', 'Builds the site'), L('দোকানের পাতা, কার্ট আর অর্ডার ফর্ম।', 'The shop pages, the cart and the order form.'), { key: 'c', avatar: 'rup', engine: 'codex', can: { run: true } }),
  own(L('আরিফ ২', 'Arif 2'), L('ফোনের চেহারা', 'Phone layout'), L('সব পাতা ছোট ফোনে ঠিকমতো দেখায় কি না।', 'Makes every page right on a small phone.'), { key: 'd', avatar: 'chhobi', engine: 'codex', can: { run: true } }),
  own(L('নীলা', 'Nila'), L('টেস্টার', 'Tester'), L('ক্রেতার মতো অর্ডার দিয়ে দেখে, ভুল ছবিসহ লেখে।', 'Orders like a customer and writes down what is wrong, with pictures.'), { key: 'e', avatar: 'nirikh', engine: 'codex', can: { run: true, browser: true } }),
] })).data;
await page.setViewportSize({ width: 1360, height: 1180 });
await page.goto(`${hub.base}/#/group/${shop.id}/team`);
await page.locator('.member-card .more').nth(1).click();
await page.waitForTimeout(600);
await page.screenshot({ path: out('own-team') });
await browser.close();
await hub.stop();
