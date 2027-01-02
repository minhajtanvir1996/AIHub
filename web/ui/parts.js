// Building blocks shared by the pages.
import { html, useEffect, useRef, useState, db, waiting, L, T, num, when, clock, since, member, group, engine, engineOf, jobOf, lastJob, tasksOf, runsNow, go, act, Icon, reason, problem, trouble, works, readyAi, inBn, post, toast, errorText, folderText, call, logSubs, isBn, open } from './lib.js';

export const Avatar = ({ id, size = 40, crown, ring }) => { const m = member(id); return html`<span class=${`avatar ${ring ? `ring s-${ring}` : ''}`} style=${{ width: `${size}px`, height: `${size}px` }} title=${`${T(m.name)}, ${T(m.title)}`}><img src=${`avatars/${m.avatar}.svg`} alt=${T(m.name)} />${crown && html`<i class="crown"><${Icon} n="crown" size=${Math.max(12, size * 0.34)} /></i>`}</span>`; };

// The six states of the whole program. Everything else is translated into one of these.
export const STATES = { todo: ['শুরু হয়নি', 'Not started', 'grey'], doing: ['চলছে', 'Working', 'blue'], checking: ['পরীক্ষায়', 'Being checked', 'pink'], waiting: ['আপনার অপেক্ষায়', 'Waiting for you', 'orange'], blocked: ['আটকে', 'Stuck', 'red'], done: ['শেষ', 'Done', 'green'], cancelled: ['বাদ', 'Dropped', 'grey'] };
export const colorOf = (s) => STATES[s]?.[2] || 'grey';
export const State = ({ s, text }) => html`<span class=${`state s-${colorOf(s)}`}><i></i>${text || L(STATES[s][0], STATES[s][1])}</span>`;
export const jobState = (j) => ({ planning: 'doing', discussing: 'doing', plan_ready: 'waiting', running: 'doing', finishing: 'doing', paused: 'waiting', needs_you: 'blocked', done: 'done', stopped: 'cancelled' }[j?.status] || 'todo');
export const jobText = (j) => ({ planning: L('পরিকল্পনা হচ্ছে', 'Planning'), discussing: L('দল কথা বলছে', 'The team is talking'), plan_ready: L('পরিকল্পনা আপনার অপেক্ষায়', 'The plan waits for you'), running: L('কাজ চলছে', 'Working'), finishing: L('রিপোর্ট লেখা হচ্ছে', 'Writing the report'), paused: L('থামানো আছে', 'Paused'), needs_you: L('আটকে, সিদ্ধান্ত লাগবে', 'Stuck, needs your decision'), done: L('শেষ', 'Done'), stopped: L('বন্ধ করা', 'Closed') }[j?.status] || L('কাজ নেই', 'No work'));

/** The state of a whole group: what waits for the boss comes first. */
export function groupState(g, job) {
  const w = waiting(g.id);
  if (w.some((x) => x.type === 'approval')) return { s: 'waiting', text: L('আপনার অনুমতি লাগবে', 'Needs your OK') };
  if (w.some((x) => x.type === 'question')) return { s: 'waiting', text: L('আপনার উত্তর লাগবে', 'Needs your answer') };
  return { s: jobState(job), text: jobText(job) };
}

export const Button = ({ children, icon, kind = 'plain', small, ...p }) => html`<button type="button" class=${`btn ${kind} ${small ? 'small' : ''}`} ...${p}>${icon && html`<${Icon} n=${icon} size=${small ? 16 : 18} />`}${children && html`<span>${children}</span>`}</button>`;
/** A button that is busy until its work ends, so it can't be pressed twice. */
export function Do({ run, children, ...p }) {
  const [busy, set] = useState(false);
  return html`<${Button} ...${p} disabled=${busy || p.disabled} onClick=${async () => { set(true); try { await run(); } catch { /* said in a toast */ } set(false); }}>${children}<//>`;
}
export const Empty = ({ icon, title, children }) => html`<div class="empty"><${Icon} n=${icon} size=${30} /><h3>${title}</h3><div>${children}</div></div>`;
export const Field = ({ label, hint, children }) => html`<label class="field"><span class="label">${label}</span>${children}${hint && html`<span class="hint">${hint}</span>`}</label>`;
export const Check = ({ on, set, children, hint }) => html`<label class="check"><input type="checkbox" checked=${on} onChange=${(e) => set(e.target.checked)} /><span>${children}${hint && html`<small>${hint}</small>`}</span></label>`;

