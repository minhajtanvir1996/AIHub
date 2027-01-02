// The team of one group: who is in it, under which name, on which AI, responsible for what. Used for new and existing groups.
import { html, useEffect, useRef, useState, db, L, T, engine, firstChoice, onReadyAi, works, Icon } from './lib.js';
import { Avatar, Button, Check, Field, Modal, NotReady } from './parts.js';

let n = 0;
const key = () => `k${++n}`;
export const ready = () => db.members.filter((m) => !m.groupId);
const copy = (m) => ({ key: key(), from: m.from ?? (m.groupId ? '' : m.id), ...structuredClone({ name: m.name, title: m.title, about: m.about, skills: m.skills, avatar: m.avatar, engine: m.engine, backup: m.backup || '', model: m.model || '', extra: m.extra || '', can: m.can }) });
const blank = (used) => ({ key: key(), from: '', name: { bn: '', en: '' }, title: { bn: '', en: '' }, about: { bn: '', en: '' }, skills: { bn: '', en: '' }, avatar: ready().filter((m) => m.builtIn).map((m) => m.avatar).find((a) => !used.includes(a)) || 'sohayok', engine: firstChoice(), backup: '', model: '', extra: '', can: { run: false, web: false, browser: false }, open: true, fresh: true });
const idOf = (m) => m.id || m.key;
const digits = (x) => (db.settings.lang === 'bn' ? String(x).replace(/\d/g, (d) => '০১২৩৪৫৬৭৮৯'[d]) : String(x));

/** A name nobody in the list has yet: "রূপ", then "রূপ ২". */
function freeName(name, list) {
  const taken = new Set(list.flatMap((m) => [m.name.bn, m.name.en]).map((x) => x.toLowerCase()));
  if (!taken.has(name.bn.toLowerCase()) && !taken.has(name.en.toLowerCase())) return name;
  const base = { bn: name.bn.replace(/ [০-৯\d]+$/, ''), en: name.en.replace(/ [০-৯\d]+$/, '') };
  for (let i = 2; ; i++) { const t = { bn: `${base.bn} ${digits(i)}`, en: `${base.en} ${i}` }; if (!taken.has(t.bn.toLowerCase()) && !taken.has(t.en.toLowerCase())) return t; }
}
export function withMember(v, m) {
  const add = { ...m, name: freeName(m.name, v.members) };
  return { ...v, members: [...v.members, add], managerId: v.managerId || idOf(add) };
}

/** What the form starts with. */
export const teamFrom = (members, managerId, deputyId) => {
  const ids = new Map(), list = members.map((m) => { const c = copy(m); ids.set(m.id || m.key, c.key); return c; });
  return { members: list, managerId: ids.get(managerId) || list[0]?.key || '', deputyId: ids.get(deputyId) || '' };
};
export const teamOf = (g) => ({ members: g.memberIds.map((id) => structuredClone(db.members.find((m) => m.id === id))).filter(Boolean), managerId: g.managerId, deputyId: g.deputyId || '' });
/** Without the things that only the screen needs. */
export const teamToSend = (v) => ({ members: v.members.map(({ open, fresh, ...m }) => m), managerId: v.managerId, deputyId: v.deputyId });

/** The first thing that is missing, in words, or ''. */
export function teamProblem(v) {
  if (v.members.length < 2) return L('ম্যানেজার ছাড়া অন্তত একজন সদস্য লাগবে।', 'At least one member besides the manager is needed.');
  const no = v.members.find((m) => !(m.name.bn || m.name.en).trim());
  if (no) return L('প্রত্যেক সদস্যের একটা নাম দিন।', 'Give every member a name.');
  const seen = new Set();
  for (const m of v.members) for (const x of new Set([m.name.bn, m.name.en].map((y) => y.trim().toLowerCase()))) { if (seen.has(x)) return L(`"${T(m.name)}" নামে দুজন আছে। একজনের নাম বদলান।`, `Two members are called "${T(m.name)}". Change one name.`); seen.add(x); }
  return '';
}

