// Every page and every button that a person can press, one after the other, on a real screen.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { hasBrowser, sleep, startHub, tmp } from './helpers.js';
import { fakeMakers } from './makers.js';

const skip = !hasBrowser() && 'no browser here';
async function screen(hub, lang = 'en') {
  const browser = await chromium.launch(process.env.AIHUB_CHROME ? { executablePath: process.env.AIHUB_CHROME, args: (process.env.AIHUB_CHROME_ARGS || '').split(' ').filter(Boolean) } : { channel: process.platform === 'win32' ? 'msedge' : 'chrome' });
  await hub.post('settings', { lang, chatLang: lang });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } }), [name, value] = hub.cookie.split('='), wrong = [];
  await ctx.addCookies([{ name, value, url: hub.base }]);
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => {});
  const page = await ctx.newPage();
  page.setDefaultTimeout(12000);
  page.on('pageerror', (e) => wrong.push(e.message));
  page.on('response', (r) => { if (r.status() >= 400 && !r.url().endsWith('favicon.ico')) wrong.push(`${r.status()} ${r.url()}`); });
  page.on('dialog', (d) => d.accept());
  const button = (t, where = page) => where.getByRole('button', { name: t, exact: true });
  const see = (t, where = page) => where.getByText(t).first().waitFor();
  return { browser, page, wrong, button, see, open: (h) => page.goto(`${hub.base}/#${h}`) };
}