/** The tool's own words, folded away. */
export const Raw = ({ text }) => (text ? html`<details class="raw"><summary>${L('বিস্তারিত', 'Details')}</summary><pre>${text}</pre><${Button} small icon="copy" onClick=${() => copyText(text)}>${L('কপি', 'Copy')}<//></details>` : null);
const AI_PAGE = ['auth', 'signed_out', 'missing', 'old'];
/** What went wrong and what to press, for a stored "kind: words of the tool". */
export function Trouble({ t, name, before }) {
  const x = trouble(t, name);
  return html`<div class="trouble"><p class="alarm">${before ? `${before} ` : ''}${x.say}</p>${x.press && html`<p>${x.press}</p>`}${AI_PAGE.includes(x.kind) && html`<a class="btn plain small" href="#/ai"><${Icon} n="plug" size=${16} /><span>${L('AI সংযোগ খুলুন', 'Open AI connections')}</span></a>`}<${Raw} text=${x.raw} /></div>`;
}
/** Some members are on an AI that is not ready here. One press moves them all to one that is. */
export function NotReady({ members, move }) {
  const off = members.filter((m) => !works(m.engine));
  if (!off.length) return null;
  const to = readyAi(), list = [...new Set(off.map((m) => engine(m.engine).name))], names = list.join(', '), at = list.map(inBn).join(', ');
  return html`<div class="not-ready" role="status"><${Icon} n="alert" size=${22} /><p><b>${off.length === members.length ? L(`এই দলের সবাই ${at} আছে, যেটা এখনো চালু না।`, `Everybody in this team is on ${names}, which is not ready yet.`) : L(`${num(off.length)} জন সদস্য ${at} আছে, যেটা এখনো চালু না।`, `${off.length} member(s) are on ${names}, which is not ready yet.`)}</b> ${to ? L(`এই পিসিতে ${to.name} প্রস্তুত আছে।`, `${to.name} is ready on this computer.`) : L('যেকোনো একটা AI-তে সাইন ইন করলেই কাজ শুরু করা যায়।', 'Sign in to any one AI to start.')}</p>
    <div class="row wrap">${to && html`<${Do} kind="main" icon="check" run=${() => move(to.id)}>${L(`${off.length === members.length ? 'সবাইকে' : off.length > 1 ? 'এদের' : 'একে'} ${inBn(to.name)} দিন`, `Move ${off.length > 1 ? 'them' : 'it'} to ${to.name}`)}<//>`}<a class=${`btn ${to ? 'plain' : 'main'}`} href="#/ai"><${Icon} n="plug" size=${18} /><span>${to ? L(`${names} চালু করুন`, `Set up ${names}`) : L('AI-তে সাইন ইন করুন', 'Sign in to an AI')}</span></a></div></div>`;
}

/** `filled` is true when closing would lose what the boss wrote. */
export function Modal({ title, close, children, wide, foot, filled }) {
  const ref = useRef(), leave = useRef();
  leave.current = () => { if (!filled || confirm(L('যা লিখেছেন তা রাখা হয়নি। বন্ধ করবেন?', 'What you wrote is not saved. Close it?'))) close(); };
  useEffect(() => {
    const before = document.activeElement;
    ref.current.querySelector('input,textarea,select,button:not(.x)')?.focus();
    const f = (e) => { if (e.key === 'Escape' && [...document.querySelectorAll('.modal')].at(-1) === ref.current) leave.current(); };
    addEventListener('keydown', f);
    return () => { removeEventListener('keydown', f); before?.focus?.(); };
  }, []);
  return html`<div class="veil" onMouseDown=${(e) => e.target === e.currentTarget && leave.current()}><section ref=${ref} class=${`modal ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true" aria-label=${title}><header><h2>${title}</h2><button class="x" aria-label=${L('বন্ধ', 'Close')} onClick=${() => leave.current()}><${Icon} n="x" /></button></header><div class="modal-body">${children}</div>${foot && html`<footer>${foot}</footer>`}</section></div>`;
}