const MODELS = { claude: ['opus', 'sonnet', 'haiku'] };
function MemberCard({ m, set, v, remove, twin, demo }) {
  const id = idOf(m), boss = v.managerId === id, deputy = v.deputyId === id, e = engine(m.engine), caps = demo ? {} : e.caps || {};
  const [faces, setFaces] = useState(false);
  const name = useRef();
  useEffect(() => { if (m.fresh) name.current?.focus(); }, []);
  // a text changed here counts for both languages, so nobody is left with an old name in the other one
  const text = (k) => ({ value: T(m[k]), onInput: (x) => set({ ...m, [k]: { bn: x.target.value, en: x.target.value } }) });
  const can = (k) => (on) => set({ ...m, can: { ...m.can, [k]: on } });
  const not = (k) => (!demo && m.can[k] && !caps[k] ? L(`${e.name} দিয়ে এটা হয় না। অন্য AI বাছুন।`, `${e.name} can not do this. Choose another AI.`) : '');
  const real = db.engines.filter((x) => x.id !== 'demo');
  return html`<li class=${`member-card ${m.open ? 'open' : ''} ${boss ? 'boss' : ''}`}>
    <div class="line"><button class="face" title=${L('অবতার বদলান', 'Change avatar')} aria-label=${L('অবতার বদলান', 'Change avatar')} onClick=${() => setFaces(!faces)}><img src=${`avatars/${m.avatar}.svg`} alt="" />${boss && html`<i class="crown"><${Icon} n="crown" size=${15} /></i>`}</button>
      <label><span>${L('নাম', 'Name')}</span><input ref=${name} maxlength="30" ...${text('name')} placeholder=${L('যেমন রাফি', 'Like Rafi')} /></label>
      <label><span>${L('পদ', 'Role')}</span><input maxlength="60" ...${text('title')} placeholder=${L('যেমন লোগো ডিজাইনার', 'Like logo designer')} /></label>
      <label><span>${L('কোন AI', 'Which AI')}</span><select value=${m.engine} onChange=${(x) => set({ ...m, engine: x.target.value, backup: m.backup === x.target.value ? '' : m.backup, model: '' })}>${real.map((x) => html`<option value=${x.id}>${x.name}${demo || works(x.id) ? '' : L(' (চালু না)', ' (not ready)')}</option>`)}</select></label>
      <div class="tools"><button class="more" aria-label=${m.open ? L('গুটিয়ে রাখুন', 'Close') : L('বিস্তারিত', 'Details')} aria-expanded=${!!m.open} onClick=${() => set({ ...m, open: !m.open })}><span>${m.open ? L('গুটিয়ে রাখুন', 'Close') : L('বিস্তারিত', 'Details')}</span><${Icon} n="right" size=${15} /></button><button class="x" title=${L('দল থেকে সরান', 'Take out')} aria-label=${L(`${T(m.name)}-কে দল থেকে সরান`, `Take ${T(m.name)} out`)} onClick=${remove}><${Icon} n="x" size=${17} /></button></div></div>
    ${faces && html`<div class="avatar-pick">${ready().filter((x) => x.builtIn).map((x) => html`<button class=${m.avatar === x.avatar ? 'on' : ''} aria-label=${T(x.title)} onClick=${() => { set({ ...m, avatar: x.avatar }); setFaces(false); }}><img src=${`avatars/${x.avatar}.svg`} alt="" /></button>`)}</div>`}
    ${!m.open && html`<p class="sum">${boss ? html`<b>${L('ম্যানেজার', 'Manager')}</b> ` : deputy ? html`<b>${L('উপ-ম্যানেজার', 'Deputy')}</b> ` : ''}${T(m.about) || html`<span class="hint">${L('দায়িত্ব লেখা নেই', 'No responsibility written')}</span>`}</p>`}
    ${m.open && html`<div class="fold">
      <${Field} label=${L('এই গ্রুপে কী কী দায়িত্ব', 'What it is responsible for in this group')} hint=${L('ম্যানেজার এটা দেখে কাজ ভাগ করে।', 'The manager splits the work by this.')}><textarea rows="2" maxlength="1200" ...${text('about')} placeholder=${L('যেমন: সব পাতার লেখা আর বানান দেখা', 'Like: texts and spelling on all pages')}></textarea><//>
      <${Field} label=${L('আপনার নিজের নির্দেশ', 'Your own instructions')} hint=${L('এভাবে কাজ করবে, এটা করবে না, এমন যা কিছু।', 'How it should work, and what it should not do.')}><textarea rows="3" maxlength="4000" value=${m.extra} onInput=${(x) => set({ ...m, extra: x.target.value })}></textarea><//>
      <${Field} label=${L('কী ভালো পারে', 'Good at')}><input maxlength="300" ...${text('skills')} /><//>
      <div class="two"><${Field} label=${L('বদলি AI', 'Backup AI')} hint=${L('প্রথমটার লিমিট শেষ হলে এটা ধরে।', 'Goes on when the limit of the first is used up.')}><select value=${m.backup} onChange=${(x) => set({ ...m, backup: x.target.value })}><option value="">${L('নেই', 'None')}</option>${real.filter((x) => x.id !== m.engine).map((x) => html`<option value=${x.id}>${x.name}</option>`)}</select><//>
      <${Field} label=${L('মডেল', 'Model')} hint=${L('না জানলে খালি রাখুন, ওই AI-এর সাধারণটাই চলবে।', 'Leave empty to use the usual one of that AI.')}><input value=${m.model} list=${`models-${id}`} onInput=${(x) => set({ ...m, model: x.target.value })} /><datalist id=${`models-${id}`}>${(MODELS[m.engine] || []).map((x) => html`<option value=${x}></option>`)}</datalist><//></div>
      <fieldset><legend>${L('কী কী করতে পারবে', 'What it may do')}</legend>
        <p class="always"><${Icon} n="check" size=${17} />${L('ফাইল পড়া আর লেখা, নিজের কপিতে', 'Read and write files, in its own copy')}</p>
        <${Check} on=${m.can.run} set=${can('run')} hint=${not('run')}>${L('ফোল্ডারে কমান্ড চালাবে', 'Run commands in the folder')}<//>
        <${Check} on=${m.can.web} set=${can('web')} hint=${not('web')}>${L('ইন্টারনেটে খুঁজবে', 'Search the web')}<//>
        <${Check} on=${m.can.browser} set=${can('browser')} hint=${not('browser')}>${L('ভেতরের ব্রাউজারে সাইট টেস্ট করবে', 'Test sites in the built-in browser')}<//></fieldset>
      <${Button} small icon="copy" onClick=${twin}>${L('এর মতো আরেকজন যোগ করুন', 'Add another one like this')}<//>
    </div>`}</li>`;
}

