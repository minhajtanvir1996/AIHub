// One group: chat, work board, files and preview, team and rules.
import { html, useEffect, useRef, useState, db, L, T, num, clock, day, when, member, group, engineOf, engine, jobOf, lastJob, tasksOf, runsNow, waiting, act, go, call, noteText, readyAi, inBn, toast, trouble, Icon, open } from './lib.js';
import { Approval, Avatar, Button, Do, Empty, NotReady, Progress, Raw, Room, State, TaskView, WaitItem, STATES, actText, colorOf, groupState, memberNow } from './parts.js';
import { TeamAndRules } from './group-form.js';

export function Group({ id, tab = 'chat' }) {
  const g = group(id);
  const [task, setTask] = useState(null);
  if (!g) return html`<${Empty} icon="group" title=${L('এই গ্রুপটা নেই', 'This group does not exist')} />`;
  const j = jobOf(g), shown = j || lastJob(g), tasks = tasksOf(shown);
  const tabs = [['chat', L('চ্যাট', 'Chat')], ['board', L('কাজের বোর্ড', 'Work board')], ['files', L('ফাইল আর প্রিভিউ', 'Files and preview')], ['team', L('দল ও নিয়ম', 'Team and rules')]];
  return html`<div class=${`group-page tab-${tab}`}>
    <header class="group-head"><div class="row"><${Avatar} id=${g.managerId} size=${52} crown /><div><p class="hint">${L('ম্যানেজার', 'Manager')}: ${T(member(g.managerId).name)}</p><b>${shown ? shown.title : g.purpose || L('নতুন গ্রুপ', 'New group')}</b></div></div>
      <div class="row wrap"><${State} ...${groupState(g, j || shown)} />${tasks.length > 0 && html`<${Progress} tasks=${tasks} />`}
        ${j && ['running', 'discussing', 'planning', 'finishing'].includes(j.status) && html`<${Do} small icon="stop" run=${() => act(`jobs/${j.id}/stop`)}>${L('এই কাজ থামাও', 'Stop this job')}<//>`}
        ${j && ['paused', 'needs_you'].includes(j.status) && html`<${Do} small kind="main" icon="play" run=${() => act(`jobs/${j.id}/resume`)}>${L('আবার চালাও', 'Go on')}<//><${Do} small icon="x" run=${() => act(`jobs/${j.id}/close`)}>${L('কাজটা বন্ধ', 'Close the job')}<//>`}</div></header>
    <nav class="tabs">${tabs.map(([k, t]) => html`<a href=${`#/group/${id}/${k}`} class=${k === tab ? 'on' : ''} aria-current=${k === tab ? 'page' : null}>${t}</a>`)}</nav>
    ${g.demo && readyAi() && tab === 'chat' && html`<div class="not-ready calm"><${Icon} n="play" size=${22} /><p><b>${L('এই গ্রুপ এখন ডেমো AI দিয়ে চলে, আপনার কথা বোঝে না।', 'This group runs with the demo AI, which does not understand you.')}</b> ${L(`${readyAi().name} প্রস্তুত আছে।`, `${readyAi().name} is ready.`)}</p><${Do} kind="main" icon="check" disabled=${!!j} run=${() => act(`groups/${id}/move-ai`, { to: readyAi().id, real: true })}>${L('আসল AI দিয়ে চালান', 'Use the real AI')}<//></div>`}
    ${!g.demo && tab !== 'team' && html`<${NotReady} members=${g.memberIds.map(member)} move=${async (to) => { const r = await act(`groups/${id}/move-ai`, { to }); toast(L(`${num(r.moved)} জন এখন ${inBn(engine(to).name)}।`, `${r.moved} member(s) now use ${engine(to).name}.`)); }} />`}
    ${tab === 'chat' && html`<${Chat} g=${g} openTask=${setTask} key=${id} />`}
    ${tab === 'board' && html`<${Room} g=${g} tall /><${Board} tasks=${tasks} openTask=${setTask} empty=${L('এখনো কাজ নেই। চ্যাটে ম্যানেজারকে বলুন কী লাগবে।', 'No work yet. Tell the manager in the chat what you need.')} />`}
    ${tab === 'files' && html`<${Files} g=${g} key=${id} />`}
    ${tab === 'team' && html`<${TeamAndRules} g=${g} key=${id} />`}
    ${task && html`<${TaskView} id=${task} close=${() => setTask(null)} />`}
  </div>`;
}

const COLS = [['todo', 'blocked'], ['doing'], ['checking'], ['waiting'], ['done']];
export function Board({ tasks, openTask, showGroup, empty }) {
  const list = tasks.filter((t) => t.status !== 'cancelled');
  if (!list.length) return html`<${Empty} icon="board" title=${L('বোর্ড খালি', 'The board is empty')}>${empty}<//>`;
  return html`<div class="board">${COLS.map((states) => {
    const mine = list.filter((t) => states.includes(t.status)).sort((a, b) => (b.status === 'blocked') - (a.status === 'blocked'));
    const [bn, en, c] = STATES[states[0]];
    return html`<section class=${`col s-${c}`}><h3><i></i>${L(bn, en)}<span>${num(mine.length)}</span></h3>${mine.map((t) => html`<button key=${t.id} class=${`task s-${colorOf(t.status)}`} onClick=${() => openTask(t.id)}>
      <b>${t.title}</b>${showGroup && html`<small>${group(t.groupId)?.name}</small>`}
      ${t.status === 'blocked' && html`<${State} s="blocked" />`}
      <span class="hands"><${Avatar} id=${t.owner} size=${28} /><span>${T(member(t.owner).name)}</span>${t.checker && html`<${Icon} n="right" size=${13} /><${Avatar} id=${t.checker} size=${28} /><span>${T(member(t.checker).name)}</span>`}</span>
      ${t.returns > 0 && html`<small class="back">${L(`${num(t.returns)} বার ফেরত`, `returned ${t.returns}×`)}</small>`}
    </button>`)}</section>`;
  })}</div>`;
}

// ---- chat ----
function Plan({ m, openTask }) {
  const j = db.jobs.find((x) => x.id === m.jobId), tasks = tasksOf(j), g = group(m.groupId);
  const newest = db.messages.filter((x) => x.jobId === m.jobId && x.kind === 'plan').at(-1)?.id === m.id;
  if (!j || !newest || !tasks.length) return null;
  const edit = j.status === 'plan_ready', ids = g.memberIds;
  const choose = (t, k) => html`<select value=${t[k] || ''} aria-label=${k === 'owner' ? L('কে করবে', 'Who does it') : L('কে পরীক্ষা করবে', 'Who checks it')} onChange=${(e) => go(`tasks/${t.id}`, { [k]: e.target.value })}>${ids.filter((i) => i !== t[k === 'owner' ? 'checker' : 'owner']).map((i) => html`<option value=${i}>${T(member(i).name)}</option>`)}</select>`;
  return html`<div class="plan"><table><thead><tr><th>${L('কাজ', 'Work')}</th><th>${L('কে করবে', 'Who does it')}</th><th>${L('কে পরীক্ষা করবে', 'Who checks')}</th></tr></thead><tbody>${tasks.filter((t) => t.status !== 'cancelled').map((t) => html`<tr>
      <td><button onClick=${() => openTask(t.id)}>${t.title}</button>${t.after.length > 0 && html`<small>${L('আগে শেষ হতে হবে', 'After')}: ${t.after.map((k) => tasks.find((x) => x.key === k)?.title).filter(Boolean).join(', ')}</small>`}</td>
      <td><span class="who"><${Avatar} id=${t.owner} size=${26} />${edit ? choose(t, 'owner') : T(member(t.owner).name)}</span></td>
      <td>${t.checker ? html`<span class="who"><${Avatar} id=${t.checker} size=${26} />${edit ? choose(t, 'checker') : T(member(t.checker).name)}</span>` : html`<span class="hint">${L('টেস্ট রিপোর্ট', 'Test report')}</span>`}</td></tr>`)}</tbody></table>
    ${edit && html`<footer><${Do} kind="main" icon="check" run=${() => act(`jobs/${j.id}/approve`)}>${L('ঠিক আছে, শুরু করো', 'OK, start')}<//><${Do} icon="x" run=${() => act(`jobs/${j.id}/close`)}>${L('বাদ দাও', 'Drop it')}<//><span class="hint">${L('বদল চাইলে নিচে লিখুন, বা নাম বদলে দিন।', 'To change it, write below or pick other names.')}</span></footer>`}</div>`;
}

const MARK = { question: ['আপনার উত্তর চাই', 'Needs your answer', 'orange'], objection: ['আপত্তি', 'Objection', 'orange'], pass: ['পাস', 'Passed', 'green'], fail: ['ফেরত', 'Sent back', 'red'], report: ['রিপোর্ট', 'Report', 'green'], plan: ['পরিকল্পনা', 'Plan', 'blue'], stuck: ['আটকে', 'Stuck', 'red'], handoff: ['অন্য টিম থেকে', 'From another team', 'blue'] };
function Note({ m }) {
  const d = m.data || {}, x = ['manager_failed', 'member_failed', 'blocked'].includes(m.code) ? trouble(d.error || d.why, d.engine) : null;
  return html`<li class=${`note ${m.code || ''}`}><div><span>${noteText(m)}</span>${x?.press && html`<p>${x.press}</p>`}${x && html`<${Raw} text=${x.raw} />`}</div><time>${clock(m.createdAt)}</time></li>`;
}
function Message({ m, prev, openTask }) {
  if (m.from === 'system') return html`<${Note} m=${m} />`;
  const me = m.from === 'boss', who = member(m.from), mark = MARK[m.kind], t = m.taskId && db.tasks.find((x) => x.id === m.taskId);
  const same = prev && prev.from === m.from && m.createdAt - prev.createdAt < 120000 && !mark;
  const g = group(m.groupId);
  return html`<li class=${`msg ${me ? 'me' : ''} ${same ? 'same' : ''}`}>
    ${!me && html`<span class="pic">${!same && html`<${Avatar} id=${m.from} size=${40} crown=${g?.managerId === m.from} />`}</span>`}
    <div class="bubble">${!same && html`<header>${me ? html`<b>${L('আপনি', 'You')}</b>` : html`<a href=${`#/person/${m.from}`}><b>${T(who.name)}</b></a><span>${T(who.title)}</span>`}${mark && html`<em class=${`s-${mark[2]}`}>${L(mark[0], mark[1])}</em>`}<time>${clock(m.createdAt)}</time></header>`}
      <p>${m.text}</p>${t && m.kind !== 'plan' && html`<button class="link" onClick=${() => openTask(t.id)}>${t.title}</button>`}${m.reportId && m.kind === 'report' && html`<a class="link" href=${`#/tests/${m.reportId}`}>${L('টেস্ট রিপোর্ট খুলুন', 'Open the test report')}</a>`}
      ${m.kind === 'plan' && html`<${Plan} m=${m} openTask=${openTask} />`}</div></li>`;
}

function Chat({ g, openTask }) {
  const msgs = db.messages.filter((m) => m.groupId === g.id);
  const end = useRef(), box = useRef(), input = useRef();
  const [text, setText] = useState('');
  const near = useRef(true);
  useEffect(() => { if (near.current) end.current?.scrollIntoView({ block: 'end' }); }, [msgs.length, runsNow((r) => r.groupId === g.id).length]);
  const talking = runsNow((r) => r.groupId === g.id);
  const asks = waiting(g.id).filter((w) => w.type === 'approval');
  const send = () => { const t = text.trim(); if (!t) return; setText(''); near.current = true; go(`groups/${g.id}/say`, { text: t }); };
  const ids = [g.managerId, ...g.memberIds.filter((m) => m !== g.managerId)];
  const at = text.match(/(?:^|\s)@(\S*)$/);
  const putName = (m) => { setText(text.replace(/@(\S*)$/, `@${T(m.name)} `)); input.current.focus(); };
  const starts = starters(g);
  let last = '';
  return html`<div class="chat-page">
    <div class="chat"><ol class="messages" ref=${box} onScroll=${(e) => { const b = e.target; near.current = b.scrollHeight - b.scrollTop - b.clientHeight < 120; }}>
      ${!msgs.length && html`<li class="first"><${Avatar} id=${g.managerId} size=${84} crown /><h3>${L(`${T(member(g.managerId).name)} আপনার কথার অপেক্ষায়`, `${T(member(g.managerId).name)} is ready for you`)}</h3><p>${L('কী লাগবে সহজ কথায় লিখুন। ম্যানেজার ভাগ করে দেবে, দল কথা বলবে, আপনি ঠিক আছে বললে কাজ শুরু।', 'Write what you need in your own words. The manager splits it, the team talks, and work starts when you say OK.')}</p><div class="starters">${starts.map((s) => html`<button onClick=${() => { setText(s); input.current.focus(); }}>${s}</button>`)}</div></li>`}
      ${msgs.map((m, i) => { const d = day(m.createdAt), head = d !== last; last = d; return html`${head && html`<li class="day"><span>${d}</span></li>`}<${Message} m=${m} prev=${head ? null : msgs[i - 1]} openTask=${openTask} key=${m.id} />`; })}
      ${talking.map((r) => html`<li class="msg typing" key=${r.id}><span class="pic"><${Avatar} id=${r.memberId} size=${40} /></span><div class="bubble"><span class="dots"><i></i><i></i><i></i></span><span><b>${T(member(r.memberId).name)}</b> ${actText(r)}</span></div></li>`)}
      ${asks.map((w) => html`<li class="ask-in-chat"><${Approval} a=${w.a} /></li>`)}
      <li ref=${end} class="end"></li></ol>
      <form class="composer" onSubmit=${(e) => { e.preventDefault(); send(); }}>
        ${at && html`<div class="mention">${ids.map(member).filter((m) => T(m.name).toLowerCase().startsWith(at[1].toLowerCase())).map((m) => html`<button type="button" onClick=${() => putName(m)}><${Avatar} id=${m.id} size=${26} />${T(m.name)}</button>`)}</div>`}
        <textarea ref=${input} rows=${Math.min(7, Math.max(1, text.split('\n').length))} value=${text} placeholder=${L('ম্যানেজারকে লিখুন, বা @নাম দিয়ে কাউকে সরাসরি', 'Write to the manager, or @name for one member')} aria-label=${L('মেসেজ', 'Message')} onInput=${(e) => setText(e.target.value)} onKeyDown=${(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); } }}></textarea>
        <button class="send" aria-label=${L('পাঠান', 'Send')} disabled=${!text.trim()}><${Icon} n="send" /></button></form></div>
    <aside class="now"><h3>${L('এখন কে কী করছে', 'Who is doing what')}</h3><ul>${ids.map((id) => { const n = memberNow(g, id), m = member(id); return html`<li><a href=${`#/person/${id}`}><${Avatar} id=${id} size=${38} crown=${id === g.managerId} ring=${colorOf(n.s)} /><span><b>${T(m.name)}</b><small>${n.text || L('ফাঁকা', 'Free')}</small></span></a></li>`; })}</ul></aside>
  </div>`;
}
function starters(g) {
  const ms = g.memberIds.map(member), has = (id) => ms.some((m) => m.from === id), can = (k) => ms.some((m) => m.can?.[k]);
  if (has('sondhan')) return [L('ওয়েবসাইট ডিজাইনের জন্য বিদেশে ১০টা সম্ভাব্য ক্লায়েন্ট খোঁজো', 'Find 10 possible clients abroad for website design'), L('এই সপ্তাহের জন্য ৩টা ফেসবুক পোস্ট লেখো', 'Write 3 Facebook posts for this week')];
  if (has('rup')) return [L('একটা রেস্টুরেন্টের ওয়েবসাইট বানাও: মেনু, টেবিল বুকিং, ফোনে সুন্দর দেখাবে', 'Build a restaurant website: menu, table booking, good on a phone'), L('এই ফোল্ডারের কোড দেখে ভুলগুলো খুঁজে ঠিক করো', 'Look through the code in this folder, find the bugs and fix them')];
  if (has('nirikh') || can('browser')) return [L('এই সাইটের সব ফাংশন হাতে টেস্ট করো: https://', 'Test every function of this site by hand: https://')];
  if (!has('sohayok')) return [];
  return [L('ফোল্ডারের ফাইলগুলো মাস অনুযায়ী সাজাও', 'Sort the files in the folder by month')];
}

// ---- files and preview ----
function Files({ g }) {
  const [url, setUrl] = useState('');
  const [phone, setPhone] = useState(false);
  const [see, setSee] = useState(null);
  const [n, again] = useState(0);
  const changes = db.changes.filter((c) => c.groupId === g.id).slice().reverse();
  const s = db.services.find((x) => x.id === g.id), on = s?.state === 'running';
  const show = async () => { const r = await act(`groups/${g.id}/preview`); setUrl(r.url); again(n + 1); };
  return html`<div class="files-page">
    <section class="panel preview"><header class="head"><h2>${L('প্রিভিউ', 'Preview')}</h2><div class="row wrap">
        <div class="switch"><button class=${phone ? '' : 'on'} onClick=${() => setPhone(false)}>${L('পিসি', 'Desktop')}</button><button class=${phone ? 'on' : ''} onClick=${() => setPhone(true)}>${L('ফোন', 'Phone')}</button></div>
        <${Do} small kind="main" icon="eye" run=${show}>${url ? L('নতুন করে দেখুন', 'Refresh') : L('ফোল্ডারের সাইট দেখুন', "Show the folder's site")}<//>
        ${g.startCommand && (on ? html`<${Do} small icon="stop" run=${() => act(`groups/${g.id}/stop`)}>${L('প্রজেক্ট বন্ধ', 'Stop project')}<//>` : html`<${Do} small icon="play" run=${() => act(`groups/${g.id}/start`)}>${L('প্রজেক্ট চালু', 'Start project')}<//>`)}
        ${on && s.url && html`<${Button} small icon="browser" onClick=${() => { setUrl(s.url); again(n + 1); }}>${L('চলা প্রজেক্ট দেখুন', 'Show running project')}<//>`}</div></header>
      ${url ? html`<div class=${`frame ${phone ? 'phone' : ''}`}><iframe key=${n} src=${url} title=${L('প্রিভিউ', 'Preview')} sandbox="allow-scripts allow-forms allow-same-origin"></iframe></div>` : html`<p class="hint">${L('পাস হওয়া কাজ এখানে দেখা যায়।', 'Work that has passed can be seen here.')}</p>`}
      ${s?.log && html`<details class="service"><summary>${s.command} <${State} s=${on ? 'doing' : s.state === 'failed' ? 'blocked' : 'todo'} text=${{ running: L('চলছে', 'Running'), failed: L('চালু হয়নি বা থেমে গেছে', 'Failed'), stopped: L('বন্ধ', 'Stopped'), ended: L('শেষ', 'Ended') }[s.state]} /></summary><pre>${s.log}</pre></details>`}
      <p class="path">${g.folder}</p></section>
    <section class="panel"><h2>${L('কী বদলেছে', 'What changed')}</h2>${!changes.length && html`<p class="hint">${L('এখনো ফোল্ডারে কিছু বদলায়নি।', 'Nothing in the folder has changed yet.')}</p>`}
      <ul class="changes">${changes.map((c) => html`<li class=${c.undone ? 'undone' : ''}><div class="row"><${Avatar} id=${c.memberId} size=${32} /><span><b>${c.title}</b><small>${when(c.createdAt)}</small></span>${c.undone ? html`<span class="hint">${c.left?.length ? L(`ফেরত নেওয়া হয়েছে, পরে বদলানো ${num(c.left.length)}টা ফাইল বাদে`, `Undone, except ${c.left.length} file(s) edited later`) : L('ফেরত নেওয়া হয়েছে', 'Undone')}</span>` : html`<${Do} small icon="back" run=${() => act(`changes/${c.id}/undo`)}>${L('ফেরত যান', 'Undo')}<//>`}</div>
        <div class="files">${c.files.map((f) => html`<button class=${`file ${f.op}`} onClick=${() => setSee(see?.c === c.id && see.f === f.path ? null : { c: c.id, f: f.path })}>${{ added: '+', changed: '~', deleted: '−' }[f.op]} ${f.path}</button>`)}</div>
        ${see?.c === c.id && html`<${Diff} id=${c.id} file=${see.f} />`}</li>`)}</ul></section>
  </div>`;
}
function Diff({ id, file }) {
  const [d, set] = useState(null);
  useEffect(() => { set(null); call('GET', `changes/${id}/diff?path=${encodeURIComponent(file)}`).then(set, () => {}); }, [id, file]);
  if (!d) return null;
  if (d.binary) return html`<p class="hint">${L('এই ফাইলের লেখা দেখানো যায় না।', 'This file can not be shown as text.')}</p>`;
  // only the changed lines and a little around them
  const near = new Set();
  d.lines.forEach(([k], i) => { if (k !== ' ') for (let j = i - 3; j <= i + 3; j++) near.add(j); });
  let gap = false;
  return html`<pre class="diff">${d.lines.slice(0, 4000).map(([k, t], i) => { if (!near.has(i)) { const first = !gap; gap = true; return first ? html`<span class="gap">⋯</span>` : null; } gap = false; return html`<span class=${k === '+' ? 'add' : k === '-' ? 'cut' : ''}>${k} ${t}</span>`; })}</pre>`;
}