/** What an AI is doing at this moment, in words. Comes from its real run. */
export function actText(r) {
  if (!r) return '';
  const a = r.act;
  const k = { manage: L('আপনার কথা পড়ছে', 'Reading what you wrote'), discuss: L('পরিকল্পনা পড়ছে', 'Reading the plan'), direct: L('উত্তর লিখছে', 'Writing an answer'), work: L('কাজ শুরু করছে', 'Starting work'), check: L('পরীক্ষা করছে', 'Checking'), test: L('সাইট খুলছে', 'Opening the site'), report: L('রিপোর্ট লিখছে', 'Writing the report') }[r.kind];
  if (!a) return k;
  const t = a.text || '';
  return { write: L(`লিখছে: ${t}`, `Writing ${t}`), read: L(`পড়ছে: ${t}`, `Reading ${t}`), run: L(`চালাচ্ছে: ${t}`, `Running: ${t}`), search: L(`খুঁজছে: ${t}`, `Looking for ${t}`), web: L(`ওয়েবে দেখছে: ${t}`, `On the web: ${t}`), browser: browserText(t), hub: k, other: k }[a.tool] || k;
}
const browserText = (t) => {
  const [w, ...rest] = t.split(' '), x = rest.join(' ');
  return { open: L(`খুলছে: ${x}`, `Opening ${x}`), click: L(`চাপছে: ${x}`, `Pressing ${x}`), type: L(`লিখছে: ${x}`, `Typing ${x}`), choose: L(`বাছছে: ${x}`, `Choosing ${x}`), size: x === 'phone' ? L('ফোনের মাপে দেখছে', 'Looking at phone size') : L('বড় পর্দায় দেখছে', 'Looking at desktop size'), look: L('পাতা দেখছে', 'Looking at the page'), scroll: L('নিচে নামছে', 'Scrolling'), back: L('আগের পাতায় ফিরছে', 'Going back') }[w] || t;
};

/** What a member of a group is up to, as one of the six states. */
export function memberNow(g, id) {
  const r = runsNow((x) => x.groupId === g.id && x.memberId === id).at(-1);
  if (r) {
    const asks = db.approvals.some((a) => a.status === 'pending' && a.runId === r.id);
    return asks ? { s: 'waiting', text: L('আপনার অনুমতির অপেক্ষায়', 'Waiting for your OK'), run: r } : { s: ['check', 'test'].includes(r.kind) ? 'checking' : 'doing', text: actText(r), run: r };
  }
  const j = jobOf(g), mine = tasksOf(j).filter((t) => t.owner === id);
  const bad = mine.find((t) => t.status === 'blocked');
  if (bad) return { s: 'blocked', text: bad.title };
  const wait = mine.find((t) => t.status === 'waiting');
  if (wait) return { s: 'waiting', text: wait.title };
  const e = g.demo ? null : engine(member(id).engine);
  if (e && ['missing', 'signed_out', 'old'].includes(e.state)) return { s: 'blocked', text: L(`${e.name} প্রস্তুত নেই`, `${e.name} is not ready`) };
  const next = mine.find((t) => t.status === 'todo');
  if (next) return { s: 'todo', text: L(`এরপর: ${next.title}`, `Next: ${next.title}`) };
  return { s: 'todo', text: '', idle: true };
}

// ---- the office: one room per group. Everything in it comes from real runs. ----
const WALLS = ['#dfe8dc', '#dce6ee', '#f0e6d2', '#e8dfec', '#f1dfd8', '#d9ebe8'];
const wallOf = (g) => WALLS[Math.max(0, db.groups.indexOf(g)) % WALLS.length];

