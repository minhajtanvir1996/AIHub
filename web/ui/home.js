// The first page: what waits for the boss, what each team is doing, how the AIs are, what got done today.
import { html, useState, db, L, T, num, clock, since, member, group, engine, jobOf, lastJob, tasksOf, runsNow, waiting, today, works, Icon, open } from './lib.js';
import { Avatar, Button, Empty, Progress, Room, State, WaitItem, TaskView, groupState } from './parts.js';
import { NewGroup } from './group-form.js';

export function headline() {
  const busy = db.groups.filter((g) => runsNow((r) => r.groupId === g.id).length).length;
  const w = waiting().length;
  const stuck = db.tasks.filter((t) => t.status === 'blocked' && jobOf(group(t.groupId) || {})).length;
  const a = busy ? L(`${num(busy)}টা টিম কাজ করছে`, `${busy} team(s) at work`) : L('এখন কেউ কাজ করছে না', 'Nobody is working right now');
  const b = w ? L(`${num(w)}টা জিনিস আপনার অপেক্ষায়`, `${w} thing(s) wait for you`) : L('আপনার অপেক্ষায় কিছু নেই', 'nothing waits for you');
  return [`${a}, ${b}${stuck ? L(`, ${num(stuck)}টা আটকে`, `, ${stuck} stuck`) : ''}.`, w > 0];
}

