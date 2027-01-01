// Opening a group, and changing its team and rules.
import { html, useState, db, L, T, member, engine, act, Icon, open, folderText } from './lib.js';
import { Avatar, Button, Check, Do, Field, FolderPicker, Modal } from './parts.js';

function People({ v, set, demo }) {
  const toggle = (id) => set({ ...v, memberIds: v.memberIds.includes(id) ? v.memberIds.filter((x) => x !== id) : [...v.memberIds, id] });
  return html`<ul class="people-pick">${db.members.map((m) => {
    const on = v.memberIds.includes(m.id) || v.managerId === m.id, boss = v.managerId === m.id;
    return html`<li class=${on ? 'on' : ''}><label><input type="checkbox" checked=${on} disabled=${boss} onChange=${() => toggle(m.id)} /><${Avatar} id=${m.id} size=${40} crown=${boss} /><span><b>${T(m.name)}</b><small>${T(m.title)}</small><small>${demo ? L('ডেমো AI', 'Demo AI') : engine(m.engine).name}</small></span></label>
      <button class="crown-btn" aria-pressed=${boss} title=${L('ম্যানেজার করুন', 'Make manager')} onClick=${() => set({ ...v, managerId: m.id, memberIds: [...new Set([...v.memberIds, m.id])] })}><${Icon} n="crown" size=${16} />${boss ? L('ম্যানেজার', 'Manager') : L('ম্যানেজার করুন', 'Make manager')}</button></li>`;
  })}</ul>`;
}

export function NewGroup({ close }) {
  const ready = db.engines.some((e) => e.id !== 'demo' && ['ready', 'unknown'].includes(e.state));
  const [team, setTeam] = useState(null);
  const [v, set] = useState({ name: '', purpose: '', managerId: 'disha', memberIds: ['disha'], folder: '', demo: !ready, icon: 'group' });
  const [pick, setPick] = useState(false);
  const use = (t) => { setTeam(t?.id || 'own'); if (t) set({ ...v, name: T(t.name), purpose: T(t.purpose), managerId: t.manager, memberIds: [t.manager, ...t.members], icon: t.icon }); };
  if (!team) return html`<${Modal} title=${L('কেমন টিম লাগবে?', 'What kind of team?')} close=${close} wide><div class="team-pick">${db.teams.map((t) => html`<button onClick=${() => use(t)}><span class="stack">${[t.manager, ...t.members].map((id) => html`<${Avatar} id=${id} size=${44} />`)}</span><b>${T(t.name)}</b><span>${T(t.purpose)}</span></button>`)}<button onClick=${() => use(null)}><span class="stack"><i class="blank"><${Icon} n="plus" /></i></span><b>${L('নিজের মতো সাজাই', 'My own team')}</b><span>${L('নাম, ম্যানেজার আর সদস্য নিজে বাছুন।', 'Choose the name, manager and members yourself.')}</span></button></div><//>`;
  return html`<${Modal} title=${L('নতুন গ্রুপ', 'New group')} close=${close} wide foot=${html`<${Do} kind="main" icon="check" run=${async () => { const g = await act('groups', v); close(); open(`#/group/${g.id}`); }}>${L('গ্রুপ খুলুন', 'Open the group')}<//>`}>
    <div class="two"><${Field} label=${L('গ্রুপের নাম', 'Name of the group')}><input value=${v.name} maxlength="80" onInput=${(e) => set({ ...v, name: e.target.value })} /><//>
    <${Field} label=${L('কী কাজের জন্য', 'What it is for')}><input value=${v.purpose} onInput=${(e) => set({ ...v, purpose: e.target.value })} /><//></div>
    <${Field} label=${L('কাজের ফোল্ডার', 'Work folder')} hint=${L('এই গ্রুপ শুধু এই ফোল্ডারটাই পাবে। খালি রাখলে Documents-এর ভেতর "AI Hub" নামে নতুন ফোল্ডার হবে।', 'The group gets only this folder. Leave it empty for a new folder under Documents, "AI Hub".')}><div class="with-btn"><input value=${v.folder} placeholder=${db.windows ? 'D:\\Projects\\my-site' : ''} onInput=${(e) => set({ ...v, folder: e.target.value })} /><${Button} icon="folder" onClick=${() => setPick(true)}>${L('বাছুন', 'Browse')}<//></div><//>
    <h3>${L('দল', 'Team')}</h3><${People} v=${v} set=${set} demo=${v.demo} />
    <${Check} on=${v.demo} set=${(x) => set({ ...v, demo: x })} hint=${L('সাইন ইন ছাড়া দেখার জন্য। সবসময় একই ছোট কাজ করে, আপনার কথা বোঝে না।', 'For looking around without a sign-in. It always does the same small job and does not understand you.')}>${L('ডেমো AI দিয়ে চালাও', 'Run with the demo AI')}<//>
    ${pick && html`<${FolderPicker} start=${v.folder} choose=${(p) => set({ ...v, folder: p })} close=${() => setPick(false)} />`}
  <//>`;
}

export function TeamAndRules({ g }) {
  const [v, set] = useState(() => ({ ...structuredClone(g), rules: { ...db.defaultRules, ...g.rules } }));
  const [pick, setPick] = useState(false);
  const rule = (k) => (x) => set({ ...v, rules: { ...v.rules, [k]: x } });
  return html`<div class="form-page">
    <section class="panel"><h2>${L('দল', 'Team')}</h2><${People} v=${v} set=${set} demo=${v.demo} />
      <${Field} label=${L('উপ-ম্যানেজার', 'Deputy manager')} hint=${L('ম্যানেজার উত্তর দিতে না পারলে সে দায়িত্ব নেয়।', 'Takes over when the manager can not answer.')}><select value=${v.deputyId || ''} onChange=${(e) => set({ ...v, deputyId: e.target.value })}><option value="">${L('কেউ না', 'Nobody')}</option>${v.memberIds.filter((m) => m !== v.managerId).map((m) => html`<option value=${m}>${T(member(m).name)}</option>`)}</select><//></section>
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
      ${v.allowPrograms?.length > 0 && html`<${Field} label=${L('যে প্রোগ্রাম আর জিজ্ঞেস করে না', 'Programs that no longer ask')}><div class="row wrap">${v.allowPrograms.map((p) => html`<button class="chip" onClick=${() => set({ ...v, allowPrograms: v.allowPrograms.filter((x) => x !== p) })}>${p} <${Icon} n="x" size=${13} /></button>`)}</div><//>`}</section>
    <div class="save-bar"><${Do} kind="main" icon="check" run=${() => act(`groups/${g.id}`, v)}>${L('বদল রাখুন', 'Save changes')}<//>
      <${Do} kind="danger" icon="x" run=${async () => { if (confirmClose(g)) { await act(`groups/${g.id}/remove`); open('#/'); } }}>${L('গ্রুপ বন্ধ করুন', 'Close the group')}<//></div>
    ${pick && html`<${FolderPicker} start=${v.folder} choose=${(p) => set({ ...v, folder: p })} close=${() => setPick(false)} />`}
  </div>`;
}
const confirmClose = (g) => confirm(L(`"${g.name}" গ্রুপ আর তার চ্যাট মুছে যাবে। ফোল্ডারের ফাইল থাকবে। ঠিক আছে?`, `The group "${g.name}" and its chat will be removed. The files in its folder stay. OK?`));
export { folderText };