const Desk = ({ color, busy }) => html`<svg class=${`desk ${busy ? 'busy' : ''}`} viewBox="0 0 130 62" aria-hidden="true">
  <path d="M6 30h118v7H6z" fill="var(--wood)" /><path d="M12 37h7v25h-7zM111 37h7v25h-7z" fill="var(--wood2)" /><path d="M19 37h92v9H19z" fill="var(--wood2)" opacity=".55" />
  <path d="M40 6h50l4 24H36z" fill="#39474a" /><path d="M43.500 9h43l2.800 18H40.700z" fill="#4a5b5e" /><circle class="lamp" cx="65" cy="18" r="4.500" fill=${`var(--${color})`} />
  <path d="M100 18h11v12h-11z" fill="#f7f3ea" /><path d="M111 21c5 0 5 6 0 6" fill="none" stroke="#f7f3ea" stroke-width="2.500" />
</svg>`;

export function Room({ g, tall }) {
  const ids = [g.managerId, ...g.memberIds.filter((m) => m !== g.managerId)];
  const tasks = tasksOf(jobOf(g) || lastJob(g)).filter((t) => t.status !== 'cancelled');
  return html`<div class=${`room ${tall ? 'tall' : ''}`} style=${{ '--wall': wallOf(g) }}>
    <div class="wall" aria-hidden="true">
      <div class="window"><i></i></div>
      <div class="whiteboard">${tasks.length ? tasks.slice(0, 12).map((t) => html`<i class=${`s-${colorOf(t.status)}`}></i>`) : html`<span>${L('কাজ নেই', 'No work')}</span>`}</div>
      <div class="plant"><svg viewBox="0 0 40 60"><path d="M20 40C8 36 4 22 6 12c8 4 13 12 14 22 0-14 4-24 12-32 5 14 0 30-12 38z" fill="#5b8c5a" /><path d="M10 40h20l-3 18H13z" fill="#c8704d" /></svg></div>
    </div>
    <div class="desks">${ids.map((id) => {
      const n = memberNow(g, id), m = member(id);
      return html`<button class=${`seat s-${colorOf(n.s)} ${n.idle ? 'idle' : ''} ${n.run ? 'busy' : ''}`} onClick=${() => open(`#/person/${id}`)}>
        ${(n.run || ['waiting', 'blocked'].includes(n.s)) && html`<span class="bubble">${n.text}</span>`}
        <img class="sitter" src=${`avatars/${m.avatar}-cut.svg`} alt="" />
        <${Desk} color=${colorOf(n.s)} busy=${!!n.run} />
        <span class="plate">${id === g.managerId && html`<${Icon} n="crown" size=${13} />`}${T(m.name)}<small>${engine(engineOf(g, m)).name}</small></span>
      </button>`;
    })}</div>
  </div>`;
}

export function Progress({ tasks }) {
  const t = tasks.filter((x) => x.status !== 'cancelled');
  const done = t.filter((x) => x.status === 'done').length;
  return html`<div class="progress"><div class="bars" role="img" aria-label=${`${done}/${t.length}`}>${t.map((x) => html`<i class=${`s-${colorOf(x.status)}`} title=${x.title}></i>`)}</div><span>${L(`${num(t.length)}টার মধ্যে ${num(done)}টা শেষ`, `${done} of ${t.length} done`)}</span></div>`;
}