test('a demo job and everything around it, button by button', { skip, timeout: 110000 }, async () => {
  const hub = await startHub(), s = await screen(hub), { page, button, see, open } = s;
  try {
    await open('/');
    await button('Open the first group').click();
    await page.locator('.team-pick button', { hasText: 'Website team' }).click();
    const folder = tmp('site');
    await page.getByLabel(/^Work folder/).fill(folder);
    await button('Browse').click(); await page.locator('.modal').nth(1).waitFor(); await page.keyboard.press('Escape'); await page.locator('.modal').nth(1).waitFor({ state: 'detached' });
    await page.getByLabel(/^Run with the demo AI/).check();
    await button('Open the group').click();
    await page.waitForURL(/#\/group\//);
    const id = page.url().match(/group\/(\w+)/)[1];
    await page.getByLabel('Message').fill('Make a small website'); await button('Send').click();
    await button('OK, start').click();
    await hub.until((x) => x.jobs[0]?.status === 'done', 'the end of the demo job', 70000);
    await see(/The demo job is finished/);

    for (const tab of ['Work board', 'Files and preview', 'Team and rules', 'Chat']) await page.locator('.tabs').getByText(tab, { exact: true }).click();
    await open(`/group/${id}/board`);
    await page.locator('.task').first().click(); await see('Done when'); await page.locator('.modal .runs button').first().click(); await see('What it was told'); await page.keyboard.press('Escape');
    await open(`/group/${id}/files`);
    await button("Show the folder's site").click(); await page.frameLocator('.frame iframe').getByText('A small page made by the demo AI').waitFor();
    await button('Phone').click(); await page.locator('.frame.phone').waitFor(); await button('Desktop').click();
    await page.locator('.file').first().click();
    assert.ok(fs.existsSync(path.join(folder, 'index.html')));
    await button('Undo').first().click(); await page.locator('.undone').first().waitFor();
    await button('Undo').first().click(); await page.locator('.undone').nth(1).waitFor();
    assert.deepEqual(fs.readdirSync(folder), [], 'undo takes back what the job wrote');
    await open('/tests'); await see('Open the first page'); await page.locator('.thumb').first().click(); await page.keyboard.press('Escape');

    await open(`/group/${id}/team`);
    await button('Save as a ready team').click(); await page.getByLabel('Name of the team').fill('My web team'); await button('Save').click(); await see('You find it when you open a new group.');
    await button('Copy this group').click(); await button('Open the group').click();
    await page.waitForURL((u) => /group\/group_\w+$/.test(u.hash) && !u.hash.includes(id));
    assert.equal((await hub.state()).groups.length, 2);
    await open('/');
    await button('New group').click(); await page.locator('.team-pick button', { hasText: 'My web team' }).click(); await page.keyboard.press('Escape');
    if (await page.locator('.modal').count()) await page.locator('.modal .x').first().click();
    await button('New group').click(); await page.locator('.forget').click(); await hub.until((x) => !x.savedTeams.length, 'the saved team to go'); await page.keyboard.press('Escape');

    const g = await hub.group({ name: 'Marketing', managerId: 'disha', memberIds: ['sondhan', 'kolom', 'hishab'], demo: true, rules: { approvePlan: false, discuss: false } });
    await hub.post(`groups/${g.id}/say`, { text: 'Write a post' });
    await hub.until((x) => x.drafts.length === 1 && x.jobs.every((j) => j.status === 'done'), 'a draft');
    await open('/drafts');
    await page.getByLabel('Text').fill('A better text'); await button('Save').click(); await hub.until((x) => x.drafts[0].body === 'A better text', 'the new text');
    await button('Copy text').click();
    await button('I sent it').click(); await page.getByLabel(/^Show sent/).check(); await see('You sent it');
    await hub.post(`groups/${g.id}/say`, { text: 'Another' }); await button('Drop').click(); await see('Dropped');

    await open(`/group/${g.id}/team`); await button('Close the group').click(); await hub.until((x) => !x.groups.some((y) => y.id === g.id), 'the group to close'); await page.waitForURL(/#\/$/);
    assert.equal((await hub.state()).groups.length, 2);

    await open('/people'); await page.locator('.person').first().click(); await button('Edit').click(); await page.getByLabel('Role').fill('Boss of all'); await button('Save').click(); await see('Boss of all');
    await open('/people'); await page.locator('.person.add').click(); await page.getByLabel('Name', { exact: true }).fill('Rafi'); await button('Save').click(); await see('Rafi'); await button('Edit').click(); await button('Remove member').click(); await page.waitForURL(/people$/);
    await open('/book'); await page.getByLabel('Company name').fill('Saree shop'); await button('Save').click(); await hub.until((x) => x.book.name === 'Saree shop', 'the book');
    await open('/journal'); await see('Group opened');
    await open('/browser'); await see('Each group has its own Chrome');
    await open('/permissions'); await see('Nothing waits for you');
    await open('/work'); await page.locator('.chip').nth(1).click();
    await open('/settings'); await page.getByLabel('Colours').selectOption('dark'); await hub.until((x) => x.settings.theme === 'dark', 'dark'); await page.getByLabel('Language on screen').selectOption('bn'); await see('রঙ'); await page.getByLabel('পর্দার ভাষা').selectOption('en');
    assert.deepEqual(s.wrong, []);
  } finally { await s.browser.close(); await hub.stop(); }
});

test('from no AI at all to a real group, only by pressing', { skip, timeout: 100000 }, async () => {
  const m = fakeMakers(); m.place('gemini', { version: '1.0.6' }); m.place('muse');
  const hub = await startHub({ env: m.env }), s = await screen(hub), { page, button, see, open } = s;
  try {
    const card = (name) => page.locator('.engine', { has: page.getByRole('heading', { name, exact: true }) });
    await open('/');
    await button('First sign in to an AI').click();
    await see('Needs an update', card('Gemini')); await see('Not signed in', card('Muse')); await see('Not set up', card('Claude'));
    await button('Sign in with your Claude account').click(); await see('Waiting for your sign-in', card('Claude')); await button('Cancel', card('Claude')).click(); await see('Not signed in', card('Claude'));
    m.breakInstall('codex'); await button('Sign in with your ChatGPT account').click(); await see('could not be reached', card('ChatGPT'));
    assert.equal(await card('ChatGPT').getByText('no such host').isVisible(), false, 'the raw words are folded away');
    await card('ChatGPT').getByText('Details').click(); await see('no such host', card('ChatGPT'));
    await button('Sign in with your Google account').click(); await see('Press here if no page opened', card('Gemini'));
    m.allow('gemini'); await see('Ready', card('Gemini'));
    await button('Try it', card('Gemini')).click(); await see('It answered', card('Gemini'));
    await button('Check all again').click();

    await open('/');
    await button('Open the first group').click(); await page.locator('.team-pick button', { hasText: 'PC work team' }).click();
    assert.deepEqual(await page.getByLabel('Which AI').evaluateAll((x) => x.map((y) => y.value)), ['gemini', 'gemini', 'gemini'], 'a new team starts on the AI that is ready');
    await button('Your own member').click(); const last = page.locator('.member-card').last();
    assert.equal(await last.getByLabel('Which AI').inputValue(), 'gemini');
    await last.getByLabel('Name', { exact: true }).fill('Mitu'); await last.getByLabel('Which AI').selectOption('claude');
    await see('1 member(s) are on Claude', page.locator('.modal')); await button('Move it to Gemini', page.locator('.modal')).click();
    assert.equal(await last.getByLabel('Which AI').inputValue(), 'gemini');
    await last.getByLabel('Which AI').selectOption('claude');
    await button('Open the group').click(); await page.waitForURL(/#\/group\//);

    await page.getByLabel('Message').fill('@Mitu hello'); await page.keyboard.press('Enter');
    await see(/Mitu could not answer\. Claude/); await see('Press the button of Claude on the page');
    await button('Move it to Gemini').click(); await page.locator('.not-ready').waitFor({ state: 'detached' });
    assert.ok((await hub.state()).members.filter((x) => x.groupId).every((x) => x.engine === 'gemini'));
    await page.getByLabel('Message').fill('@Mitu hello again'); await page.keyboard.press('Enter');
    await page.locator('.msg .bubble p', { hasText: /^ready$/ }).waitFor();
    await sleep(200);
    assert.deepEqual(s.wrong, []);
  } finally { await s.browser.close(); await hub.stop(); }
});
