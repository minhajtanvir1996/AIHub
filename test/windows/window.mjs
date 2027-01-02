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
  // The one button of every AI, with the makers' real installers and real sign-ins, up to where a person has to sign in. No account is used.
  async makers() {
    await page.evaluate(() => { location.hash = '#/ai'; });
    const look = (x) => JSON.stringify({ state: x.state, version: x.version, step: x.setup?.step, where: x.setup?.where, kind: x.setup?.kind, raw: x.setup?.raw, link: x.setup?.link?.slice(0, 60) });
    const bad = [];
    for (const [id, maker, account] of [['gemini', 'Google', 'Google'], ['codex', 'OpenAI', 'ChatGPT'], ['claude', 'Anthropic', 'Claude'], ['muse', 'Meta', 'Meta']]) {
      const card = page.locator('.engine', { hasText: maker }), now = async () => (await state()).engines.find((x) => x.id === id);
      console.log(`${id} before: ${look(await now())}`);
      const t0 = Date.now();
      await card.getByRole('button', { name: `${account} অ্যাকাউন্ট দিয়ে সাইন ইন` }).click();
      let e;
      for (let i = 0; i < 1000; i++) { e = await now(); if (['sign', 'failed', 'test'].includes(e.setup?.step) || !e.setup) break; await new Promise((r) => setTimeout(r, 300)); }
      console.log(`${id} after ${Math.round((Date.now() - t0) / 1000)} s: ${look(e)}`);
      await new Promise((r) => setTimeout(r, 12000));
      e = await now();
      console.log(`${id} 12 s later: ${look(e)}`);
      if (picture) await page.screenshot({ path: picture.replace('.png', `-${id}.png`) });
      if (e.setup?.step !== 'sign') { bad.push(id); continue; }
      await card.getByRole('button', { name: 'থাক' }).click();
      e = await until((s) => s.engines.find((x) => x.id === id && !x.setup), `the cancel of ${id}`);
      if (e.state !== 'signed_out') bad.push(`${id}: ${e.state}`);
    }
    assert.deepEqual(bad, []);
  },
  // stays at the sign-in, with the browser open
  async signing() {
    await page.evaluate(() => { location.hash = '#/ai'; });
    await page.locator('.engine', { hasText: 'Google' }).getByRole('button', { name: 'Google অ্যাকাউন্ট দিয়ে সাইন ইন' }).click();
    await until((s) => s.engines.find((x) => x.id === 'gemini' && x.setup?.step === 'sign' && x.setup.link), 'the sign-in of Gemini');
    await new Promise((r) => setTimeout(r, 6000));
  },
  async go() { await page.evaluate((h) => { location.hash = h; }, process.env.HASH); },
};
await steps[step]();
if (picture) { await page.waitForTimeout(800); await page.screenshot({ path: picture }); }
console.log(`ok: ${step}`);
process.exit(0);