// ---- things that wait for the boss ----
const KIND = { command: ['run', 'একটা কমান্ড চালাতে চায়', 'wants to run a command'], delete: ['x', 'ফাইল মুছতে চায়', 'wants to delete files'], browser: ['browser', 'ব্রাউজারে একটা কাজ করতে চায়', 'wants to do something in the browser'], web: ['web', 'একটা পাতা খুলতে চায়', 'wants to open a page'] };
export function Approval({ a }) {
  const m = member(a.memberId), k = KIND[a.kind] || KIND.command;
  const [all, setAll] = useState(false);
  const n = a.kind === 'delete' ? a.detail.split('\n').length : 0;
  return html`<article class="wait-card">
    <header><${Avatar} id=${a.memberId} size=${38} /><div><strong>${T(m.name)}</strong> ${a.kind === 'delete' ? L(`${num(n)}টা ফাইল মুছতে চায়`, `wants to delete ${n} file(s)`) : L(k[1], k[2])}<small>${group(a.groupId)?.name}${a.taskId ? `, ${db.tasks.find((t) => t.id === a.taskId)?.title || ''}` : ''}</small></div></header>
    ${a.kind !== 'delete' && html`<p>${reason(a.title)}</p>`}
    ${a.detail && html`<pre>${a.detail}</pre>`}
    ${a.kind === 'delete' && html`<p class="hint">${L('মুছলেও "ফাইল আর প্রিভিউ" থেকে ফেরত আনা যাবে।', 'Deleted files can be brought back from "Files and preview".')}</p>`}
    ${a.canRemember && html`<${Check} on=${all} set=${setAll}>${a.kind === 'command' ? L(`এই গ্রুপে "${(a.data?.programs || []).join(', ')}" আর জিজ্ঞেস করতে হবে না`, `Don't ask again for "${(a.data?.programs || []).join(', ')}" in this group`) : L('এই কাজে একই জিনিস আর জিজ্ঞেস করতে হবে না', "Don't ask again for the same thing in this job")}<//>`}
    <footer><${Do} kind="main" icon="check" run=${() => act(`approvals/${a.id}`, { ok: true, remember: all })}>${a.kind === 'delete' ? L('মুছুক', 'Delete them') : L('অনুমতি দিলাম', 'Allow')}<//><${Do} icon="x" run=${() => act(`approvals/${a.id}`, { ok: false })}>${a.kind === 'delete' ? L('ফাইল থাকুক', 'Keep them') : L('না', 'No')}<//></footer>
  </article>`;
}

export function WaitItem({ w }) {
  const g = group(w.groupId);
  if (w.type === 'approval') return html`<${Approval} a=${w.a} />`;
  const card = (title, text, foot, s = 'orange') => html`<article class=${`wait-card s-${s}`}><header><${Avatar} id=${g.managerId} size=${38} crown /><div><strong>${title}</strong><small>${g.name}</small></div></header>${text && html`<p>${text}</p>`}<footer>${foot}</footer></article>`;
  const look = (tab = '') => html`<${Button} icon="right" onClick=${() => open(`#/group/${g.id}${tab}`)}>${L('খুলে দেখুন', 'Open')}<//>`;
  if (w.type === 'plan') return card(L('পরিকল্পনা তৈরি, আপনি দেখলেই কাজ শুরু', 'The plan is ready to start when you agree'), `${w.job.title}: ${L(`${num(tasksOf(w.job).length)}টা কাজ`, `${tasksOf(w.job).length} pieces`)}`, html`<${Do} kind="main" icon="check" run=${() => act(`jobs/${w.job.id}/approve`)}>${L('ঠিক আছে, শুরু করো', 'OK, start')}<//>${look()}`);
  if (w.type === 'question') return card(L('ম্যানেজার একটা প্রশ্ন করেছে', 'The manager has a question'), db.messages.filter((m) => m.groupId === g.id && m.kind === 'question').at(-1)?.text, look());
  if (w.type === 'paused') return card(L('কাজ থামানো আছে', 'The work is paused'), `${w.job.title}${w.job.why === 'restart' ? `. ${L('AI Hub বন্ধ হয়েছিল।', 'AI Hub was closed.')}` : ''}`, html`<${Do} kind="main" icon="play" run=${() => act(`jobs/${w.job.id}/resume`)}>${L('আবার চালাও', 'Go on')}<//>${look()}`);
  if (w.type === 'drafts') return card(L(`${num(w.n)}টা খসড়া তৈরি`, `${w.n} draft(s) ready`), L('দেখে নিজে পাঠাবেন।', 'You look at them and send them yourself.'), html`<${Button} kind="main" icon="mail" onClick=${() => open('#/drafts')}>${L('খসড়া দেখুন', 'See drafts')}<//>`);
  const stuck = tasksOf(w.job).filter((t) => t.status === 'blocked');
  return card(w.job.why === 'max_runs' ? L('অনেকবার AI চলেছে, আরও চলবে?', 'Many AI runs used. Go on?') : L('কাজ আটকে গেছে', 'The work is stuck'), stuck.length ? `${stuck[0].title}: ${problem(stuck[0].why)}` : w.job.title, html`<${Do} kind="main" icon="play" run=${() => act(`jobs/${w.job.id}/resume`)}>${L('আরেকবার চেষ্টা', 'Try again')}<//>${look('/board')}`, 'red');
}

