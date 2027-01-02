// The other pages: all work, permissions, tests, drafts, people, AI connections, browser, company book, journal, settings.
import { html, useState, db, L, T, num, when, clock, since, member, group, engine, runsNow, pending, tasksOf, jobOf, waiting, today, act, go, Icon, open, reason, problem, trouble, troubleOf, works, onReadyAi, firstChoice } from './lib.js';
import { Approval, Avatar, Button, Check, Do, Empty, Field, Modal, Raw, RunLog, State, TaskView, WaitItem, actText, copyText, memberNow, colorOf } from './parts.js';
import { Board } from './group.js';
import { engineState } from './home.js';

export function Work() {
  const [task, setTask] = useState(null);
  const [g, setG] = useState('');
  const jobs = new Set(db.groups.flatMap((x) => { const open1 = jobOf(x); return open1 ? [open1.id] : db.jobs.filter((j) => j.groupId === x.id && today(j.updatedAt)).map((j) => j.id); }));
  const tasks = db.tasks.filter((t) => jobs.has(t.jobId) && (!g || t.groupId === g));
  return html`<div class="chips">${[['', L('সব গ্রুপ', 'All groups')], ...db.groups.map((x) => [x.id, x.name])].map(([id, t]) => html`<button class=${`chip ${g === id ? 'on' : ''}`} onClick=${() => setG(id)}>${t}</button>`)}</div>
    <${Board} tasks=${tasks} openTask=${setTask} showGroup empty=${L('চলমান আর আজকের সব কাজ এখানে দেখা যাবে।', "All open work and today's finished work shows up here.")} />${task && html`<${TaskView} id=${task} close=${() => setTask(null)} />`}`;
}

