// Looks into the window of the installed AI Hub and works in it: node window.mjs <step> [picture]
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const [step, picture] = process.argv.slice(2);
let browser, why;
for (let i = 0; i < 20 && !browser; i++) { try { browser = await chromium.connectOverCDP('http://127.0.0.1:9333', { timeout: 15000 }); } catch (e) { why = e; await new Promise((r) => setTimeout(r, 1000)); } }
if (!browser) { try { console.log(await (await fetch('http://127.0.0.1:9333/json/version')).text(), await (await fetch('http://127.0.0.1:9333/json/list')).text()); } catch (e) { console.log(String(e.cause || e)); } throw why; }
let page;
for (let i = 0; i < 80 && !page; i++) { page = browser.contexts().flatMap((c) => c.pages()).find((p) => p.url().startsWith('http://127.0.0.1:4321')); if (!page) await new Promise((r) => setTimeout(r, 250)); }
assert.ok(page, 'the page did not open');
page.setDefaultTimeout(30000);
const state = () => page.evaluate(() => fetch('/api/state').then((r) => r.json()));
const post = (url, body = {}) => page.evaluate(([u, b]) => fetch(`/api/${u}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) }).then((r) => r.json()), [url, body]);
const until = async (test, what) => { for (let i = 0; i < 300; i++) { const v = test(await state()); if (v) return v; await new Promise((r) => setTimeout(r, 300)); } throw new Error(`waited too long for ${what}`); };
await page.locator('.side').waitFor();

const steps = {
  // the group of 0.2.0 is there, and its waiting job goes on to the end
  async old() {
    const s = await state();
    assert.equal(s.version, process.env.VERSION);
    assert.equal(s.app, true);
    assert.equal(s.groups[0].name, 'পুরোনো গ্রুপ');
    assert.ok(s.messages.length > 1);
    await page.getByRole('link', { name: 'পুরোনো গ্রুপ' }).first().click();
    const job = s.jobs[0];
    assert.equal(job.status, 'plan_ready');
    await post(`jobs/${job.id}/approve`);
    await until((x) => x.jobs.find((j) => j.id === job.id).status === 'done', 'the old job');
  },
  async same() { const s = await state(); assert.equal(s.groups[0].name, 'পুরোনো গ্রুপ'); assert.equal(s.jobs.filter((j) => j.status === 'done').length, 1); },
  async demo() {
    const g = await post('groups', { name: 'ওয়েবসাইট টিম', purpose: '', folder: process.env.GROUP, demo: true, managerId: 'disha', memberIds: ['tuli', 'rup', 'bhit', 'prohori', 'nirikh'], rules: { discuss: false, approvePlan: false } });
    await post(`groups/${g.id}/say`, { text: 'একটা ছোট দোকানের সাইট বানাও' });
    await until((s) => s.runs.some((r) => r.groupId === g.id && r.status === 'running' && r.kind === 'work'), 'work');
  },
  // the button on the page "AI connections", with the maker's real installer (no account is used)
  async install() {
    await page.evaluate(() => { location.hash = '#/ai'; });
    const card = page.locator('.engine', { hasText: 'Anthropic' });
    await card.getByRole('button', { name: 'দেখি কী ইনস্টল হবে' }).click();
    await page.getByText('irm https://claude.ai/install.ps1 | iex').waitFor();
    await page.getByRole('button', { name: 'হ্যাঁ, ইনস্টল করো' }).click();
    const e = await until((s) => s.engines.find((x) => x.id === 'claude' && x.state !== 'missing'), 'Claude Code');
    console.log('found Claude Code', e.version, e.state);
    await card.getByText('আপনার অ্যাকাউন্টে সাইন ইন').waitFor();
  },
  async go() { await page.evaluate((h) => { location.hash = h; }, process.env.HASH); },
};
await steps[step]();
if (picture) { await page.waitForTimeout(800); await page.screenshot({ path: picture }); }
console.log(`ok: ${step}`);
process.exit(0);