export function TeamEditor({ v, set, demo }) {
  const [pick, setPick] = useState(false);
  const change = (id) => (m) => set({ ...v, members: v.members.map((x) => (idOf(x) === id ? m : x)) });
  const remove = (id) => () => { const rest = v.members.filter((x) => idOf(x) !== id); set({ ...v, members: rest, managerId: v.managerId === id ? (rest[0] ? idOf(rest[0]) : '') : v.managerId, deputyId: v.deputyId === id ? '' : v.deputyId }); };
  const who = (skip) => v.members.filter((m) => idOf(m) !== skip).map((m) => html`<option value=${idOf(m)}>${T(m.name) || L('নাম নেই', 'No name')}${T(m.title) ? `, ${T(m.title)}` : ''}</option>`);
  const does = (k) => v.members.some((m) => m.can[k] && (demo || engine(m.engine).caps?.[k]));
  const hand = (k, text) => html`<span class=${does(k) ? 'yes' : 'no'}><${Icon} n=${does(k) ? 'check' : 'x'} size=${15} />${text}</span>`;
  const move = (to) => set({ ...v, members: v.members.map((m) => (works(m.engine) ? m : { ...m, engine: to, model: '', backup: m.backup === to ? '' : m.backup })) });
  return html`<div class="team-editor">
    ${!demo && html`<${NotReady} members=${v.members} move=${move} />`}
    ${v.members.length > 0 && html`<div class="two"><${Field} label=${L('ম্যানেজার', 'Manager')} hint=${L('আপনার কথা শুনে সে বাকিদের কাজ ভাগ করে দেয়।', 'Listens to you and splits the work among the others.')}><select value=${v.managerId} onChange=${(e) => set({ ...v, managerId: e.target.value, deputyId: v.deputyId === e.target.value ? '' : v.deputyId })}>${who()}</select><//>
      <${Field} label=${L('উপ-ম্যানেজার', 'Deputy manager')} hint=${L('ম্যানেজার উত্তর দিতে না পারলে সে ধরে।', 'Takes over when the manager can not answer.')}><select value=${v.deputyId} onChange=${(e) => set({ ...v, deputyId: e.target.value })}><option value="">${L('কেউ না', 'Nobody')}</option>${who(v.managerId)}</select><//></div>`}
    <ul class="member-cards">${v.members.map((m) => html`<${MemberCard} key=${idOf(m)} m=${m} v=${v} demo=${demo} set=${change(idOf(m))} remove=${remove(idOf(m))} twin=${() => set(withMember(v, { ...copy(m), open: true, fresh: true }))} />`)}</ul>
    ${!v.members.length && html`<p class="hint none">${L('এখনো কেউ নেই। প্রথম যাকে যোগ করবেন, সে-ই ম্যানেজার হবে। পরে বদলানো যায়।', 'Nobody yet. The first one you add becomes the manager. You can change that later.')}</p>`}
    <div class="row wrap add-member"><${Button} icon="plus" disabled=${v.members.length >= 40} onClick=${() => set(withMember(v, blank(v.members.map((m) => m.avatar))))}>${L('নিজের মতো সদস্য', 'Your own member')}<//><${Button} icon="user" disabled=${v.members.length >= 40} onClick=${() => setPick(true)}>${L('তৈরি সদস্য থেকে', 'From the ready members')}<//></div>
    ${v.members.length > 0 && html`<p class="hands-line"><span>${L('এই দল পারে:', 'This team can:')}</span>${hand('run', L('কমান্ড চালাতে', 'run commands'))}${hand('web', L('ইন্টারনেটে খুঁজতে', 'search the web'))}${hand('browser', L('সাইট হাতে টেস্ট করতে', 'test sites by hand'))}</p>`}
    ${pick && html`<${Modal} title=${L('তৈরি সদস্য', 'Ready members')} close=${() => setPick(false)} wide foot=${html`<${Button} kind="main" icon="check" onClick=${() => setPick(false)}>${L('হয়েছে', 'Done')}<//>`}><p class="hint">${L('চাপলেই যোগ হবে। একজনকে কয়েকবারও নেওয়া যায়, আলাদা নামে।', 'Press to add. One can be added several times, under different names.')}</p><ul class="ready-pick">${ready().map((m) => { const c = v.members.filter((x) => x.from === m.id).length; return html`<li><button onClick=${() => set(withMember(v, onReadyAi(copy(m))))}><${Avatar} id=${m.id} size=${44} /><span><b>${T(m.name)}</b><small>${T(m.title)}, ${engine(onReadyAi(m).engine).name}</small></span>${c > 0 ? html`<em>${digits(c)}</em>` : html`<${Icon} n="plus" size=${18} />`}</button></li>`; })}</ul><//>`}
  </div>`;
}