export function Permissions() {
  const w = waiting(), old = db.approvals.filter((a) => a.status !== 'pending').slice(-60).reverse();
  return html`${w.length ? html`<div class="wait-grid">${w.map((x) => html`<${WaitItem} w=${x} key=${x.a?.id || x.job?.id || x.groupId + x.type} />`)}</div>` : html`<${Empty} icon="check" title=${L('আপনার অপেক্ষায় কিছু নেই', 'Nothing waits for you')}>${L('ইনস্টল, ডিলিট বা ফোল্ডারের বাইরের কাজ হলে AI এখানে জিজ্ঞেস করবে।', 'AIs ask here before they install, delete or do anything outside the folder.')}<//>`}
    ${old.length > 0 && html`<section class="panel"><h2>${L('আগের উত্তর', 'Earlier answers')}</h2><ul class="rows">${old.map((a) => html`<li><${Avatar} id=${a.memberId} size=${30} /><span class="grow"><code>${(a.detail || a.title).split('\n')[0]}</code><small>${reason(a.kind === 'delete' ? '' : a.title)}</small></span><${State} s=${a.status === 'approved' ? 'done' : 'cancelled'} text=${{ approved: L('অনুমতি দিয়েছেন', 'Allowed'), denied: L('না বলেছেন', 'Refused'), expired: L('কাজ থেমে গিয়েছিল', 'The work had stopped') }[a.status]} /><time>${when(a.decidedAt || a.updatedAt)}</time></li>`)}</ul></section>`}`;
}

const RES = { works: ['চলে', 'Works', 'done'], broken: ['চলে না', 'Broken', 'blocked'], not_tested: ['দেখা হয়নি', 'Not tested', 'todo'] };
const SEV = { high: ['খুব জরুরি', 'High'], medium: ['মাঝারি', 'Medium'], low: ['কম', 'Low'] };
export function Tests({ id }) {
  const [shot, setShot] = useState(null);
  const [to, setTo] = useState('');
  const all = db.reports.slice().reverse(), r = db.reports.find((x) => x.id === id) || all[0];
  if (!r) return html`<${Empty} icon="test" title=${L('এখনো কোনো টেস্ট হয়নি', 'No tests yet')}>${L('টেস্টার টিমকে একটা ওয়েবসাইটের লিংক দিন। প্রতিটা ফাংশনের ফল ছবিসহ এখানে আসবে।', 'Give the test team a link to a website. The result for each function lands here with a picture.')}<//>`;
  const n = (k) => r.results.filter((x) => x.result === k).length;
  const others = db.groups.filter((g) => g.id !== r.groupId || g.memberIds.length > 2);
  return html`<div class="tests">${all.length > 1 && html`<nav class="list-nav">${all.map((x) => html`<a href=${`#/tests/${x.id}`} class=${x.id === r.id ? 'on' : ''}><b>${x.title}</b><small>${group(x.groupId)?.name}, ${when(x.createdAt)}</small></a>`)}</nav>`}
    <section class="panel"><header class="head"><div><h2>${r.title}</h2><p class="hint">${r.url || L('ফোল্ডারের সাইট', "The folder's site")}, ${when(r.createdAt)}, ${T(member(r.memberId).name)}</p></div>${r.status === 'running' ? html`<${State} s="doing" text=${L('টেস্ট চলছে', 'Testing')} />` : r.status === 'partial' && html`<${State} s="blocked" text=${L('মাঝপথে থেমেছে', 'Stopped halfway')} />`}</header>
      <div class="tally">${Object.entries(RES).map(([k, [bn, en, s]]) => html`<div class=${`s-${colorOf(s)}`}><b>${num(n(k))}</b><span>${L(bn, en)}</span></div>`)}</div>
      <table class="results"><thead><tr><th>${L('ফাংশন', 'Function')}</th><th>${L('ফল', 'Result')}</th><th>${L('কী দেখা গেল', 'What was seen')}</th><th>${L('ছবি', 'Picture')}</th></tr></thead><tbody>${r.results.map((x) => html`<tr><td><b>${x.feature}</b></td><td><${State} s=${RES[x.result][2]} text=${L(...RES[x.result])} />${x.severity && html`<small>${L(...(SEV[x.severity] || SEV.medium))}</small>`}</td><td>${x.seen}</td><td>${x.shot && html`<button class="thumb" onClick=${() => setShot(x)} aria-label=${L('ছবি বড় করুন', 'Enlarge')}><img src=${`shots/${x.shot}`} alt="" loading="lazy" /></button>`}</td></tr>`)}</tbody></table>
      ${n('broken') > 0 && r.status !== 'running' && html`<footer class="row wrap send-on"><span>${L(`${num(n('broken'))}টা ভুল ঠিক করতে পাঠান:`, `Send the ${n('broken')} problem(s) to be fixed:`)}</span><select value=${to} onChange=${(e) => setTo(e.target.value)}><option value="">${L('কোন গ্রুপ?', 'Which group?')}</option>${others.map((g) => html`<option value=${g.id}>${g.name}</option>`)}</select><${Do} kind="main" icon="send" disabled=${!to} run=${async () => { await act(`reports/${r.id}/send`, { groupId: to }); open(`#/group/${to}`); }}>${L('পাঠাও', 'Send')}<//></footer>`}</section>
    ${shot && html`<${Modal} title=${shot.feature} close=${() => setShot(null)} wide><img class="big" src=${`shots/${shot.shot}`} alt=${shot.feature} /><p class="hint">${shot.url}</p><//>`}</div>`;
}

export function Drafts() {
  const [all, setAll] = useState(false);
  const list = db.drafts.filter((d) => all || d.status === 'waiting').slice().reverse();
  return html`<p class="lead">${L('AI এখান থেকে কিছু পাঠায় না। আপনি দেখে, দরকার হলে বদলে, নিজে পাঠাবেন।', 'AIs send nothing from here. You read it, change it if needed, and send it yourself.')}</p>
    ${!list.length ? html`<${Empty} icon="mail" title=${L('কোনো খসড়া নেই', 'No drafts')}>${L('মার্কেটিং টিমকে পোস্ট বা ইমেইল লিখতে বলুন।', 'Ask the marketing team for posts or emails.')}<//>` : html`<div class="drafts">${list.map((d) => html`<${Draft} d=${d} key=${d.id} />`)}</div>`}
    ${db.drafts.some((d) => d.status !== 'waiting') && html`<${Check} on=${all} set=${setAll}>${L('পাঠানো আর বাদ দেওয়াগুলোও দেখাও', 'Show sent and dropped ones too')}<//>`}`;
}
function Draft({ d }) {
  const [v, set] = useState({ to: d.to, subject: d.subject, body: d.body });
  const dirty = v.to !== d.to || v.subject !== d.subject || v.body !== d.body, mail = d.type === 'email';
  const save = () => (dirty ? act(`drafts/${d.id}`, v) : Promise.resolve());
  const link = `mailto:${encodeURIComponent(v.to)}?subject=${encodeURIComponent(v.subject)}&body=${encodeURIComponent(v.body)}`;
  return html`<article class="panel draft"><header class="row"><${Avatar} id=${d.memberId} size=${36} /><div class="grow"><b>${mail ? L('ইমেইল', 'Email') : L('পোস্ট', 'Post')}</b><small>${group(d.groupId)?.name}, ${when(d.createdAt)}</small></div>${d.status !== 'waiting' && html`<${State} s=${d.status === 'sent' ? 'done' : 'cancelled'} text=${d.status === 'sent' ? L('আপনি পাঠিয়েছেন', 'You sent it') : L('বাদ', 'Dropped')} />`}</header>
    ${d.why && html`<p class="hint">${d.why}</p>`}
    <${Field} label=${mail ? L('কাকে', 'To') : L('কোথায়', 'Where')}><input value=${v.to} onInput=${(e) => set({ ...v, to: e.target.value })} /><//>
    ${mail && html`<${Field} label=${L('বিষয়', 'Subject')}><input value=${v.subject} onInput=${(e) => set({ ...v, subject: e.target.value })} /><//>`}
    <${Field} label=${L('লেখা', 'Text')}><textarea rows="7" value=${v.body} onInput=${(e) => set({ ...v, body: e.target.value })}></textarea><//>
    <footer class="row wrap"><${Do} kind="main" icon="copy" run=${async () => { await save(); await copyText(v.body); }}>${L('লেখা কপি', 'Copy text')}<//>${mail && html`<a class="btn plain" href=${link} onClick=${save}><${Icon} n="mail" size=${18} /><span>${L('মেইল অ্যাপে খুলুন', 'Open in mail app')}</span></a>`}
      ${dirty && html`<${Do} icon="check" run=${save}>${L('বদল রাখুন', 'Save')}<//>`}${d.status === 'waiting' && html`<${Do} icon="check" run=${async () => { await save(); await act(`drafts/${d.id}`, { status: 'sent' }); }}>${L('পাঠিয়ে দিয়েছি', 'I sent it')}<//><${Do} icon="x" run=${() => act(`drafts/${d.id}`, { status: 'dropped' })}>${L('বাদ', 'Drop')}<//>`}</footer></article>`;
}

// ---- people ----
const handsOf = (m, g) => { const c = g?.demo ? null : engine(m.engine).caps || {}; return [['run', 'run', L('কমান্ড', 'commands')], ['web', 'web', L('ইন্টারনেট', 'web')], ['browser', 'browser', L('ব্রাউজার', 'browser')]].filter(([k]) => m.can[k] && (!c || c[k])); };
/** Every group with its people: who, under which name, on which AI, responsible for what. */
export function People() {
  const [edit, setEdit] = useState(null);
  return html`${db.groups.length > 0 && html`<section class="who-does-what"><h2>${L('কোন গ্রুপে কে কী করে', 'Who does what, group by group')}</h2>${db.groups.map((g) => html`<div class="panel"><header class="head"><h3><a href=${`#/group/${g.id}/team`}>${g.name}</a></h3><a class="btn plain small" href=${`#/group/${g.id}/team`}><${Icon} n="edit" size=${16} /><span>${L('দল বদলান', 'Change team')}</span></a></header>
      <table class="team-table"><thead><tr><th>${L('নাম', 'Name')}</th><th>${L('AI', 'AI')}</th><th>${L('দায়িত্ব', 'Responsible for')}</th><th>${L('আর যা পারে', 'Can also do')}</th></tr></thead><tbody>${g.memberIds.map((id) => { const m = member(id), e = engine(m.engine); return html`<tr><td><a class="who" href=${`#/person/${id}`}><${Avatar} id=${id} size=${36} crown=${id === g.managerId} /><span><b>${T(m.name)}</b><small>${T(m.title)}${id === g.managerId && !/^(ম্যানেজার|manager)$/i.test(T(m.title)) ? `, ${L('ম্যানেজার', 'manager')}` : id === g.deputyId ? `, ${L('উপ-ম্যানেজার', 'deputy')}` : ''}</small></span></a></td><td>${e.name}<small>${[g.demo && L('এখন ডেমো চলে', 'runs as demo now'), m.model, m.backup && L(`বদলি ${engine(m.backup).name}`, `backup ${engine(m.backup).name}`)].filter(Boolean).join(', ')}</small></td><td>${T(m.about) || html`<span class="hint">${L('লেখা নেই', 'Not written')}</span>`}</td><td><span class="hand-icons">${handsOf(m, g).map(([k, icon, t]) => html`<span title=${t}><${Icon} n=${icon} size=${17} />${t}</span>`)}</span></td></tr>`; })}</tbody></table></div>`)}</section>`}
    <h2>${L('তৈরি সদস্য', 'Ready members')}</h2><p class="lead">${L('নতুন গ্রুপে এদের থেকে শুরু করা যায়। এখানে বদলালে যারা আগে থেকে কোনো গ্রুপে আছে, তাদের কিছু বদলায় না।', 'New groups can start from these. A change here does not touch anybody who already works in a group.')}</p>
    <div class="people">${db.members.filter((m) => !m.groupId).map((m) => html`<button class="person" onClick=${() => open(`#/person/${m.id}`)}><img src=${`avatars/${m.avatar}.svg`} alt="" /><span class="body"><b>${T(m.name)}</b><em>${T(m.title)}</em><span>${T(m.about)}</span><small>${engine(onReadyAi(m).engine).name}</small></span></button>`)}<button class="person add" onClick=${() => setEdit({})}><${Icon} n="plus" size=${34} /><b>${L('নিজের তৈরি সদস্য বানান', 'Make your own ready member')}</b></button></div>${edit && html`<${EditPerson} m=${edit} close=${() => setEdit(null)} />`}`;
}
const Can = ({ m }) => { const c = engine(m.engine).caps || {}; const row = (k, bn, en) => html`<li class=${m.can[k] && c[k] ? 'yes' : 'no'}><${Icon} n=${m.can[k] && c[k] ? 'check' : 'x'} size=${16} />${L(bn, en)}${m.can[k] && !c[k] ? html` <small>${L(`(${engine(m.engine).name} দিয়ে হয় না)`, `(not with ${engine(m.engine).name})`)}</small>` : ''}</li>`; return html`<ul class="can"><li class="yes"><${Icon} n="check" size=${16} />${L('ফাইল পড়া আর লেখা, নিজের কপিতে', 'Read and write files, in a separate copy')}</li>${row('run', 'ফোল্ডারে কমান্ড চালানো', 'Run commands in the folder')}${row('web', 'ইন্টারনেটে খোঁজা', 'Search the web')}${row('browser', 'ভেতরের ব্রাউজার চালানো', 'Use the built-in browser')}</ul>`; };
export function Person({ id }) {
  const m = db.members.find((x) => x.id === id);
  const [edit, setEdit] = useState(false);
  const [run, setRun] = useState(null);
  if (!m) return html`<${Empty} icon="user" title=${L('এই সদস্য নেই', 'No such member')} />`;
  const runs = db.runs.filter((r) => r.memberId === id).slice(-25).reverse(), tasks = db.tasks.filter((t) => t.owner === id), done = tasks.filter((t) => t.status === 'done');
  const checks = db.runs.filter((r) => r.memberId === id && r.kind === 'check' && r.status === 'ok').length;
  const g = m.groupId && group(m.groupId), used = g ? [] : db.members.filter((x) => x.from === id && !x.left && group(x.groupId));
  return html`<div class="profile"><section class="panel card"><img src=${`avatars/${m.avatar}.svg`} alt=${T(m.name)} /><div><h2>${T(m.name)}${m.name.en !== T(m.name) && html` <span>${m.name.en}</span>`}</h2><em>${T(m.title)}${g ? html`, <a href=${`#/group/${g.id}/team`}>${g.name}</a>` : ''}</em>${g && (g.managerId === id || g.deputyId === id) ? html`<span class="tag plain">${g.managerId === id ? L('ম্যানেজার', 'Manager') : L('উপ-ম্যানেজার', 'Deputy')}</span>` : ''}${m.left ? html`<p class="hint">${L('এই গ্রুপে আর নেই।', 'No longer in this group.')}</p>` : ''}<p>${T(m.about)}</p>${T(m.skills) && html`<p class="hint">${L('পারে', 'Good at')}: ${T(m.skills)}</p>`}${m.extra && html`<p class="own"><b>${L('আপনার নির্দেশ', 'Your instructions')}</b>${m.extra}</p>`}<${Can} m=${m} /><p>${L('যে AI দিয়ে চলে', 'Runs on')}: <b>${engine(m.engine).name}</b>${m.backup ? L(`, বদলি ${engine(m.backup).name}`, `, backup ${engine(m.backup).name}`) : ''}${m.model ? ` (${m.model})` : ''}</p>${g ? !m.left && html`<a class="btn plain" href=${`#/group/${g.id}/team`}><${Icon} n="edit" size=${18} /><span>${L('দলের পাতায় বদলান', 'Change on the team page')}</span></a>` : html`<${Button} icon="edit" onClick=${() => setEdit(true)}>${L('বদলান', 'Edit')}<//>`}</div></section>
    ${!g ? html`<section class="panel"><h2>${L('যে গ্রুপগুলোতে আছে', 'Groups it works in')}</h2>${used.length ? html`<ul class="rows">${used.map((x) => html`<li><${Avatar} id=${x.id} size=${34} /><span class="grow"><a href=${`#/person/${x.id}`}><b>${T(x.name)}</b></a><small>${group(x.groupId).name}, ${engine(x.engine).name}</small></span></li>`)}</ul>` : html`<p class="hint">${L('এখনো কোনো গ্রুপে নেই। গ্রুপ খোলার সময় যোগ করুন।', 'Not in a group yet. Add it when you open a group.')}</p>`}</section>` : html`<section class="panel"><div class="tally"><div><b>${num(done.length)}</b><span>${L('পাস হওয়া কাজ', 'Pieces passed')}</span></div><div><b>${num(checks)}</b><span>${L('অন্যের কাজ পরীক্ষা', 'Checks of others')}</span></div><div><b>${num(tasks.reduce((n, t) => n + (t.returns || 0), 0))}</b><span>${L('ফেরত এসেছে', 'Returns')}</span></div></div>
      <h2>${L('সাম্প্রতিক', 'Lately')}</h2>${runs.length ? html`<ul class="runs">${runs.map((r) => html`<li><button onClick=${() => setRun(run === r.id ? null : r.id)}><span class="grow">${db.tasks.find((t) => t.id === r.taskId)?.title || db.jobs.find((j) => j.id === r.jobId)?.title || { manage: L('ম্যানেজারের কাজ', 'Managing'), direct: L('আপনার প্রশ্নের উত্তর', 'Answering you'), discuss: L('পরিকল্পনা নিয়ে কথা', 'Talking about the plan') }[r.kind] || ''}<small>${group(r.groupId)?.name || ''}, ${engine(r.engine).name}</small></span>${r.status === 'running' ? html`<${State} s="doing" text=${actText(r)} />` : r.status !== 'ok' ? html`<${State} s=${r.status === 'stopped' ? 'cancelled' : 'blocked'} text=${r.status === 'stopped' ? L('থামানো', 'Stopped') : problem(r.problem, engine(r.engine).name)} />` : ''}<time>${when(r.startedAt)}</time></button>${run === r.id && html`<${RunLog} id=${r.id} />`}</li>`)}</ul>` : html`<p class="hint">${L('এখনো কোনো কাজ করেনি।', 'Has not worked yet.')}</p>`}</section>`}
    ${edit && html`<${EditPerson} m=${m} close=${() => setEdit(false)} />`}</div>`;
}
function EditPerson({ m, close }) {
  const fresh = !m.id;
  const k = db.settings.lang;
  const [v, set] = useState(() => ({ avatar: 'sohayok', engine: firstChoice(), backup: '', model: '', extra: '', can: { run: false, web: false, browser: false }, name: {}, title: {}, about: {}, skills: {}, ...structuredClone(m) }));
  const text = (f) => v[f]?.[k] || '', put = (f) => (e) => set({ ...v, [f]: { bn: e.target.value, en: e.target.value } });
  const can = (x) => (on) => set({ ...v, can: { ...v.can, [x]: on } });
  const real = db.engines.filter((e) => e.id !== 'demo');
  return html`<${Modal} title=${fresh ? L('নতুন তৈরি সদস্য', 'New ready member') : T(m.name)} close=${close} wide foot=${html`<${Do} kind="main" icon="check" run=${async () => { const r = await act(fresh ? 'members' : `members/${m.id}`, v); close(); if (fresh) open(`#/person/${r.id}`); }}>${L('রাখুন', 'Save')}<//>${!fresh && !m.builtIn && html`<${Do} kind="danger" icon="x" run=${async () => { await act(`members/${m.id}/remove`); close(); open('#/people'); }}>${L('সদস্য মুছুন', 'Remove member')}<//>`}`}>
    <div class="avatar-pick">${db.members.filter((x) => x.builtIn && !x.groupId).map((x) => html`<button class=${v.avatar === x.avatar ? 'on' : ''} aria-label=${T(x.name)} onClick=${() => set({ ...v, avatar: x.avatar })}><img src=${`avatars/${x.avatar}.svg`} alt="" /></button>`)}</div>
    <div class="two"><${Field} label=${L('নাম', 'Name')}><input maxlength="30" value=${text('name')} onInput=${put('name')} /><//><${Field} label=${L('পদ', 'Role')}><input maxlength="60" value=${text('title')} onInput=${put('title')} /><//></div>
    <${Field} label=${L('কী করে', 'What it does')}><textarea rows="2" value=${text('about')} onInput=${put('about')}></textarea><//><${Field} label=${L('কী ভালো পারে', 'Good at')}><input value=${text('skills')} onInput=${put('skills')} /><//>
    <${Field} label=${L('আপনার বাড়তি নির্দেশ', 'Your own instructions')} hint=${L('যেমন: সব লেখা ছোট রাখবে, রঙে নীল ব্যবহার করবে।', 'Like: keep texts short, use blue.')}><textarea rows="3" value=${v.extra} onInput=${(e) => set({ ...v, extra: e.target.value })}></textarea><//>
    <div class="two"><${Field} label=${L('কোন AI', 'Which AI')}><select value=${v.engine} onChange=${(e) => set({ ...v, engine: e.target.value })}>${real.map((e) => html`<option value=${e.id}>${e.name}</option>`)}</select><//><${Field} label=${L('বদলি AI', 'Backup AI')} hint=${L('প্রথমটার লিমিট শেষ হলে।', 'When the limit of the first is used up.')}><select value=${v.backup} onChange=${(e) => set({ ...v, backup: e.target.value })}><option value="">${L('নেই', 'None')}</option>${real.filter((e) => e.id !== v.engine).map((e) => html`<option value=${e.id}>${e.name}</option>`)}</select><//></div>
    <${Field} label=${L('মডেল (না জানলে খালি রাখুন)', 'Model (leave empty if unsure)')}><input value=${v.model} placeholder=${v.engine === 'claude' ? 'sonnet' : ''} onInput=${(e) => set({ ...v, model: e.target.value })} /><//>
    <${Check} on=${v.can.run} set=${can('run')}>${L('কমান্ড চালাতে পারবে', 'May run commands')}<//><${Check} on=${v.can.web} set=${can('web')}>${L('ইন্টারনেটে খুঁজতে পারবে', 'May search the web')}<//><${Check} on=${v.can.browser} set=${can('browser')}>${L('ভেতরের ব্রাউজার চালাতে পারবে', 'May use the built-in browser')}<//>
  <//>`;
}

// ---- AI connections ----
const WHO = () => ({
  claude: L('Claude-এর Pro, Max, Ultra বা Team প্ল্যান লাগে। বিনা পয়সার অ্যাকাউন্টে চলে না।', 'Needs a Claude Pro, Max, Ultra or Team plan. The free account does not work.'),
  codex: L('ChatGPT-র যে প্ল্যানে Codex আছে, সেটা লাগে, যেমন Plus বা Pro।', 'Needs a ChatGPT plan that includes Codex, such as Plus or Pro.'),
  gemini: L('আপনার Google অ্যাকাউন্টে চলে। ফাইল আর লেখার কাজ পারে, কমান্ড আর ব্রাউজার এখনো না।', 'Runs on your Google account. Does files and texts. No commands or browser yet.'),
  muse: L('আপনার Meta অ্যাকাউন্টে চলে। ফাইল আর লেখার কাজ পারে, কমান্ড চলবে কি না এখনো নিশ্চিত না।', 'Runs on your Meta account. Does files and texts. Whether commands run is not certain yet.'),
});

/** What one press does, said before it is pressed. */
function whatHappens(e) {
  const tool = L(`${e.maker}-এর নিজের টুল ${e.tool}`, `${e.maker}'s own tool ${e.tool}`), open1 = L('তারপর ব্রাউজারে সাইন ইনের পাতা খুলবে।', 'Then the sign-in page opens in your browser.'), terms = L(`টুলটার জন্য ${e.maker}-এর শর্ত মানতে হয়।`, `The terms of ${e.maker} apply to it.`);
  if (e.state === 'missing') return L(`চাপলে ${tool} ${e.source} থেকে নিজে এসে এই পিসিতে বসবে। ${open1} ${terms}`, `Press it and ${tool} comes from ${e.source} and is set up on this computer. ${open1} ${terms}`);
  if (e.state === 'old') return L(`এই পিসির ${e.tool} পুরোনো। চাপলে ${e.source} থেকে নতুনটা নিজে আসবে। ${open1} ${terms}`, `${e.tool} on this computer is too old. Press it and the new one comes from ${e.source}. ${open1} ${terms}`);
  return L('চাপলে ব্রাউজারে সাইন ইনের পাতা খুলবে। AI Hub আপনার পাসওয়ার্ড দেখে না।', 'Press it and the sign-in page opens in your browser. AI Hub never sees your password.');
}

const STEPS = () => [['get', L('টুল আনা', 'Fetch the tool')], ['sign', L('সাইন ইন', 'Sign in')], ['test', L('চালিয়ে দেখা', 'Try it')]];
function Going({ e }) {
  const s = e.setup, now = STEPS().findIndex(([k]) => k === s.step);
  return html`<ol class="steps-bar">${STEPS().map(([k, t], i) => html`<li class=${i < now ? 'done' : i === now ? 'on' : ''}><i>${i < now ? html`<${Icon} n="check" size=${14} />` : num(i + 1)}</i>${t}</li>`)}</ol>
    <p class="busy"><span class="dots"><i></i><i></i><i></i></span> ${{ get: L(`${e.tool} আসছে আর বসছে। ইন্টারনেটের গতির ওপর সময় লাগে, আপনাকে কিছু করতে হবে না।`, `${e.tool} is being fetched and set up. It takes as long as your internet needs. There is nothing for you to do.`),
      sign: s.window ? L('একটা কালো জানালা খুলেছে। সেখানে যা বলে তা করুন, শেষ হলে এখানে নিজেই এগোবে।', 'A black window has opened. Follow it. This page goes on by itself.') : L(`আপনার ব্রাউজারে ${e.maker}-এর পাতা খুলছে। সেখানে আপনার অ্যাকাউন্টে ঢুকে অনুমতি দিন, শেষ হলে এখানে নিজেই এগোবে।`, `A page of ${e.maker} opens in your browser. Sign in to your account there and allow it. This page goes on by itself.`),
      test: L('একটা ছোট্ট প্রশ্ন পাঠিয়ে দেখা হচ্ছে।', 'Sending one tiny question to see that it works.') }[s.step]}</p>
    ${s.code && html`<p>${L('পাতায় যে কোড দেখাবে, সেটা এই কোডের সাথে মিলিয়ে নিন:', 'Check that the page shows this same code:')} <b class="code">${s.code}</b></p>`}
    <div class="row wrap">${s.step === 'sign' && !s.link && !s.window && db.windows && html`<${Do} small icon="code" run=${() => act(`engines/${e.id}/connect`, { seen: true, window: true })}>${L('পাতা না খুললে আলাদা জানালায় করুন', 'No page? Do it in a window')}<//>`}${s.link && html`<a class="btn plain small" href=${s.link} target="_blank" rel="noreferrer"><${Icon} n="globe" size=${16} /><span>${L('পাতা না খুললে এখানে চাপুন', 'Press here if no page opened')}</span></a>`}<${Do} small icon="x" run=${() => act(`engines/${e.id}/cancel`)}>${L('থাক', 'Cancel')}<//></div>`;
}

function EngineCard({ e }) {
  const runs = db.runs.filter((r) => r.engine === e.id && today(r.startedAt)), now = runs.filter((r) => r.status === 'running').length;
  const sum = (k) => runs.reduce((n, r) => n + (r.usage?.[k] || 0), 0);
  const s = e.setup, going = s && s.step !== 'failed', failed = s?.step === 'failed';
  const good = works(e.id) && e.state === 'ready', badTry = !s && e.tried === 'failed' && trouble(e.tryError, e.name);
  const press = (o) => act(`engines/${e.id}/connect`, { seen: true, ...o });
  const [say, todo] = failed ? troubleOf(s.kind === 'missing' || s.kind === 'old' ? 'get_failed' : s.kind, e.name) : [];
  const button = (text, kind = 'main') => html`<${Do} kind=${kind} icon="plug" run=${press}>${text}<//>`;
  return html`<section class=${`panel engine ${good ? 'good-ai' : ''}`}><header class="head"><div><h2>${e.name}</h2><small>${e.maker}${e.version ? `, ${L('সংস্করণ', 'version')} ${e.version}` : ''}</small></div>${engineState(e, now)}</header><p>${WHO()[e.id]}</p>
    ${going ? html`<${Going} e=${e} />` : html`
      ${failed && html`<div class="trouble"><p class="alarm">${say}</p>${todo && html`<p>${todo}</p>`}</div>`}
      ${badTry && html`<div class="trouble"><p class="alarm">${badTry.say}</p>${!['auth', 'old', 'missing'].includes(badTry.kind) && html`<p>${badTry.press}</p>`}</div>`}
      ${good || (badTry && e.state === 'ready') ? html`${good && html`<p class="good"><${Icon} n="check" size=${17} /> ${e.lastOk ? L(`সাইন ইন করা আছে, উত্তর দিয়েছে ${when(e.lastOk)}।`, `Signed in. It answered ${when(e.lastOk)}.`) : L('সাইন ইন করা আছে।', 'Signed in.')}</p>`}
        <div class="row wrap"><${Do} kind=${good && e.lastOk ? 'plain' : 'main'} icon="play" run=${() => act(`engines/${e.id}/try`)}>${L('চালিয়ে দেখুন', 'Try it')}<//>${badTry && button(L('আবার সাইন ইন', 'Sign in again'), 'plain')}</div><p class="hint">${L('একটা ছোট্ট প্রশ্ন পাঠায়, আপনার লিমিট থেকে সামান্য কাটে।', 'Sends one tiny question and uses a little of your limit.')}</p>`
        : html`<div class="row wrap">${button(failed ? L('আবার চেষ্টা করুন', 'Try again') : L(`${ACCOUNT[e.id]} অ্যাকাউন্ট দিয়ে সাইন ইন`, `Sign in with your ${ACCOUNT[e.id]} account`))}${failed && s.where === 'sign' && db.windows && html`<${Do} icon="code" run=${() => press({ window: true })}>${L('আলাদা জানালায় সাইন ইন', 'Sign in through a window')}<//>`}</div><p class="hint">${whatHappens(e)}</p>`}
      <${Raw} text=${failed ? [s.raw, s.where === 'get' && `${L('নিজে বসাতে চাইলে PowerShell-এ এই লাইনটা চালান:', 'To set it up by hand, run this line in PowerShell:')}\n${e.line}`].filter(Boolean).join('\n\n') : badTry?.raw} />`}
    ${runs.length > 0 && html`<dl class="use"><div><dt>${L('আজ চলেছে', 'Runs today')}</dt><dd>${num(runs.length)}</dd></div><div><dt>${L('আজ টোকেন', 'Tokens today')}</dt><dd>${num(sum('in') + sum('out'))}</dd></div><div><dt>${L('গ্রুপে সদস্য', 'Members in groups')}</dt><dd>${num(db.members.filter((m) => m.groupId && !m.left && m.engine === e.id).length)}</dd></div></dl>`}</section>`;
}
const ACCOUNT = { claude: 'Claude', codex: 'ChatGPT', gemini: 'Google', muse: 'Meta' };
export function Connections() {
  return html`<p class="lead">${L('যে AI চালাতে চান, সেটার বোতামে চাপুন আর আপনার অ্যাকাউন্টে সাইন ইন করুন। বাকিটা নিজে হয়। একটা AI চালু হলেই কাজ শুরু করা যায়।', 'Press the button of the AI you want and sign in to your account. The rest goes by itself. One AI is enough to start.')}</p>
    <div class="engines">${db.engines.filter((e) => e.id !== 'demo').map((e) => html`<${EngineCard} e=${e} key=${e.id} />`)}</div>
    <div class="row"><${Do} icon="back" run=${() => act('engines/check')}>${L('সব আবার দেখো', 'Check all again')}<//></div><p class="hint">${L('প্ল্যানের কত বাকি, সেটা কোম্পানিগুলো অন্য সফটওয়্যারকে জানায় না। উপরের সংখ্যা শুধু AI Hub-এর ভেতরের ব্যবহার।', 'The makers do not tell other programs how much of a plan is left. The numbers above count only what ran inside AI Hub.')}</p>`;
}

// ---- built-in browser ----
const DO = { open: ['খুলেছে', 'Opened'], click: ['চেপেছে', 'Pressed'], type: ['লিখেছে', 'Typed'], choose: ['বেছেছে', 'Chose'], size: ['মাপ বদলেছে', 'Changed size'], look: ['দেখছে', 'Looking'], scroll: ['নিচে নেমেছে', 'Scrolled'], back: ['ফিরেছে', 'Went back'] };
export function Browsers() {
  const [url, setUrl] = useState({});
  if (!db.groups.length) return html`<${Empty} icon="browser" title=${L('আগে একটা গ্রুপ খুলুন', 'Open a group first')}>${L('প্রতিটা গ্রুপের আলাদা ব্রাউজার থাকে, একটার লগইন আরেকটায় যায় না।', 'Every group has its own browser, and sign-ins never mix.')}<//>`;
  return html`<p class="lead">${L('প্রতিটা গ্রুপের আলাদা Chrome। আপনি একবার লগইন করলে থেকে যায়, আর AI পাসওয়ার্ড দেখে না। Facebook, ইমেইল আর ব্যাংকের সাইটে AI-এর হাত বন্ধ।', 'Each group has its own Chrome. You sign in once and it stays, and AIs never see the password. AI hands stay off Facebook, mail and banks.')}</p>
    <div class="browsers">${db.groups.map((g) => { const b = db.browsers.find((x) => x.id === g.id); return html`<section class="panel"><header class="head"><h2>${g.name}</h2>${b?.held ? html`<${State} s="waiting" text=${L('আপনার হাতে', 'In your hands')} />` : b?.by && b.by !== 'boss' ? html`<${State} s="checking" text=${L(`${T(member(b.by).name)} চালাচ্ছে`, `${T(member(b.by).name)} uses it`)} />` : html`<${State} s="todo" text=${L('বন্ধ', 'Idle')} />`}</header>
      ${b?.shot ? html`<figure><img src=${`shots/${b.shot}`} alt=${b.title} /><figcaption><b>${b.act ? `${L(...(DO[b.act.do] || DO.look))} ${b.act.text || ''}` : ''}</b><small>${b.url}</small></figcaption></figure>` : html`<p class="hint">${L('এখনো কোনো পাতা খোলা হয়নি।', 'No page has been opened yet.')}</p>`}
      <form class="with-btn" onSubmit=${(e) => { e.preventDefault(); go(`groups/${g.id}/browser`, { url: url[g.id] }); }}><input placeholder="https://" aria-label=${L('ঠিকানা', 'Address')} value=${url[g.id] || ''} onInput=${(e) => setUrl({ ...url, [g.id]: e.target.value })} />${b?.held ? html`<${Do} kind="main" icon="check" run=${() => act(`groups/${g.id}/browser`, { give: true })}>${L('AI-কে ফেরত দিলাম', 'Give it back')}<//>` : html`<${Do} icon="hand" run=${() => act(`groups/${g.id}/browser`, { url: url[g.id] })}>${L('আমি ধরছি', 'I take over')}<//>`}</form></section>`; })}</div>`;
}

// ---- company book, journal, settings ----
export function Book() {
  const [v, set] = useState(() => ({ ...db.book }));
  const f = (k, label, hint, rows = 2) => html`<${Field} label=${label} hint=${hint}><textarea rows=${rows} value=${v[k] || ''} onInput=${(e) => set({ ...v, [k]: e.target.value })}></textarea><//>`;
  return html`<p class="lead">${L('একবার লিখে দিন, সব টিম এটা মেনে চলবে। এখানে যা লেখেন সেটা AI-দের কাছে যায়, তাই গোপন কিছু লিখবেন না।', 'Write it once and every team follows it. What you write here goes to the AIs, so leave secrets out.')}</p><section class="panel book">${f('name', L('কোম্পানির নাম', 'Company name'), '', 1)}${f('about', L('কী করে', 'What it does'))}${f('services', L('সার্ভিস', 'Services'), L('প্রতি লাইনে একটা', 'One per line'), 4)}${f('prices', L('দাম', 'Prices'), L('যা বাইরে বলা যায় শুধু সেটা', 'Only what may be told to others'), 3)}${f('style', L('লেখার ধরন', 'Writing style'), L('যেমন: আন্তরিক, ছোট বাক্য, বাড়িয়ে বলা না', 'Like: friendly, short sentences, no boasting'))}${f('never', L('যা কখনো বলা যাবে না', 'Never say'))}${f('links', L('ওয়েবসাইট আর পেজ', 'Website and pages'))}<${Do} kind="main" icon="check" run=${() => act('book', v)}>${L('রাখুন', 'Save')}<//></section>`;
}
export function Journal() {
  const rows = db.journal.slice().reverse();
  return rows.length ? html`<section class="panel"><p class="hint">${L('কে কখন কী বদলেছে আর আপনি কিসের অনুমতি দিয়েছেন। কাজ শেষের বদলগুলো গ্রুপের "ফাইল আর প্রিভিউ" থেকে ফেরত নেওয়া যায়।', 'Who changed what, and what you allowed. Changes can be undone under "Files and preview" of the group.')}</p><ul class="rows">${rows.map((j) => html`<li>${j.memberId ? html`<${Avatar} id=${j.memberId} size=${28} />` : html`<span class="boss-dot"><${Icon} n="user" size=${16} /></span>`}<span class="grow">${journalText(j)}<small>${group(j.groupId)?.name || ''}</small></span><time>${when(j.createdAt)}</time></li>`)}</ul></section>` : html`<${Empty} icon="log" title=${L('খাতা খালি', 'The journal is empty')} />`;
}
const JT = [[/^(\d+) file\(s\) changed in (.+)$/, (m) => `${num(m[1])}টা ফাইল বদলেছে: ${m[2]}`], [/^Allowed: (.+)$/s, (m) => `অনুমতি দিয়েছেন: ${/^\d+$/.test(m[1]) ? `${num(m[1])}টা ফাইল মোছা` : reason(m[1])}`], [/^Refused: (.+)$/s, (m) => `না বলেছেন: ${/^\d+$/.test(m[1]) ? `${num(m[1])}টা ফাইল মোছা` : reason(m[1])}`], [/^Plan approved: (.+)$/, (m) => `পরিকল্পনা অনুমোদন: ${m[1]}`], [/^Stopped: (.+)$/, (m) => `থামিয়েছেন: ${m[1]}`], [/^Everything stopped$/, () => 'সব থামিয়েছেন'], [/^Group opened: (.+)$/, (m) => `গ্রুপ খুলেছেন: ${m[1]}`], [/^Group closed: (.+)\. Its folder was left as it is\.$/, (m) => `গ্রুপ বন্ধ করেছেন: ${m[1]}। ফোল্ডার আগের মতোই আছে।`], [/^Change undone in (.+)$/, (m) => `বদল ফেরত নিয়েছেন: ${m[1]}`], [/^Started: (.+)$/, (m) => `প্রজেক্ট চালু করেছেন: ${m[1]}`], [/^Draft marked as sent by the boss: (.+)$/, (m) => `খসড়া পাঠিয়েছেন: ${m[1]}`], [/^Draft dropped: (.+)$/, (m) => `খসড়া বাদ দিয়েছেন: ${m[1]}`]];
const journalText = (j) => { if (db.settings.lang === 'en') return j.what; for (const [r, f] of JT) { const m = j.what.match(r); if (m) return f(m); } return j.what; };

export function Settings() {
  const s = db.settings, set = (k) => (e) => go('settings', { [k]: e.target ? (e.target.type === 'number' ? Number(e.target.value) : e.target.value) : e });
  return html`<div class="form-page"><section class="panel"><h2>${L('ভাষা আর চেহারা', 'Language and looks')}</h2><div class="two"><${Field} label=${L('পর্দার ভাষা', 'Language on screen')}><select value=${s.lang} onChange=${set('lang')}><option value="bn">বাংলা</option><option value="en">English</option></select><//><${Field} label=${L('AI-রা যে ভাষায় কথা বলবে', 'Language the AIs speak')}><select value=${s.chatLang} onChange=${set('chatLang')}><option value="bn">বাংলা</option><option value="en">English</option></select><//><${Field} label=${L('রঙ', 'Colours')}><select value=${s.theme} onChange=${set('theme')}><option value="light">${L('দিন', 'Day')}</option><option value="dark">${L('রাত', 'Night')}</option></select><//></div></section>
    <section class="panel"><h2>${L('সীমা', 'Limits')}</h2><div class="two"><${Field} label=${L('একসাথে কয়জন AI কাজ করবে', 'AIs working at the same time')} hint=${L('বেশি দিলে পিসি ধীর হয় আর লিমিট তাড়াতাড়ি শেষ হয়।', 'More makes the computer slower and uses limits faster.')}><input type="number" min="1" max="8" value=${s.maxParallel} onChange=${set('maxParallel')} /><//><${Field} label=${L('একবারে সর্বোচ্চ কত মিনিট', 'Most minutes for one run')}><input type="number" min="5" max="480" value=${s.runMinutes} onChange=${set('runMinutes')} /><//><${Field} label=${L('কত মিনিট চুপ থাকলে থামবে', 'Stop after this many silent minutes')}><input type="number" min="2" max="120" value=${s.idleMinutes} onChange=${set('idleMinutes')} /><//></div>
      <${Check} on=${s.useApiKeys} set=${set('useApiKeys')} hint=${L('বন্ধ থাকলে পিসিতে API key থাকলেও ব্যবহার হয় না, তাই হঠাৎ বিল আসে না।', 'Switched off, API keys on this computer are not used, so there is no surprise bill.')}>${L('পিসিতে রাখা API key ব্যবহার করতে দাও', 'Let the tools use API keys found on this computer')}<//></section>
    <section class="panel"><h2>${L('AI Hub', 'AI Hub')}</h2><p>${L('সংস্করণ', 'Version')} ${db.version}. <a href="https://github.com/minhajtanvir1996/AIHub/tree/download" target="_blank" rel="noreferrer">${L('নতুন সংস্করণ আছে কি না দেখুন', 'Look for a newer version')}</a></p>
      <${Do} kind="danger" icon="stop" run=${async () => { if (confirm(L('AI Hub বন্ধ হবে, চলতি কাজও থামবে। পরে আবার খুলে বাকিটা চালানো যায়। বন্ধ করবেন?', 'AI Hub closes and running work stops. You can go on with it later. Close it?'))) await act('quit'); }}>${L('AI Hub বন্ধ করুন', 'Close AI Hub')}<//></section></div>`;
}