// ---- one piece of work, opened ----
export function TaskView({ id, close }) {
  const t = db.tasks.find((x) => x.id === id);
  const [note, setNote] = useState('');
  const [run, setRun] = useState(null);
  if (!t) return null;
  const g = group(t.groupId), runs = db.runs.filter((r) => r.taskId === t.id);
  const files = t.diff ? [...t.diff.added.map((f) => [f, '+']), ...t.diff.changed.map((f) => [f, '~']), ...t.diff.deleted.map((f) => [f, '-'])] : [];
  const free = ['todo', 'blocked'].includes(t.status);
  const doIt = (b) => act(`tasks/${t.id}`, b).then(() => setNote(''));
  return html`<${Modal} title=${t.title} close=${close} wide foot=${free && html`<${Do} kind="main" icon="play" disabled=${t.status !== 'blocked' && !note} run=${() => doIt(t.status === 'blocked' ? { note, action: 'retry' } : { note })}>${t.status === 'blocked' ? L('আবার চেষ্টা করো', 'Try again') : L('নোটটা দাও', 'Give the note')}<//><${Do} icon="x" run=${() => doIt({ action: 'cancel' }).then(close)}>${L('এই কাজটা বাদ', 'Drop this piece')}<//>`}>
    <div class="row wrap"><${State} s=${t.status} text=${t.notBefore > Date.now() && t.status === 'todo' ? L(`${clock(t.notBefore)}-এ শুরু হবে`, `Starts at ${clock(t.notBefore)}`) : ''} />
      <span class="who"><${Avatar} id=${t.owner} size=${26} />${T(member(t.owner).name)} ${L('করছে', 'does it')}</span>
      ${t.checker ? html`<span class="who"><${Avatar} id=${t.checker} size=${26} />${T(member(t.checker).name)} ${L('পরীক্ষা করছে', 'checks it')}</span>` : html`<span class="hint">${L('ফল সোজা টেস্ট রিপোর্টে', 'The result is a test report')}</span>`}
      ${t.returns > 0 && html`<span class="hint">${L(`${num(t.returns)} বার ফেরত এসেছে`, `came back ${t.returns} time(s)`)}</span>`}</div>
    ${t.why && t.why !== 'limit' && html`<${Trouble} t=${t.why} />`}
    <dl class="facts"><dt>${L('কী করতে হবে', 'What to do')}</dt><dd>${t.details}</dd><dt>${L('কী হলে শেষ', 'Done when')}</dt><dd>${t.done_when}</dd>
      ${t.result && html`<dt>${L('যে করেছে তার কথা', 'The maker says')}</dt><dd>${t.result}</dd>`}${t.checkSays && html`<dt>${L('পরীক্ষকের কথা', 'The checker says')}</dt><dd>${t.checkSays}</dd>`}
      ${files.length > 0 && html`<dt>${L('ফাইল', 'Files')}</dt><dd class="files">${files.map(([f, s]) => html`<code class=${s === '+' ? 'add' : s === '-' ? 'cut' : ''}>${s} ${f}</code>`)}</dd>`}</dl>
    ${free && html`<${Field} label=${L('যে কাজটা করবে তাকে নোট', 'A note for the one who does it')}><textarea rows="2" value=${note} onInput=${(e) => setNote(e.target.value)}></textarea><//>`}
    ${runs.length > 0 && html`<h3>${L('কতবার চলেছে', 'Runs')}</h3><ul class="runs">${runs.map((r) => html`<li><button onClick=${() => setRun(run === r.id ? null : r.id)}><${Avatar} id=${r.memberId} size=${26} /><span>${T(member(r.memberId).name)}, ${engine(r.engine).name}</span><span class="hint">${when(r.startedAt)}, ${since(r.startedAt, r.endedAt || Date.now())}</span><span class="hint">${r.status === 'running' ? actText(r) : r.status === 'ok' ? '' : problem(r.problem, engine(r.engine).name)}</span></button>${run === r.id && html`<${RunLog} id=${r.id} />`}</li>`)}</ul>`}
  <//>`;
}

