// Opening a group, and changing its team and rules.
import { html, useState, db, L, T, num, act, toast, Icon, open as go, group } from './lib.js';
import { Button, Check, Do, Field, FolderPicker, Modal } from './parts.js';
import { TeamEditor, teamFrom, teamOf, teamProblem, teamToSend } from './team-editor.js';

const Faces = ({ list }) => html`<span class="stack">${list.slice(0, 7).map((m) => html`<img class="mini-face" src=${`avatars/${m.avatar}.svg`} alt="" />`)}${list.length > 7 && html`<i class="blank">+${num(list.length - 7)}</i>`}</span>`;

/** `like` is the id of a group to copy. */
export function NewGroup({ close, like }) {
  const real = db.engines.some((e) => e.id !== 'demo' && ['ready', 'unknown'].includes(e.state));
  const fresh = { name: '', purpose: '', folder: '', demo: !real, icon: 'group', rules: undefined, members: [], managerId: '', deputyId: '' };
  const fromGroup = (g) => { const t = teamOf(g); return { ...fresh, name: L(`${g.name} (কপি)`, `${g.name} (copy)`), purpose: g.purpose, demo: g.demo, icon: g.icon, rules: g.rules, ...teamFrom(t.members, t.managerId, t.deputyId) }; };
  const [v, set] = useState(() => (like && group(like) ? fromGroup(group(like)) : null));
  const [pick, setPick] = useState(false);
  const [tried, setTried] = useState(false);
  const [touched, setTouched] = useState(false);
  const change = (x) => { set(x); setTouched(true); };
  const person = (id) => db.members.find((m) => m.id === id);
  if (!v) {
    const card = (faces, title, text, go, extra) => html`<li><button onClick=${go}>${faces}<b>${title}</b><span>${text}</span></button>${extra}</li>`;
    return html`<${Modal} title=${L('কীভাবে শুরু করবেন?', 'How do you want to start?')} close=${close} wide>
      <ul class="team-pick">${card(html`<span class="stack"><i class="blank"><${Icon} n="plus" /></i></span>`, L('একদম ফাঁকা', 'Completely empty'), L('নাম, সদস্য, AI, দায়িত্ব, সব নিজে দিন।', 'Name, members, AIs and responsibilities, all yours.'), () => set(fresh))}
        ${db.teams.map((t) => { const ids = [t.manager, ...t.members]; return card(html`<${Faces} list=${ids.map(person)} />`, T(t.name), T(t.purpose), () => set({ ...fresh, name: T(t.name), purpose: T(t.purpose), icon: t.icon, ...teamFrom(ids.map(person), t.manager) })); })}</ul>
      ${db.savedTeams.length > 0 && html`<h3>${L('আপনার রাখা টিম', 'Teams you saved')}</h3><ul class="team-pick">${db.savedTeams.map((t) => card(html`<${Faces} list=${t.members} />`, t.name, t.purpose, () => set({ ...fresh, name: t.name, purpose: t.purpose, icon: t.icon, rules: t.rules, ...teamFrom(t.members, t.managerKey, t.deputyKey) }), html`<button class="forget" onClick=${() => confirm(L(`রাখা টিম "${t.name}" মুছে যাবে। এটা থেকে খোলা গ্রুপ থাকবে।`, `The saved team "${t.name}" will be removed. Groups made from it stay.`)) && act(`teams/${t.id}/remove`).catch(() => {})}>${L('মুছুন', 'Remove')}</button>`))}</ul>`}
      ${db.groups.length > 0 && html`<h3>${L('আগের গ্রুপের মতো', 'Like one of your groups')}</h3><ul class="team-pick">${db.groups.map((g) => card(html`<${Faces} list=${g.memberIds.map(person).filter(Boolean)} />`, g.name, g.purpose, () => set(fromGroup(g))))}</ul>`}<//>`;
  }
  const problem = !v.name.trim() ? L('গ্রুপের একটা নাম দিন।', 'Give the group a name.') : teamProblem(v);
  const make = async () => { setTried(true); if (problem) return; const g = await act('groups', { name: v.name, purpose: v.purpose, folder: v.folder, demo: v.demo, icon: v.icon, rules: v.rules, ...teamToSend(v) }); close(); go(`#/group/${g.id}`); };
  return html`<${Modal} title=${L('নতুন গ্রুপ', 'New group')} close=${close} filled=${touched} wide foot=${html`<${Do} kind="main" icon="check" run=${make}>${L('গ্রুপ খুলুন', 'Open the group')}<//>${tried && problem && html`<span class="alarm">${problem}</span>`}`}>
    <div class="two"><${Field} label=${L('গ্রুপের নাম', 'Name of the group')}><input value=${v.name} maxlength="80" onInput=${(e) => change({ ...v, name: e.target.value })} /><//>
    <${Field} label=${L('কী কাজের জন্য', 'What it is for')}><input value=${v.purpose} onInput=${(e) => change({ ...v, purpose: e.target.value })} /><//></div>
    <${Field} label=${L('কাজের ফোল্ডার', 'Work folder')} hint=${L('এই গ্রুপ শুধু এই ফোল্ডারটাই পাবে। খালি রাখলে Documents-এর ভেতর "AI Hub" নামে নতুন ফোল্ডার হবে।', 'The group gets only this folder. Leave it empty for a new folder under Documents, "AI Hub".')}><div class="with-btn"><input value=${v.folder} placeholder=${db.windows ? 'D:\\Projects\\my-site' : ''} onInput=${(e) => change({ ...v, folder: e.target.value })} /><${Button} icon="folder" onClick=${() => setPick(true)}>${L('বাছুন', 'Browse')}<//></div><//>
    <h3>${L('দল', 'Team')}</h3><p class="hint team-hint">${L('এখানে যা বদলাবেন, শুধু এই গ্রুপের জন্য।', 'What you change here counts for this group only.')}</p>
    <${TeamEditor} v=${v} set=${change} demo=${v.demo} />
    <${Check} on=${v.demo} set=${(x) => change({ ...v, demo: x })} hint=${L('সাইন ইন ছাড়া দেখার জন্য। সবসময় একই ছোট কাজ করে, আপনার কথা বোঝে না।', 'For looking around without a sign-in. It always does the same small job and does not understand you.')}>${L('ডেমো AI দিয়ে চালাও', 'Run with the demo AI')}<//>
    ${pick && html`<${FolderPicker} start=${v.folder} choose=${(p) => change({ ...v, folder: p })} close=${() => setPick(false)} />`}
  <//>`;
}

