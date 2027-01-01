// The frame around every page: side menu, title, stop button, and which page is open.
import { html, useEffect, useState, db, useDb, L, num, load, listen, group, waiting, runsNow, act, go, Icon } from './ui/lib.js';
import { Do } from './ui/parts.js';
import { Home, headline } from './ui/home.js';
import { Group } from './ui/group.js';
import { Book, Browsers, Connections, Drafts, Journal, People, Permissions, Person, Settings, Tests, Work } from './ui/pages.js';
import { render } from '/vendor/preact.js';

const useHash = () => { const [h, set] = useState(location.hash); useEffect(() => { const f = () => { set(location.hash); document.querySelector('main')?.scrollTo(0, 0); }; addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []); return h.replace(/^#\/?/, '').split('/').map(decodeURIComponent); };

function App() {
  useDb();
  const [page = '', id, tab] = useHash();
  const [menu, setMenu] = useState(false);
  useEffect(() => { setMenu(false); }, [page, id, tab]);
  if (!db.ready) return html`<div class="loading"><img src="logo.svg" alt="" width="64" /></div>`;
  const w = waiting(), drafts = db.drafts.filter((d) => d.status === 'waiting').length, busy = runsNow().length;
  const line = headline();
  const nav = [['', 'home', L('আজ', 'Today')], ['work', 'board', L('সব কাজ', 'All work')], ['permissions', 'hand', L('অনুমতির ঘর', 'Permissions'), w.length], ['tests', 'test', L('টেস্ট রিপোর্ট', 'Test reports')], ['drafts', 'mail', L('খসড়া', 'Drafts'), drafts], ['browser', 'browser', L('ব্রাউজার', 'Browser')]];
  const nav2 = [['people', 'user', L('সদস্যরা', 'Members')], ['ai', 'plug', L('AI সংযোগ', 'AI connections')], ['book', 'book', L('কোম্পানির খাতা', 'Company book')], ['journal', 'log', L('কাজের খাতা', 'Journal')], ['settings', 'gear', L('সেটিং', 'Settings')]];
  const item = ([k, icon, t, n]) => html`<a href=${`#/${k}`} class=${page === k ? 'on' : ''} aria-current=${page === k ? 'page' : null}><${Icon} n=${icon} /><span>${t}</span>${n > 0 && html`<b>${num(n)}</b>`}</a>`;
  const title = page === 'group' ? group(id)?.name : page === 'person' ? L('সদস্য', 'Member') : [...nav, ...nav2].find((x) => x[0] === page)?.[2];
  const body = { '': () => html`<${Home} />`, group: () => html`<${Group} id=${id} tab=${tab || 'chat'} />`, work: () => html`<${Work} />`, permissions: () => html`<${Permissions} />`, tests: () => html`<${Tests} id=${id} />`, drafts: () => html`<${Drafts} />`, browser: () => html`<${Browsers} />`, people: () => html`<${People} />`, person: () => html`<${Person} id=${id} key=${id} />`, ai: () => html`<${Connections} />`, book: () => html`<${Book} />`, journal: () => html`<${Journal} />`, settings: () => html`<${Settings} />` }[page];
  return html`<div class=${`app page-${page || 'home'} ${menu ? 'menu-open' : ''}`}>
    <aside class="side"><a class="brand" href="#/"><img src="logo.svg" alt="" width="34" /><span>AI Hub</span></a>
      <nav>${nav.map(item)}</nav>
      <div class="side-groups"><h4>${L('গ্রুপ', 'Groups')}</h4>${db.groups.map((g) => { const n = waiting(g.id).length, on = runsNow((r) => r.groupId === g.id).length; return html`<a href=${`#/group/${g.id}`} class=${page === 'group' && id === g.id ? 'on' : ''}><i class=${`dot s-${n ? 'orange' : on ? 'blue' : 'grey'}`}></i><span>${g.name}</span>${n > 0 && html`<b>${num(n)}</b>`}</a>`; })}</div>
      <nav class="low">${nav2.map(item)}</nav></aside>
    <button class="shade" aria-label=${L('মেনু বন্ধ', 'Close menu')} onClick=${() => setMenu(false)}></button>
    <div class="stage"><header class="top"><button class="menu-btn" aria-label=${L('মেনু', 'Menu')} onClick=${() => setMenu(true)}><i></i><i></i><i></i></button><div class="title"><h1>${title}</h1>${page === '' && db.groups.length > 0 && html`<p class=${line[1] ? 'hot' : ''}>${line[0]}</p>`}</div>
        ${!db.online && html`<span class="offline">${db.app ? L('AI Hub বন্ধ হয়ে গেছে। ডেস্কটপের আইকন থেকে আবার খুলুন।', 'AI Hub has stopped. Open it again from its icon.') : L('AI Hub বন্ধ। কালো জানালাটা খোলা আছে কি না দেখুন।', 'AI Hub is not running. Is its window still open?')}</span>`}
        <button class="ghost" aria-label=${L('দিন বা রাত', 'Day or night')} onClick=${() => go('settings', { theme: db.settings.theme === 'dark' ? 'light' : 'dark' })}><${Icon} n=${db.settings.theme === 'dark' ? 'sun' : 'moon'} /></button>
        <${Do} kind="stop" icon="stop" disabled=${!busy} run=${() => act('stop-all')}>${L('সব থামাও', 'Stop all')}<//></header>
      <main>${body ? body() : null}</main></div>
    ${db.toast && html`<div class="toast" role="status">${db.toast}</div>`}</div>`;
}

load().then(() => { listen(); render(html`<${App} />`, document.body); });
setInterval(() => load().catch(() => {}), 300000); // times like "limit returns at" stay true
