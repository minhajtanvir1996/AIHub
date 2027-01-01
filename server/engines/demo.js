// The demo AI. No sign-in, no internet, no thinking: a fixed script that shows how AI Hub works.
// What it does is real (it writes files, opens the browser, checks links), but it always does the same small things.
import fs from 'node:fs';
import path from 'node:path';
import { callTool } from '../mcp.js';
import { settings } from '../store.js';

const wait = (ms, signal) => new Promise((ok, no) => {
  const t = setTimeout(ok, process.env.AIHUB_DEMO_FAST ? 5 : ms);
  signal.addEventListener('abort', () => { clearTimeout(t); no(new Error('stopped')); }, { once: true });
});
const L = (bn, en) => (settings().chatLang === 'en' ? en : bn);
const out = (o) => `\`\`\`json\n${JSON.stringify(o, null, 1)}\n\`\`\``;

const css = `:root { --ink: #1d2b2a; --paper: #fbfaf6; --leaf: #1f6f5c; --sun: #f2b33d; }
* { box-sizing: border-box; }
body { margin: 0; font: 17px/1.6 system-ui, "Noto Sans Bengali", sans-serif; color: var(--ink); background: var(--paper); }
header { display: flex; flex-wrap: wrap; gap: 16px; align-items: center; justify-content: space-between; padding: 20px 6vw; }
header strong { font-size: 22px; }
nav a { margin-right: 18px; color: inherit; }
main { padding: 6vh 6vw 12vh; max-width: 980px; }
h1 { font-size: clamp(34px, 6vw, 62px); line-height: 1.1; margin: 0 0 16px; }
.button { display: inline-block; background: var(--leaf); color: #fff; border: 0; border-radius: 10px; padding: 12px 22px; font: inherit; text-decoration: none; cursor: pointer; }
form { display: grid; gap: 12px; max-width: 420px; }
input { font: inherit; padding: 11px 12px; border: 1px solid #b9c2bd; border-radius: 8px; width: 100%; }
#answer { font-weight: 600; color: var(--leaf); }
`;
const page = (title, body) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<link rel="stylesheet" href="style.css">
</head>
<body>
<header><strong>Demo Shop</strong><nav><a href="index.html">Home</a><a href="contact.html">Contact</a></nav></header>
<main>
${body}
</main>
</body>
</html>
`;
const home = page('Demo Shop', `<h1>A small page made by the demo AI</h1>
<p>It is always the same page. Sign in to a real AI to get your own.</p>
<p><a class="button" href="contact.html">Write to us</a></p>`);
const contact = page('Contact', `<h1>Contact</h1>
<form id="contact">
<label>Name <input name="name" required></label>
<label>Phone <input name="phone" inputmode="tel" required></label>
<button class="button" type="submit">Check</button>
</form>
<p id="answer" role="status"></p>
<script>
document.getElementById('contact').addEventListener('submit', (e) => {
  e.preventDefault();
  const ok = /^[0-9+ -]{10,}$/.test(e.target.phone.value);
  document.getElementById('answer').textContent = ok ? 'The form is filled in correctly.' : 'Please write a full phone number.';
});
</script>`);

function plan({ group, members, request }) {
  const has = (id) => members.find((m) => m.from === id);
  const others = members.filter((m) => m.id !== group.managerId);
  const pick = (...ids) => ids.map(has).find(Boolean) || others[0] || members[0];
  const url = request.match(/https?:\/\/\S+/)?.[0];
  const designer = pick('tuli', 'chhobi'), dev = pick('rup', 'bhit', 'sohayok'), checker = pick('prohori', 'nirikh');
  const tester = has('nirikh') || others.find((m) => m.can.browser);
  if (url && tester) {
    return { action: 'plan', say: L(`ডেমো: ${tester.name.bn} সাইটটা হাতে চালিয়ে দেখবে।`, `Demo: ${tester.name.en} will try the site by hand.`), title: L('ডেমো: ওয়েবসাইট টেস্ট', 'Demo: website test'),
      tasks: [{ key: 't1', title: L('সাইটের লিংক আর ফর্ম দেখা', 'Look at the links and forms'), details: 'Open the site, follow its own links, try the phone screen.', kind: 'test_site', owner: tester.id, done_when: 'Every page that the first page links to was opened.', after: [], url }] };
  }
  if (has('sondhan')) {
    return { action: 'plan', say: L('ডেমো: ইন্টারনেটে কিছু খোঁজা হবে না, শুধু খসড়া কীভাবে আসে সেটা দেখাব।', 'Demo: nothing is searched on the internet, this only shows how drafts arrive.'), title: L('ডেমো: পোস্টের খসড়া', 'Demo: a draft post'),
      tasks: [{ key: 't1', title: L('একটা নমুনা পোস্ট লেখা', 'Write a sample post'), details: 'Write one sample post as a draft.', kind: 'files', owner: pick('kolom', 'chithi').id, checker: pick('hishab', 'chhobi').id, done_when: 'There is one draft and one text file.', after: [] }] };
  }
  const tasks = [
    { key: 't1', title: L('রঙ আর সাজ', 'Colours and layout'), details: 'Write style.css: colours, type, spacing, works on a phone.', kind: 'files', owner: designer.id, checker: checker.id, done_when: 'style.css exists and has a phone-safe layout.', after: [] },
    { key: 't2', title: L('দুইটা পাতা বানানো', 'Build two pages'), details: 'Write index.html and contact.html with a working form, using style.css.', kind: 'files', owner: dev.id, checker: checker.id, done_when: 'Every link on both pages opens a page that exists.', after: ['t1'] },
  ];
  if (tester) tasks.push({ key: 't3', title: L('পুরো সাইট হাতে টেস্ট', 'Test the whole site by hand'), details: 'Open the site, try every link and the form, on desktop and phone.', kind: 'test_site', owner: tester.id, done_when: 'Each link and the form was tried.', after: ['t2'], url: '' });
  return { action: 'plan', say: L('ডেমো: আগে সাজ, তারপর পাতা, শেষে পুরোটা টেস্ট।', 'Demo: first the look, then the pages, then a test of everything.'), title: L('ডেমো: ছোট ওয়েবসাইট', 'Demo: a small website'), tasks };
}

/** Links in the html files of a folder that lead to nothing. */
export function deadLinks(dir) {
  const bad = [];
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.html'))) {
    for (const m of fs.readFileSync(path.join(dir, f), 'utf8').matchAll(/(?:href|src)="([^"#:]+)"/g)) if (!fs.existsSync(path.join(dir, m[1]))) bad.push({ what: L(`"${m[1]}" নামে কোনো পাতা নেই`, `"${m[1]}" does not exist`), where: f, how: L(`${f} থেকে ওই লিংকে চাপুন`, `Press that link in ${f}`) });
  }
  return bad;
}

async function work({ me, task, dir }, { onEvent, signal }) {
  const write = async (name, text) => { onEvent({ type: 'act', tool: 'write', text: name }); await wait(1800, signal); fs.writeFileSync(path.join(dir, name), text); };
  const job = task.title;
  if (['kolom', 'chithi'].includes(me.from)) {
    const body = L('এটা একটা নমুনা পোস্ট। ডেমো AI লিখেছে, তাই এতে আপনার কোম্পানির কোনো কথা নেই।', 'This is a sample post. The demo AI wrote it, so it says nothing about your company.');
    await write('sample-post.txt', `${body}\n`);
    return { status: 'done', say: L('একটা নমুনা খসড়া বানিয়েছি।', 'I made one sample draft.'), result: 'sample-post.txt and one draft', drafts: [{ type: 'post', to: L('ফেসবুক পেজ', 'Facebook page'), subject: L('নমুনা', 'Sample'), body, why: L('খসড়ার ঘর কেমন, সেটা দেখানোর জন্য।', 'To show what the drafts page looks like.') }] };
  }
  if (/t1/.test(task.key)) {
    await write('style.css', css);
    return { status: 'done', say: L('style.css লিখেছি। ফোনেও ঠিকমতো বসে।', 'I wrote style.css. It fits a phone too.'), result: 'style.css with colours, type and a layout that fits a phone' };
  }
  if (!task.problems) {
    await write('index.html', home);
    return { status: 'done', say: L('প্রথম পাতা তৈরি।', 'The first page is ready.'), result: `index.html (${job})` };
  }
  await write('contact.html', contact);
  return { status: 'done', say: L('যোগাযোগের পাতাটা বাদ পড়েছিল, বানিয়ে দিলাম।', 'The contact page was missing. I made it.'), result: 'index.html and contact.html, with a form that checks the phone number' };
}

async function check({ task, dir }, { onEvent, signal }) {
  onEvent({ type: 'act', tool: 'read', text: task.title });
  await wait(1800, signal);
  const bad = deadLinks(dir);
  return bad.length
    ? { pass: false, say: L('একটা লিংক কোথাও যায় না।', 'A link leads nowhere.'), tried: 'followed every link in the html files', problems: bad.slice(0, 1).concat(bad.slice(1).filter((b) => b.what !== bad[0].what)) }
    : { pass: true, say: L('সব লিংক মিলিয়ে দেখেছি, ঠিক আছে।', 'I followed every link. They all work.'), tried: 'followed every link in the html files' };
}

// A real, simple round through a site: its own links, its forms when it runs on this computer, and a phone screen.
async function test({ url }, { ctx, signal }) {
  const t = (n, a) => callTool(ctx, n, a);
  const first = await t('browser_open', { url });
  if (!first.startsWith('Page:')) return { status: 'stuck', say: first.slice(0, 200), result: first };
  const bad = (s) => /HTTP [45]\d\d|script error/.test(s);
  const note = async (feature, text) => t('report_result', { feature, result: bad(text) ? 'broken' : 'works', seen: bad(text) ? text.match(/(HTTP [45]\d\d[^\n]*|script error[^\n]*)/)[1] : L('খুলেছে, কোনো ভুল দেখা যায়নি।', 'It opened, and no error was seen.'), severity: 'medium' });
  await note(L('প্রথম পাতা খোলা', 'Open the first page'), first);
  const links = [...new Map([...first.matchAll(/^\[(\d+)\] link "([^"]*)" -> (\S+)/gm)].filter((m) => !/^(mailto|tel|javascript|#)/.test(m[3])).map((m) => [new URL(m[3], url).href, m[2]])).entries()].filter(([h]) => new URL(h).host === new URL(url).host).slice(0, 8);
  let formSeen = false;
  for (const [href, label] of links) {
    await wait(700, signal);
    const s = await t('browser_open', { url: href });
    await note(`${L('লিংক', 'Link')}: ${label || href}`, s);
    const button = s.match(/^\[(\d+)\] button "([^"]*)"/m), fields = [...s.matchAll(/^\[(\d+)\] input:(\w+) "([^"]*)"/gm)];
    if (button && fields.length && !formSeen && ['localhost', '127.0.0.1'].includes(new URL(href).hostname)) {
      formSeen = true;
      for (const f of fields) await t('browser_type', { ref: f[1], text: /phone|tel/i.test(f[3]) ? '12' : 'AI Hub test' });
      const wrong = await t('browser_click', { ref: button[1] });
      await t('report_result', { feature: L('ফর্মে ভুল ফোন নম্বর', 'Wrong phone number in the form'), result: /full phone number/i.test(wrong) ? 'works' : 'broken', seen: /full phone number/i.test(wrong) ? L('"12" লিখে চাপলে ফর্ম সেটা ধরেছে।', 'With "12" as the number the form noticed it.') : L('"12" লিখে চাপলেও কোনো সতর্কতা আসেনি।', 'With "12" as the number no warning came.'), severity: 'medium' });
    }
  }
  const phone = await t('browser_size', { size: 'phone' });
  const wide = /scrolls sideways/.test(phone);
  await t('report_result', { feature: L('ফোনের চেহারা', 'Phone screen'), result: wide ? 'broken' : 'works', seen: wide ? L('পাতা ফোনের চেয়ে চওড়া, পাশে সরাতে হয়।', 'The page is wider than a phone and scrolls sideways.') : L('ফোনের মাপে পাতা ঠিকমতো বসে।', 'The page fits a phone screen.'), severity: 'medium' });
  await t('report_result', { feature: L('লেখার মান আর চেহারা', 'Wording and looks'), result: 'not_tested', seen: L('ডেমো AI এটা বিচার করতে পারে না।', 'The demo AI can not judge this.') });
  return { status: 'done', say: L('সাইট ঘুরে দেখেছি। ফল রিপোর্টে আছে।', 'I went through the site. The results are in the report.'), result: `${links.length + 1} page(s) opened` };
}

export default {
  name: 'Demo', maker: 'AI Hub', bin: null,
  caps: { files: true, run: false, web: false, browser: true },
  async run(job) {
    const { kind, demo: d, signal, onEvent } = job;
    const ctl = { ...job };
    try {
      let a;
      if (kind === 'manage') {
        await wait(1400, signal);
        const open = d.job && !['planning', 'discussing', 'plan_ready'].includes(d.job.status);
        a = open ? { action: 'reply', say: L('ডেমো: কাজ চলছে। ডেমো AI চলার মাঝে বদল নিতে পারে না।', 'Demo: the work is going on. The demo AI can not take changes meanwhile.') } : plan(d);
      } else if (kind === 'discuss') {
        await wait(900, signal);
        const mine = d.tasks.filter((t) => t.owner === d.me.id).map((t) => t.title), checks = d.tasks.filter((t) => t.checker === d.me.id).map((t) => t.title);
        a = { agree: true, say: [mine.length && L(`আমি নিলাম: ${mine.join(', ')}।`, `I take: ${mine.join(', ')}.`), checks.length && L(`আমি পরীক্ষা করব: ${checks.join(', ')}।`, `I check: ${checks.join(', ')}.`)].filter(Boolean).join(' ') };
      } else if (kind === 'direct') {
        await wait(900, signal);
        a = { say: L('আমি ডেমো AI, তাই সত্যিকারের উত্তর দিতে পারি না। "AI সংযোগ" পাতায় একটা আসল AI যোগ করুন।', 'I am the demo AI, so I can not really answer. Add a real AI on the "AI connections" page.') };
      } else if (kind === 'work') a = await work(d, ctl);
      else if (kind === 'check') a = await check(d, ctl);
      else if (kind === 'test') a = await test(d, ctl);
      else if (kind === 'report') {
        await wait(900, signal);
        a = { say: L(`ডেমো কাজ শেষ। ${d.tasks.length.toLocaleString('bn-BD')}টা ভাগের সবকটা পাস হয়েছে: ${d.tasks.map((t) => t.title).join(', ')}। ফাইলগুলো এখন আপনার ফোল্ডারে।`, `The demo job is finished. All ${d.tasks.length} pieces passed: ${d.tasks.map((t) => t.title).join(', ')}. The files are in your folder now.`) };
      }
      const text = out(a);
      onEvent({ type: 'text', text: a.say || '' });
      return { ok: true, text, usage: { in: 0, cached: 0, out: 0 } };
    } catch (e) {
      if (signal.aborted) return { ok: false, kind: 'stopped', error: 'stopped', text: '' };
      throw e;
    }
  },
};