function GroupCard({ g }) {
  const j = jobOf(g), shown = j || lastJob(g), tasks = tasksOf(shown);
  const next = j && tasks.find((t) => t.status === 'todo');
  return html`<article class="group-card">
    <header><div><h3><a href=${`#/group/${g.id}`}>${g.name}</a>${g.demo && html`<span class="tag">${L('ডেমো', 'Demo')}</span>`}</h3><p>${shown ? shown.title : g.purpose}</p></div><${State} ...${groupState(g, j)} /></header>
    <${Room} g=${g} />
    <footer>${tasks.length > 0 ? html`<${Progress} tasks=${tasks} />` : html`<span class="hint">${L(`ম্যানেজার ${T(member(g.managerId).name)}-কে কাজ বলুন`, `Tell ${T(member(g.managerId).name)}, the manager, what to do`)}</span>`}
      ${next && html`<span class="next">${L('এরপর', 'Next')}: ${next.title} <span class="hint">(${T(member(next.owner).name)})</span></span>`}
      <${Button} small icon="right" onClick=${() => open(`#/group/${g.id}`)}>${L('গ্রুপে যান', 'Open group')}<//></footer>
  </article>`;
}

function Engines() {
  return html`<section class="panel"><h2>${L('AI-দের অবস্থা', 'The AIs')}</h2><ul class="engines-mini">${db.engines.filter((e) => e.id !== 'demo').map((e) => {
    const runs = db.runs.filter((r) => r.engine === e.id && today(r.startedAt)), now = runs.filter((r) => r.status === 'running').length;
    return html`<li><a href="#/ai"><b>${e.name}</b><span>${engineState(e, now)}</span><small>${runs.length ? L(`আজ ${num(runs.length)} বার চলেছে`, `${runs.length} run(s) today`) : works(e.id) ? '' : L('সাইন ইন করুন', 'Sign in')}</small></a></li>`;
  })}</ul></section>`;
}
export function engineState(e, now = 0) {
  if (e.setup && e.setup.step !== 'failed') return html`<${State} s="doing" text=${e.setup.step === 'sign' ? L('সাইন ইনের অপেক্ষায়', 'Waiting for your sign-in') : L('চালু হচ্ছে', 'Being set up')} />`;
  if (now) return html`<${State} s="doing" text=${L(`${num(now)}টা কাজ করছে`, `${now} working`)} />`;
  if (e.limitUntil > Date.now()) return html`<${State} s="waiting" text=${L(`লিমিট শেষ, ${clock(e.limitUntil)}-এ ফিরবে`, `Limit used up until ${clock(e.limitUntil)}`)} />`;
  if (e.state === 'ready' && e.tried === 'failed') return html`<${State} s="blocked" text=${L('উত্তর দেয়নি', 'Did not answer')} />`;
  return { ready: html`<${State} s="done" text=${L('প্রস্তুত', 'Ready')} />`, unknown: html`<${State} s="todo" text=${L('আছে, চালিয়ে দেখা হয়নি', 'There, not tried yet')} />`, missing: html`<${State} s="todo" text=${L('চালু করা হয়নি', 'Not set up')} />`, signed_out: html`<${State} s="blocked" text=${L('সাইন ইন করা নেই', 'Not signed in')} />`, old: html`<${State} s="blocked" text=${L('আপডেট লাগবে', 'Needs an update')} />` }[e.state];
}

export function Home() {
  const [task, setTask] = useState(null);
  const [add, setAdd] = useState(false);
  const wait = waiting();
  const done = db.tasks.filter((t) => t.status === 'done' && today(t.doneAt)).sort((a, b) => b.doneAt - a.doneAt);
  if (!db.groups.length) return html`<${Welcome} add=${() => setAdd(true)} />${add && html`<${NewGroup} close=${() => setAdd(false)} />`}`;
  const order = [...db.groups].sort((a, b) => (jobOf(b) ? 1 : 0) - (jobOf(a) ? 1 : 0));
  return html`<div class="home">
    ${wait.length > 0 && html`<section class="waits"><h2>${L('আপনার অপেক্ষায়', 'Waiting for you')}</h2><div class="wait-grid">${wait.map((w) => html`<${WaitItem} w=${w} key=${w.a?.id || w.job?.id || w.groupId + w.type} />`)}</div></section>`}
    <section class="teams"><header class="head"><h2>${L('আপনার অফিস', 'Your office')}</h2><${Button} icon="plus" onClick=${() => setAdd(true)}>${L('নতুন গ্রুপ', 'New group')}<//></header>
      ${order.map((g) => html`<${GroupCard} g=${g} key=${g.id} />`)}</section>
    <div class="side-by-side"><${Engines} />
      <section class="panel"><h2>${L('আজ যা শেষ হলো', 'Finished today')}</h2>${done.length ? html`<ul class="done-list">${done.slice(0, 12).map((t) => html`<li><button onClick=${() => setTask(t.id)}><${Avatar} id=${t.owner} size=${30} /><span>${t.title}<small>${group(t.groupId)?.name}</small></span><time>${clock(t.doneAt)}</time></button></li>`)}</ul>` : html`<p class="hint">${L('আজ এখনো কিছু শেষ হয়নি। অন্য AI পাস না করলে এখানে আসে না।', 'Nothing yet today. Work shows up here only after another AI has passed it.')}</p>`}</section></div>
    ${task && html`<${TaskView} id=${task} close=${() => setTask(null)} />`}${add && html`<${NewGroup} close=${() => setAdd(false)} />`}
  </div>`;
}

function Welcome({ add }) {
  const real = db.engines.filter((e) => e.id !== 'demo' && e.state === 'ready');
  return html`<div class="welcome">
    <div class="crew">${['disha', 'tuli', 'rup', 'bhit', 'nirikh', 'prohori', 'sondhan', 'kolom', 'chithi', 'chhobi', 'hishab', 'sohayok'].map((id) => html`<${Avatar} id=${id} size=${72} />`)}</div>
    <h2>${L('আপনার অফিসে ১২ জন তৈরি। প্রথম টিমটা সাজান।', 'Twelve members are ready. Put your first team together.')}</h2>
    <p>${L('একটা গ্রুপ খুলুন, ম্যানেজার বাছুন, একটা ফোল্ডার দিন। তারপর ম্যানেজারকে কাজ বলুন, সে বাকিদের ভাগ করে দেবে।', 'Open a group, choose its manager and give it a folder. Then tell the manager what you want, and the manager splits the work.')}</p>
    <div class="row wrap"><${Button} kind=${real.length ? 'plain' : 'main'} icon="plug" onClick=${() => open('#/ai')}>${real.length ? L('AI সংযোগ দেখুন', 'See AI connections') : L('আগে একটা AI-তে সাইন ইন করুন', 'First sign in to an AI')}<//><${Button} kind=${real.length ? 'main' : 'plain'} icon="plus" onClick=${add}>${L('প্রথম গ্রুপ খুলুন', 'Open the first group')}<//></div>
    <p class="hint">${real.length ? L(`প্রস্তুত আছে: ${real.map((e) => e.name).join(', ')}।`, `Ready: ${real.map((e) => e.name).join(', ')}.`) : L('সাইন ইন ছাড়া আগে দেখে নিতে চাইলে গ্রুপ খোলার সময় ডেমো AI বাছুন।', 'To look around without a sign-in, choose the demo AI when you open a group.')}</p>
  </div>`;
}
