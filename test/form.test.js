// The boss's own way: making and changing a team by hand in the dashboard.
import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { hasBrowser, startHub, tmp } from './helpers.js';

test('a group with the boss\'s own members is made and changed on the screen', { skip: !hasBrowser() && 'no browser here', timeout: 90000 }, async () => {
  const hub = await startHub();
  const browser = await chromium.launch(process.env.AIHUB_CHROME ? { executablePath: process.env.AIHUB_CHROME, args: (process.env.AIHUB_CHROME_ARGS || '').split(' ').filter(Boolean) } : { channel: process.platform === 'win32' ? 'msedge' : 'chrome' });
  try {
    await hub.post('settings', { lang: 'en' });
    const ctx = await browser.newContext(), [name, value] = hub.cookie.split('='), wrong = [];
    await ctx.addCookies([{ name, value, url: hub.base }]);
    const page = await ctx.newPage();
    page.setDefaultTimeout(10000);
    page.on('pageerror', (e) => wrong.push(e.message));
    const card = (i) => page.locator('.member-card').nth(i), button = (t) => page.getByRole('button', { name: t, exact: true });
    await page.goto(`${hub.base}/#/`);
    await button('Open the first group').click();
    await page.locator('.team-pick button', { hasText: 'Completely empty' }).click();
    await page.getByLabel('Name of the group').fill('Saree shop');
    await page.getByLabel(/^Work folder/).fill(tmp('form'));
    await button('Your own member').click();
    await card(0).getByLabel('Name', { exact: true }).fill('Rafi');
    await card(0).getByLabel('Role').fill('Head of the shop');
    await button('Open the group').click();
    await page.getByText('At least one member besides the manager is needed.').waitFor();
    await button('Your own member').click();
    await card(1).getByLabel('Name', { exact: true }).fill('Mitu');
    await card(1).getByLabel('Which AI').selectOption('gemini');
    await card(1).getByLabel(/^What it is responsible for/).fill('Photos of the sarees');
    await card(1).getByLabel(/^Your own instructions/).fill('No people in the pictures');
    await card(1).getByLabel(/^Search the web/).check();
    await button('Open the group').click();
    await page.waitForURL(/#\/group\//);
    let s = await hub.until((x) => x.groups.length && x);
    const team = (x) => x.groups[0].memberIds.map((id) => x.members.find((m) => m.id === id));
    assert.deepEqual(team(s).map((m) => [m.name.en, m.engine, m.about.en, m.extra, m.can.web]), [['Rafi', 'claude', '', '', false], ['Mitu', 'gemini', 'Photos of the sarees', 'No people in the pictures', true]]);

    await page.goto(`${hub.base}/#/group/${s.groups[0].id}/team`);
    await button('From the ready members').click();
    for (let i = 0; i < 2; i++) await page.locator('.ready-pick button', { hasText: 'Tester' }).click();
    await button('Done').click();
    await page.getByLabel(/^Manager/).selectOption({ label: 'Mitu' + (await card(1).getByLabel('Role').inputValue() ? `, ${await card(1).getByLabel('Role').inputValue()}` : '') });
    await page.getByRole('link', { name: 'Chat' }).first().click();
    await page.getByRole('link', { name: 'Team and rules' }).click();
    await card(3).waitFor();
    assert.equal(await page.locator('.member-card').count(), 4, 'what was typed is still there after a look at the chat');
    await button('Save changes').click();
    s = await hub.until((x) => x.groups[0].memberIds.length === 4 && x, 'four members');
    assert.deepEqual(team(s).map((m) => m.name.en), ['Mitu', 'Rafi', 'Nirikh', 'Nirikh 2']);
    await page.waitForFunction(() => [...document.querySelectorAll('.save-bar button')][0].disabled);
    assert.deepEqual(wrong, []);
  } finally { await browser.close(); await hub.stop(); }
});