// what was typed but not saved yet, kept while the boss looks at other pages
const unsaved = new Map();
const plain = (v) => JSON.stringify({ ...v, ...teamToSend(v) });

export function TeamAndRules({ g }) {
  const start = () => ({ name: g.name, purpose: g.purpose, folder: g.folder, startCommand: g.startCommand, startUrl: g.startUrl, demo: g.demo, allowPrograms: g.allowPrograms || [], rules: { ...db.defaultRules, ...g.rules }, ...teamOf(g) });
  const [v, put] = useState(() => unsaved.get(g.id) || start());
  const [base, setBase] = useState(() => plain(start()));
  const dirty = plain(v) !== base;
  const [pick, setPick] = useState(false);
  const [dialog, setDialog] = useState('');
  const [saveAs, setSaveAs] = useState(g.name);
  const set = (x) => { put(x); unsaved.set(g.id, x); };
  const clean = (x) => { put(x); setBase(plain(x)); unsaved.delete(g.id); };
  const rule = (k) => (x) => set({ ...v, rules: { ...v.rules, [k]: x } });
  const problem = !v.name.trim() ? L('গ্রুপের একটা নাম দিন।', 'Give the group a name.') : teamProblem(v);
  const save = async () => {
    if (problem) return toast(problem);
    const same = JSON.stringify(v.allowPrograms) === JSON.stringify(g.allowPrograms || []);
    const open = new Set(v.members.filter((m) => m.open).map((m) => T(m.name)));
    const r = await act(`groups/${g.id}`, { ...v, allowPrograms: same ? undefined : v.allowPrograms, ...teamToSend(v) });
    // new members have their own ids now
    clean({ ...v, members: r.members.map((m) => ({ ...m, open: open.has(T(m.name)) })), managerId: r.managerId, deputyId: r.deputyId || '' });
    toast(L('বদল রাখা হয়েছে।', 'Saved.'));
  };
  return html`<div class="form-page">
    <section class="panel"><header class="head"><h2>${L('দল', 'Team')}</h2><div class="row wrap"><${Button} small icon="copy" onClick=${() => setDialog('copy')}>${L('এই গ্রুপের কপি', 'Copy this group')}<//><${Button} small icon="book" onClick=${() => setDialog('save')}>${L('তৈরি টিম হিসেবে রাখুন', 'Save as a ready team')}<//></div></header>
      <p class="hint team-hint">${L('নাম, AI, দায়িত্ব, সবকিছু শুধু এই গ্রুপের জন্য। অন্য গ্রুপে কিছু বদলাবে না।', 'Names, AIs and responsibilities count for this group only. No other group changes.')}</p>
      <${TeamEditor} v=${v} set=${set} demo=${v.demo} /></section>
    <section class="panel"><h2>${L('গ্রুপ আর ফোল্ডার', 'Group and folder')}</h2>
      <${Field} label=${L('নাম', 'Name')}><input value=${v.name} onInput=${(e) => set({ ...v, name: e.target.value })} /><//>
      <${Field} label=${L('কী কাজের জন্য', 'What it is for')}><textarea rows="2" value=${v.purpose} onInput=${(e) => set({ ...v, purpose: e.target.value })}></textarea><//>
      <${Field} label=${L('কাজের ফোল্ডার', 'Work folder')}><div class="with-btn"><input value=${v.folder} onInput=${(e) => set({ ...v, folder: e.target.value })} /><${Button} icon="folder" onClick=${() => setPick(true)}>${L('বাছুন', 'Browse')}<//></div><//>
      <div class="two"><${Field} label=${L('প্রজেক্ট চালু করার কমান্ড', 'Command that starts the project')} hint=${L('যেমন npm run dev। শুধু আপনি চাপলে চলে।', 'Like npm run dev. Runs only when you press it.')}><input value=${v.startCommand} onInput=${(e) => set({ ...v, startCommand: e.target.value })} /><//><${Field} label=${L('চালু হলে ঠিকানা', 'Its address when running')}><input value=${v.startUrl} placeholder="http://localhost:3000" onInput=${(e) => set({ ...v, startUrl: e.target.value })} /><//></div>
      <${Check} on=${v.demo} set=${(x) => set({ ...v, demo: x })}>${L('ডেমো AI দিয়ে চালাও', 'Run with the demo AI')}<//></section>
    <section class="panel"><h2>${L('নিয়ম', 'Rules')}</h2>
      <${Check} on=${v.rules.discuss} set=${rule('discuss')} hint=${L('বন্ধ রাখলে AI-এর লিমিট কম খরচ হয়।', 'Switch it off to use less of your limits.')}>${L('কাজ শুরুর আগে সদস্যরা পরিকল্পনা নিয়ে কথা বলবে', 'Members talk about the plan before work starts')}<//>
      <${Check} on=${v.rules.approvePlan} set=${rule('approvePlan')}>${L('আমি "ঠিক আছে" না চাপলে কাজ শুরু হবে না', 'Work starts only after I press OK')}<//>
      <${Check} on=${v.rules.formsOnTestSite} set=${rule('formsOnTestSite')} hint=${L('টাকা, অর্ডার আর ডিলিটের বোতামে সবসময় আপনাকে জিজ্ঞেস করবে।', 'Buttons for paying, ordering and deleting always ask you.')}>${L('টেস্টার টেস্ট সাইটের ফর্ম নিজে পাঠাতে পারবে', 'Testers may send forms on the test site')}<//>
      <${Check} on=${v.rules.showEnv} set=${rule('showEnv')} hint=${L('.env ফাইলে সাধারণত গোপন চাবি থাকে। চালু করলে AI-এর কোম্পানির কাছে যেতে পারে।', '.env files usually hold secret keys. Switched on, they can reach the AI companies.')}>${L('AI .env ফাইল দেখতে পারবে', 'AIs may see .env files')}<//>
      <div class="two"><${Field} label=${L('কতবার ফেরত এলে থামবে', 'Stop after this many returns')}><input type="number" min="1" max="10" value=${v.rules.maxReturns} onInput=${(e) => rule('maxReturns')(Number(e.target.value))} /><//><${Field} label=${L('এক কাজে সর্বোচ্চ কতবার AI চলবে', 'Most AI runs in one job')}><input type="number" min="5" max="500" value=${v.rules.maxRuns} onInput=${(e) => rule('maxRuns')(Number(e.target.value))} /><//></div>
      ${v.allowPrograms.length > 0 && html`<${Field} label=${L('যে প্রোগ্রাম আর জিজ্ঞেস করে না', 'Programs that no longer ask')}><div class="row wrap">${v.allowPrograms.map((p) => html`<button class="chip" onClick=${() => set({ ...v, allowPrograms: v.allowPrograms.filter((x) => x !== p) })}>${p} <${Icon} n="x" size=${13} /></button>`)}</div><//>`}</section>
    <div class="save-bar"><div class="row wrap"><${Do} kind="main" icon="check" disabled=${!dirty} run=${save}>${L('বদল রাখুন', 'Save changes')}<//>${dirty && html`<${Button} icon="back" onClick=${() => clean(start())}>${L('আগের মতো', 'Put back')}<//><span class=${problem ? 'alarm' : 'hint'}>${problem || L('এখনো রাখা হয়নি', 'Not saved yet')}</span>`}</div>
      <${Do} kind="danger" icon="x" run=${async () => { if (confirmClose(g)) { await act(`groups/${g.id}/remove`); go('#/'); } }}>${L('গ্রুপ বন্ধ করুন', 'Close the group')}<//></div>
    ${pick && html`<${FolderPicker} start=${v.folder} choose=${(p) => set({ ...v, folder: p })} close=${() => setPick(false)} />`}
    ${dialog === 'copy' && html`<${NewGroup} like=${g.id} close=${() => setDialog('')} />`}
    ${dialog === 'save' && html`<${Modal} title=${L('তৈরি টিম হিসেবে রাখুন', 'Save as a ready team')} close=${() => setDialog('')} foot=${html`<${Do} kind="main" icon="check" disabled=${!saveAs.trim()} run=${async () => { if (dirty) { if (problem) return toast(problem); await save(); } await act(`groups/${g.id}/save-team`, { name: saveAs }); setDialog(''); toast(L('রাখা হয়েছে। নতুন গ্রুপ খোলার সময় পাবেন।', 'Saved. You find it when you open a new group.')); }}>${L('রাখুন', 'Save')}<//>`}><p class="hint">${L('সদস্য, নাম, AI, দায়িত্ব আর নিয়ম রাখা হবে। ফোল্ডার আর চ্যাট না।', 'Keeps the members, names, AIs, responsibilities and rules. Not the folder or the chat.')}</p><${Field} label=${L('টিমের নাম', 'Name of the team')}><input maxlength="80" value=${saveAs} onInput=${(e) => setSaveAs(e.target.value)} /><//><//>`}
  </div>`;
}
const confirmClose = (g) => confirm(L(`"${g.name}" গ্রুপ আর তার চ্যাট মুছে যাবে। ফোল্ডারের ফাইল থাকবে। ঠিক আছে?`, `The group "${g.name}" and its chat will be removed. The files in its folder stay. OK?`));