const LOG = { prompt: ['যা বলা হয়েছে', 'What it was told'], text: ['কথা', 'Said'], read: ['পড়েছে', 'Read'], write: ['লিখেছে', 'Wrote'], run: ['কমান্ড', 'Command'], search: ['খোঁজ', 'Search'], web: ['ওয়েব', 'Web'], browser: ['ব্রাউজার', 'Browser'], hub: ['AI Hub-এর টুল', 'AI Hub tool'], lock: ['তালা আটকেছে', 'Stopped by the lock'], answer: ['শেষ উত্তর', 'Final answer'], error: ['সমস্যা', 'Problem'], other: ['অন্য', 'Other'] };
export function RunLog({ id }) {
  const [rows, set] = useState(null);
  useEffect(() => {
    call('GET', `runs/${id}/log`).then(set);
    const f = (e) => e.run === id && set((r) => [...(r || []), e]);
    logSubs.add(f);
    return () => logSubs.delete(f);
  }, [id]);
  if (!rows) return null;
  return html`<ol class="log">${rows.map((r) => html`<li class=${r.type}><time>${clock(r.ts)}</time><b>${L(...(LOG[r.type] || LOG.other))}</b>${r.text.length > 220 ? html`<details><summary>${r.text.slice(0, 160)}…</summary><pre>${r.text}</pre></details>` : html`<span>${r.text}</span>`}</li>`)}</ol>`;
}

// ---- choosing a folder on this computer ----
export function FolderPicker({ start, choose, close }) {
  const [at, set] = useState(null);
  const see = (p) => call('GET', `folders?path=${encodeURIComponent(p || '')}`).then(set);
  useEffect(() => { see(start); }, []);
  if (!at) return null;
  const ok = at.path && !at.problem;
  return html`<${Modal} title=${L('ফোল্ডার বাছুন', 'Choose a folder')} close=${close} foot=${html`<${Button} kind="main" icon="check" disabled=${!ok} onClick=${() => { choose(at.path); close(); }}>${L('এই ফোল্ডারটাই', 'Use this folder')}<//>`}>
    <div class="path">${at.path || L('এই কম্পিউটার', 'This computer')}</div>
    ${at.path && at.problem && html`<p class="hint">${folderText(at.problem)}</p>`}
    <ul class="folders">${at.up !== null && html`<li><button onClick=${() => see(at.up)}><${Icon} n="back" size=${18} />${L('এক ধাপ উপরে', 'Up')}</button></li>`}${at.folders.map((f) => html`<li key=${f.path}><button onClick=${() => see(f.path)}><${Icon} n="folder" size=${18} />${f.name}</button></li>`)}${!at.folders.length && html`<li class="hint">${L('ভেতরে আর ফোল্ডার নেই।', 'No folders inside.')}</li>`}</ul>
  <//>`;
}

export const copyText = async (t) => { try { await navigator.clipboard.writeText(t); toast(L('কপি হয়েছে।', 'Copied.')); } catch { toast(L('কপি হলো না। লেখাটা নিজে বেছে নিন।', 'Copying did not work. Select the text yourself.')); } };
export { toast, errorText, post, go, isBn };
