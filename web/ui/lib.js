// Data, language and small helpers for every page.
import { html, useEffect, useState } from '/vendor/preact.js';
export { html, useEffect, useState };
export { useRef, useMemo } from '/vendor/preact.js';

const KEYS = { setting: null, member: 'members', group: 'groups', job: 'jobs', task: 'tasks', message: 'messages', run: 'runs', approval: 'approvals', change: 'changes', report: 'reports', draft: 'drafts', browser: 'browsers', service: 'services', journal: 'journal', engine: 'engines', team: 'savedTeams' };
export const db = { ready: false, online: true };
const subs = new Set();
let queued = false;
export function redraw() {
  if (queued) return;
  queued = true;
  requestAnimationFrame(() => { queued = false; for (const s of subs) s(); });
}
export function useDb() {
  const [, set] = useState(0);
  useEffect(() => { const f = () => set((n) => n + 1); subs.add(f); return () => subs.delete(f); }, []);
  return db;
}

export async function call(method, url, body) {
  const r = await fetch(`/api/${url}`, { method, headers: body ? { 'content-type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(data.error || r.status), { code: data.error });
  return data;
}
export const post = (url, body = {}) => call('POST', url, body);
/** For buttons: does it, and says so plainly when it did not work. */
export const act = (url, body) => post(url, body).catch((e) => { toast(errorText(e.code || e.message)); throw e; });
const quiet = (p) => p.catch(() => {});
export const go = (url, body) => quiet(act(url, body));

export async function load() {
  Object.assign(db, await call('GET', 'state'), { ready: true });
  document.documentElement.lang = db.settings.lang;
  document.documentElement.dataset.theme = db.settings.theme;
  redraw();
}
export function listen() {
  const es = new EventSource('/api/events');
  es.onopen = () => { if (!db.online) load(); db.online = true; redraw(); };
  es.onerror = () => { db.online = false; redraw(); };
  es.onmessage = (m) => {
    const e = JSON.parse(m.data);
    if (e.kind === 'log') { for (const f of logSubs) f(e.doc); return; }
    if (e.kind === 'setting') { db.settings = { ...db.settings, ...e.doc }; document.documentElement.lang = db.settings.lang; document.documentElement.dataset.theme = db.settings.theme; redraw(); return; }
    if (e.kind === 'book') { db.book = e.doc; redraw(); return; }
    const k = KEYS[e.kind];
    if (!k || !db.ready) return;
    const list = db[k], id = e.gone ? e.id : e.doc.id, i = list.findIndex((x) => x.id === id);
    if (e.gone) { if (i >= 0) list.splice(i, 1); } else if (i >= 0) list[i] = { ...list[i], ...e.doc }; else list.push(e.doc);
    redraw();
  };
}
export const logSubs = new Set();

// ---- language ----
export const isBn = () => db.settings?.lang !== 'en';
export const L = (bn, en) => (isBn() ? bn : en);
export const T = (pair) => (pair ? (isBn() ? pair.bn || pair.en : pair.en || pair.bn) : '');
export const num = (n) => Number(n || 0).toLocaleString(isBn() ? 'bn-BD' : 'en-US');
const loc = () => (isBn() ? 'bn-BD' : 'en-US');
export const clock = (t) => new Date(t).toLocaleTimeString(loc(), { hour: 'numeric', minute: '2-digit' });
export const day = (t) => { const d = new Date(t), n = new Date(); return d.toDateString() === n.toDateString() ? L('আজ', 'Today') : d.toLocaleDateString(loc(), { day: 'numeric', month: 'short' }); };
export const when = (t) => `${day(t)}, ${clock(t)}`;
export function since(t, end = Date.now()) {
  const m = Math.floor((end - t) / 60000);
  if (m < 1) return L('১ মিনিটের কম', 'under a minute');
  if (m < 60) return L(`${num(m)} মিনিট`, `${m} min`);
  return L(`${num(Math.floor(m / 60))} ঘণ্টা ${num(m % 60)} মিনিট`, `${Math.floor(m / 60)} h ${m % 60} min`);
}

// ---- looking things up ----
export const member = (id) => db.members.find((m) => m.id === id) || { id, name: { bn: '?', en: '?' }, title: { bn: '', en: '' }, avatar: 'sohayok' };
export const group = (id) => db.groups.find((g) => g.id === id);
export const engine = (id) => db.engines.find((e) => e.id === id) || { id, name: id, state: 'missing', caps: {} };
export const engineOf = (g, m) => (g?.demo ? 'demo' : m.engine);
export const OPEN = ['planning', 'discussing', 'plan_ready', 'running', 'paused', 'needs_you', 'finishing'];
export const jobOf = (g) => db.jobs.filter((j) => j.groupId === g.id && OPEN.includes(j.status)).at(-1) || null;
export const lastJob = (g) => db.jobs.filter((j) => j.groupId === g.id).at(-1) || null;
export const tasksOf = (job) => (job ? db.tasks.filter((t) => t.jobId === job.id).sort((a, b) => a.order - b.order) : []);
export const runsNow = (f = () => true) => db.runs.filter((r) => r.status === 'running' && f(r));
export const pending = (f = () => true) => db.approvals.filter((a) => a.status === 'pending' && f(a));
export const today = (t) => t && new Date(t).toDateString() === new Date().toDateString();

/** Everything that waits for the boss, in one list. */
export function waiting(groupId) {
  const mine = (x) => !groupId || x.groupId === groupId || x.id === groupId;
  const out = [];
  for (const a of pending(mine)) out.push({ type: 'approval', at: a.createdAt, a, groupId: a.groupId });
  for (const j of db.jobs.filter((x) => mine(x))) {
    if (j.status === 'plan_ready') out.push({ type: 'plan', at: j.updatedAt, job: j, groupId: j.groupId });
    if (j.status === 'needs_you') out.push({ type: 'stuck', at: j.updatedAt, job: j, groupId: j.groupId });
    if (j.status === 'paused') out.push({ type: 'paused', at: j.updatedAt, job: j, groupId: j.groupId });
  }
  for (const g of db.groups.filter((x) => mine(x) && x.asking)) out.push({ type: 'question', at: g.updatedAt, groupId: g.id });
  for (const g of db.groups.filter(mine)) { const n = db.drafts.filter((d) => d.groupId === g.id && d.status === 'waiting').length; if (n) out.push({ type: 'drafts', at: g.updatedAt, n, groupId: g.id }); }
  return out.sort((a, b) => a.at - b.at);
}

// ---- messages to the boss ----
let toastTimer;
export function toast(text) { db.toast = text; redraw(); clearTimeout(toastTimer); toastTimer = setTimeout(() => { db.toast = ''; redraw(); }, 7000); }
const FOLDER = () => ({ not_absolute: L('ফোল্ডারের পুরো ঠিকানা লাগবে, যেমন D:\\Projects\\site।', 'The full address of the folder is needed, like D:\\Projects\\site.'), missing: L('এই ফোল্ডারটা পাওয়া যায়নি।', 'This folder was not found.'), not_folder: L('এটা ফোল্ডার না।', 'This is not a folder.'),
  whole_drive: L('পুরো ড্রাইভ দেওয়া যায় না। ভেতরের একটা ফোল্ডার বাছুন।', 'A whole drive can not be given. Choose a folder inside it.'), whole_home: L('আপনার সব ফাইলের ফোল্ডার দেওয়া যায় না। ভেতরের একটা ফোল্ডার বাছুন।', 'The folder with all your files can not be given. Choose one inside it.'),
  system: L('এটা Windows-এর নিজের ফোল্ডার, দেওয়া যায় না।', 'This folder belongs to the computer itself.'), aihub_data: L('এটা AI Hub-এর নিজের ফোল্ডার।', 'This folder belongs to AI Hub.'), hidden: L('লুকানো ফোল্ডার দেওয়া যায় না।', 'A hidden folder can not be given.'), choose: L('একটা ফোল্ডার বাছুন।', 'Choose a folder.') });
export const folderText = (k) => FOLDER()[k] || k;
export function errorText(code) {
  if (String(code).startsWith('folder:')) return folderText(code.slice(7));
  if (String(code).startsWith('same_name:')) return L(`"${code.slice(10)}" নামে দুজন আছে। একজনের নাম বদলান।`, `Two members are called "${code.slice(10)}". Change one name.`);
  return { name: L('একটা নাম দিন।', 'Give it a name.'), manager: L('একজন ম্যানেজার বাছুন।', 'Choose a manager.'), members: L('ম্যানেজার ছাড়া অন্তত একজন সদস্য লাগবে।', 'At least one member besides the manager is needed.'), member_name: L('প্রত্যেক সদস্যের একটা নাম দিন।', 'Give every member a name.'), too_many: L('এক গ্রুপে সর্বোচ্চ ৪০ জন রাখা যায়।', 'A group can have 40 members at most.'), has_work: L('যাকে সরাচ্ছেন তার হাতে কাজ আছে। আগে কাজটা অন্যকে দিন বা শেষ হতে দিন।', 'The member you take out still has work. Give it to someone else or let it finish first.'),
    busy: L('কাজ চলার সময় ফোল্ডার বদলানো যায় না।', 'The folder can not change while work is going on.'),
    state: L('এখন এটা করা যাচ্ছে না। হয়তো অবস্থা বদলে গেছে।', 'That is not possible now. Things may have changed.'), no_index: L('ফোল্ডারে index.html নেই, তাই দেখানোর মতো পাতা নেই।', 'The folder has no index.html, so there is no page to show.'), no_command: L('চালু করার কমান্ড লেখা নেই। "দল ও নিয়ম" ট্যাবে লিখুন।', 'No start command is written. Add it under "Team and rules".'),
    in_group: L('এই সদস্য একটা গ্রুপে আছে। আগে গ্রুপ থেকে সরান।', 'This member is in a group. Take them out first.'), built_in: L('তৈরি সদস্যদের মোছা যায় না, বদলানো যায়।', 'Ready-made members can be changed but not removed.'), not_ready: L('ওই AI এখনো প্রস্তুত না। আগে "AI সংযোগ" পাতায় চালু করুন।', 'That AI is not ready yet. Set it up under "AI connections" first.'),
    no_browser: L('এই কম্পিউটারে Chrome বা Edge পাওয়া যায়নি।', 'Chrome or Edge was not found on this computer.'), nothing: L('পাঠানোর মতো ভুল নেই।', 'There is nothing to send.') }[code] || L(`হলো না: ${code}`, `It did not work: ${code}`);
}

// Reasons are written in English by the lock. These are the same sentences in Bangla.
const REASONS = [
  [/It installs or publishes software\./g, 'এটা সফটওয়্যার ইনস্টল বা প্রকাশ করে।'], [/It installs software from the internet\./g, 'এটা ইন্টারনেট থেকে সফটওয়্যার ইনস্টল করে।'], [/It installs software\./g, 'এটা সফটওয়্যার ইনস্টল করে।'],
  [/It goes to the internet: (\S+)/g, 'এটা ইন্টারনেটে যায়: $1'], [/It goes to the internet\./g, 'এটা ইন্টারনেটে যায়।'], [/It points outside the work folder: (\S+)/g, 'এটা কাজের ফোল্ডারের বাইরে যায়: $1'],
  [/"([^"]+)" is not on the list of everyday programs\./g, '"$1" রোজকার প্রোগ্রামের তালিকায় নেই।'], [/"git ([^"]*)" can reach outside the folder\./g, '"git $1" ফোল্ডারের বাইরে যেতে পারে।'],
  [/It runs a command inside another command\./g, 'এক কমান্ডের ভেতরে আরেক কমান্ড চলে।'], [/It uses a system variable: (\S+)/g, 'এটা সিস্টেমের একটা মান ব্যবহার করে: $1'], [/It runs code that could reach the internet or remove files\./g, 'এই কোড ইন্টারনেটে যেতে বা ফাইল মুছতে পারে।'],
  [/It changes or publishes something outside the folder\./g, 'এটা ফোল্ডারের বাইরে কিছু বদলায় বা প্রকাশ করে।'], [/It runs or deletes what it finds\./g, 'যা খুঁজে পায় সেটা চালায় বা মোছে।'], [/Its form is unusual\./g, 'কমান্ডের গঠনটা অচেনা।'], [/The command has an open quote, so it could not be read safely\./g, 'কমান্ডটা নিরাপদে পড়া যায়নি।'],
  [/It wants to open a site that is not part of this work: (\S+)/g, 'এই কাজের বাইরের একটা সাইট খুলতে চায়: $1'], [/It wants to press "([^"]*)" on (\S+?)\.?$/g, '$2 সাইটে "$1" চাপতে চায়।'], [/It wants to send a form on (\S+) \("([^"]*)"\)\./g, '$1 সাইটে একটা ফর্ম পাঠাতে চায় ("$2")।'], [/It opens a long address: (\S+)/g, 'একটা লম্বা ঠিকানা খুলতে চায়: $1'],
];
export const reason = (t) => (isBn() ? REASONS.reduce((s, [a, b]) => s.replace(a, b), t || '') : t);

/** The same rules as on the server (engines/index.js). */
export const works = (id) => { const e = engine(id); return ['ready', 'unknown'].includes(e.state) && e.tried !== 'failed'; };
const realAis = () => db.engines.filter((e) => e.id !== 'demo');
export const readyAi = () => realAis().find((e) => e.state === 'ready' && e.tried !== 'failed') || null;
export const firstChoice = () => (readyAi() || realAis().find((e) => e.state !== 'missing'))?.id || 'claude';
/** Whoever is new starts on an AI that works on this computer. */
export const onReadyAi = (m) => { const to = works(m.engine) ? m.engine : firstChoice(); return to === m.engine ? m : { ...m, engine: to, model: '', backup: m.backup === to ? '' : m.backup }; };

// "Claude-এ" but "Gemini-তে"
const SOFT = ['ChatGPT', 'Gemini', 'AI', 'Antigravity CLI'];
export const inBn = (n) => `${n}-${SOFT.includes(n) ? 'তে' : 'এ'}`;
export const ofBn = (n) => `${n}-${SOFT.includes(n) ? 'র' : 'এর'}`;

// What went wrong, in one plain sentence, and what to press. The tool's own words stay behind "details".
const TROUBLE = (n) => {
  const page = L(`"AI সংযোগ" পাতায় ${ofBn(n)} বোতামটা চাপুন, বাকিটা নিজে হবে।`, `Press the button of ${n} on the page "AI connections". The rest goes by itself.`);
  return {
    auth: [L(`${inBn(n)} সাইন ইন করা নেই।`, `${n} is not signed in.`), page], signed_out: [L(`${inBn(n)} সাইন ইন করা নেই।`, `${n} is not signed in.`), page],
    missing: [L(`${n} এখনো এই পিসিতে চালু করা হয়নি।`, `${n} is not set up on this computer yet.`), page],
    old: [L(`${ofBn(n)} টুলটা পুরোনো, আপডেট লাগবে।`, `The tool of ${n} is too old and needs an update.`), page],
    limit: [L(`${ofBn(n)} লিমিট শেষ।`, `The limit of ${n} is used up.`), L('লিমিট ফিরলে আবার বলুন, বা "দল ও নিয়ম" থেকে অন্য AI দিন।', 'Ask again when it is back, or choose another AI under "Team and rules".')],
    network: [L(`ইন্টারনেটে ${ofBn(n)} কাছে পৌঁছানো যায়নি।`, `${n} could not be reached over the internet.`), L('ইন্টারনেট সংযোগ দেখে আবার চেষ্টা করুন।', 'Look at your internet connection and try again.')],
    silent: [L(`${n} অনেকক্ষণ কিছু করেনি, তাই থামানো হয়েছে।`, `${n} showed nothing new for too long and was stopped.`), L('আবার চেষ্টা করুন।', 'Try again.')],
    too_long: [L('সময়সীমা পার হয়েছে।', 'It ran past the time limit.'), L('আবার চেষ্টা করুন, বা কাজটা ছোট করে দিন।', 'Try again, or ask for something smaller.')],
    stuck: [L('আটকে গেছে।', 'It is stuck.'), ''],
    no_browser: [L('এই কম্পিউটারে Chrome বা Edge পাওয়া যায়নি।', 'Chrome or Edge was not found on this computer.'), L('একটা ইনস্টল করে আবার চেষ্টা করুন।', 'Install one of them and try again.')],
    not_signed: [L('সাইন ইন শেষ হয়নি।', 'The sign-in was not finished.'), L('আবার চাপুন, আর ব্রাউজারে খোলা পাতায় শেষ পর্যন্ত যান।', 'Press again and go through the page in your browser to its end.')],
    get_failed: [L(`${ofBn(n)} টুলটা আনা বা বসানো যায়নি।`, `The tool of ${n} could not be fetched or set up.`), L('ইন্টারনেট ঠিক আছে কি না দেখে আবার চেষ্টা করুন। তবু না হলে নিচের "বিস্তারিত" কপি করে পাঠান।', 'Look at your internet connection and try again. If it still fails, copy the details below.')],
    by_hand: [L('এই কম্পিউটারে জানালাটা খোলা যায়নি।', 'The window could not be opened on this computer.'), ''],
    crash: [L(`${n} উত্তর দেওয়ার আগেই বন্ধ হয়ে গেছে।`, `${n} stopped before it answered.`), L('আবার চেষ্টা করুন। বারবার হলে "AI সংযোগ" পাতায় "চালিয়ে দেখুন" চাপুন।', 'Try again. If it keeps happening, press "Try it" on the page "AI connections".')],
  };
};
const KIND = 'limit|missing|signed_out|auth|old|silent|too_long|stuck|crash|no_browser|network';
/** "Gemini: auth: raw words" -> { say, press, raw, kind }. Older notes have no name in front. */
export function trouble(t, name) {
  const m = String(t || '').match(new RegExp(`^(?:(\\w[\\w ]*): )?(${KIND})(?:: ([\\s\\S]*))?$`));
  if (!m) return { say: words(t), press: '', raw: '', kind: '' };
  const inner = m[3] && m[3].match(new RegExp(`^(\\w[\\w ]*): (${KIND})$`));
  const kind = inner ? inner[2] : m[2], [say, press] = TROUBLE(m[1] || inner?.[1] || name || 'AI')[kind];
  return kind === 'stuck' && m[3] ? { say: `${say} ${words(m[3])}`, press, raw: '', kind } : { say, press, raw: inner || m[3] === m[2] ? '' : m[3] || '', kind };
}
export const troubleOf = (kind, name) => TROUBLE(name)[kind] || TROUBLE(name).crash;
/** Only the plain sentence. */
export const problem = (t, name) => trouble(t, name).say;
function words(t) {
  if (!isBn()) return t;
  return String(t || '').replace(/It came back (\d+) times from the check\. Last reason:/, (_, n) => `পরীক্ষা থেকে ${num(n)} বার ফেরত এসেছে। শেষ কারণ:`).replace('The check could not run.', 'পরীক্ষাটা চালানো যায়নি।').replace('The checker gave no clear answer.', 'পরীক্ষক পরিষ্কার উত্তর দেয়নি।')
    .replace('No address to test was given, and the folder has no index.html.', 'কোন ঠিকানা টেস্ট হবে বলা নেই, আর ফোল্ডারেও index.html নেই।').replace('The folder has too many or too large files. Choose a smaller folder.', 'ফোল্ডারে ফাইল বেশি বা অনেক বড়। ছোট একটা ফোল্ডার দিন।').replace('No result was written down.', 'কোনো ফল লেখা হয়নি।').replace('These files keep being changed by someone else:', 'এই ফাইলগুলো বারবার অন্য কেউ বদলাচ্ছে:');
}

/** AI Hub's own notes in the chat. */
export function noteText(m) {
  const d = m.data || {}, n = (id) => T(member(id).name);
  return ({
    plan_bad: () => L('ম্যানেজার কাজের মতো পরিকল্পনা দেয়নি। আরেকবার বা অন্যভাবে বলুন।', 'The manager gave no usable plan. Say it again or in other words.'),
    manager_failed: () => L(`ম্যানেজার উত্তর দিতে পারেনি। ${problem(d.error, d.engine)}`, `The manager could not answer. ${problem(d.error, d.engine)}`),
    member_failed: () => L(`${n(d.member)} উত্তর দিতে পারেনি। ${problem(d.error, d.engine)}`, `${n(d.member)} could not answer. ${problem(d.error, d.engine)}`),
    retry: () => L(`"${d.title}" মাঝপথে থেমেছিল, আরেকবার শুরু হচ্ছে।`, `"${d.title}" stopped halfway and starts once more.`),
    handover: () => L(`"${d.title}" ${n(d.from)} থেকে ${n(d.to)}-র হাতে গেল।`, `"${d.title}" goes from ${n(d.from)} to ${n(d.to)}.`),
    backup: () => L(`${d.was} এখন পাওয়া যাচ্ছে না, তাই ${n(d.member)} ${d.engine} দিয়ে কাজ করছে।`, `${d.was} is not available, so ${n(d.member)} works with ${d.engine}.`),
    waits_limit: () => L(`${d.engine}-এর লিমিট শেষ। "${d.title}" ${clock(d.until)}-এ আবার শুরু হবে।`, `The limit of ${d.engine} is used up. "${d.title}" starts again at ${clock(d.until)}.`),
    blocked: () => L(`"${d.title}" আটকে গেছে। ${problem(d.why)}`, `"${d.title}" is stuck. ${problem(d.why)}`),
    clash: () => L(`"${d.title}"-এর ফাইল অন্য কেউও বদলেছে। ${n(d.member)} দুটো মেলাচ্ছে।`, `Someone else changed the same files as "${d.title}". ${n(d.member)} brings them together.`),
    applied: () => L(`"${d.title}" পাস হয়েছে। ${num(d.count)}টা ফাইল এখন আপনার ফোল্ডারে।`, `"${d.title}" passed. ${d.count} file(s) are in your folder now.`),
    kept_files: () => L(`আপনি ${num(d.count)}টা ফাইল মুছতে দেননি, সেগুলো আছে।`, `You kept ${d.count} file(s) that were to be deleted.`),
    max_runs: () => L(`এই কাজে ${num(d.runs)} বার AI চলেছে। আরও চালাতে আপনার অনুমতি লাগবে।`, `This job has used ${d.runs} AI runs. It needs your OK to go on.`),
    stopped: () => L('আপনি কাজ থামিয়েছেন।', 'You stopped the work.'), resumed: () => L('কাজ আবার চলছে।', 'The work goes on.'), approved: () => L('আপনি পরিকল্পনা অনুমোদন করেছেন।', 'You approved the plan.'),
    job_waits: () => L('নিজে থেকে আর কিছু এগোনোর নেই। আটকে থাকা কাজের সিদ্ধান্ত আপনার।', 'Nothing can go on by itself. The stuck work needs your decision.'),
  }[m.code] || (() => m.text))();
}

// ---- icons: one hand, one line width ----
const I = {
  home: 'M4 11l8-7 8 7v9h-5v-6H9v6H4z', group: 'M8 5a3 3 0 1 0 .01 0M16 5a3 3 0 1 0 .01 0M2.500 19c.500-3.500 2.500-5 5.500-5s5 1.500 5.500 5M14 14.300c3.800-.800 7 .700 7.500 4.700', board: 'M4 5h4.500v14H4zM10 5h4.500v9H10zM16 5h4v6h-4z', check: 'M5 12.500l4.500 4.500L19 7.500', hand: 'M7 12V6.500a1.500 1.500 0 0 1 3 0V11V5a1.500 1.500 0 0 1 3 0v6V6.500a1.500 1.500 0 0 1 3 0V12l1.500-1.500c1-1 2.700.300 2 1.500L17 17.500c-1 1.800-2.500 2.500-5 2.500-3 0-5-2-5-5z',
  test: 'M9 4h6M10 4v5L5 18c-.700 1.400.200 2.500 1.500 2.500h11c1.300 0 2.200-1.100 1.500-2.500L14 9V4M8 14.500h8', mail: 'M4 6h16v12H4zM4 7l8 6 8-6', user: 'M12 4a4 4 0 1 0 .01 0M5 20c.700-4 3-6 7-6s6.300 2 7 6', plug: 'M9 3v5M15 3v5M6.500 8h11v3.500a5.500 5.500 0 0 1-11 0zM12 17v4', book: 'M5 4h12a2 2 0 0 1 2 2v14H7a2 2 0 0 1-2-2zM5 18a2 2 0 0 1 2-2h12M9 8h6', globe: 'M12 3a9 9 0 1 0 .01 0M3.500 9.500h17M3.500 14.500h17M12 3c-5 5-5 13 0 18M12 3c5 5 5 13 0 18', log: 'M6 4h12v16H6zM9 8h6M9 12h6M9 16h3', gear: 'M12 9a3 3 0 1 0 .01 0M12 3v3M12 18v3M3 12h3M18 12h3M5.600 5.600l2.100 2.100M16.300 16.300l2.100 2.100M18.400 5.600l-2.100 2.100M7.700 16.300l-2.100 2.100',
  down: 'M12 4v11M7 11l5 5 5-5M5 20h14', stop: 'M7 7h10v10H7z', play: 'M8 5.500v13l10.500-6.500z', plus: 'M12 5v14M5 12h14', send: 'M4 12l16-7-6 15-3-6z', folder: 'M3.500 6h6l2 2.500h9V19h-17z', file: 'M6 3h8l4 4v14H6zM14 3v4h4', back: 'M9 6L4 11l5 5M4 11h10a5 5 0 0 1 0 10h-3', x: 'M6 6l12 12M18 6L6 18', eye: 'M2.500 12c4-7.500 15-7.500 19 0-4 7.500-15 7.500-19 0M12 9.500a2.500 2.500 0 1 0 .01 0', crown: 'M4 8l4 4 4-7 4 7 4-4-2 11H6z', clock: 'M12 3.500a8.500 8.500 0 1 0 .01 0M12 7.500V12l3 2', code: 'M8 7l-5 5 5 5M16 7l5 5-5 5M13.500 5l-3 14', megaphone: 'M4 10v4h3l9 4.500v-13L7 10zM19 9.500c1.300 1.300 1.300 3.700 0 5', copy: 'M9 9h11v11H9zM5 15H4V4h11v1', edit: 'M4 20l1-4L16 5l3 3L8 19zM14 7l3 3', run: 'M4 6l5 6-5 6M11 18h9', right: 'M9 5l7 7-7 7', alert: 'M12 4L2.500 20h19zM12 10v4.500M12 17.300v.2', write: 'M4 20l1-4L16 5l3 3L8 19z', read: 'M6 3h8l4 4v14H6zM9 12h6M9 16h6', search: 'M11 5a6 6 0 1 0 .01 0M15.500 15.500L20 20', web: 'M12 3a9 9 0 1 0 .01 0M3.500 12h17', browser: 'M3 5h18v14H3zM3 9h18', hub: 'M12 12h.01M12 5a7 7 0 1 0 .01 0', other: 'M12 5a7 7 0 1 0 .01 0', moon: 'M19 14.500A8 8 0 0 1 9.500 5a8 8 0 1 0 9.500 9.500z', sun: 'M12 8a4 4 0 1 0 .01 0M12 2.500v2M12 19.500v2M2.500 12h2M19.500 12h2M5 5l1.500 1.500M17.500 17.500L19 19M19 5l-1.500 1.500M6.500 17.500L5 19',
};
export const Icon = ({ n, size = 20 }) => html`<svg class="icon" width=${size} height=${size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.800" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d=${I[n] || I.other} /></svg>`;
export const open = (hash) => { location.hash = hash; };
