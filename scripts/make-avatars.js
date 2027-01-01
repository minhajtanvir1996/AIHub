// Draws the twelve members as SVG files in web/avatars. Original drawings, one style, readable at 32 px.
import fs from 'node:fs';
import path from 'node:path';

const OUT = path.resolve(import.meta.dirname, '..', 'web', 'avatars');
const INK = '#2a2320';
const skin = { a: ['#8d5a3b', '#75482d'], b: ['#b57a52', '#99633f'], c: ['#cf9a6e', '#b57f54'], d: ['#6f4630', '#5a3725'], e: ['#dcae86', '#c29069'] };

// ---- shared parts (canvas 200 x 200, face centre 100,88) ----
const head = (s) => `<path d="M84 118h32v26c0 9-7 15-16 15s-16-6-16-15z" fill="${skin[s][1]}"/>
<path d="M66 82c0-24 14-38 34-38s34 14 34 38c0 30-15 48-34 48S66 112 66 82z" fill="${skin[s][0]}"/>
<ellipse cx="65" cy="90" rx="6" ry="9" fill="${skin[s][0]}"/><ellipse cx="135" cy="90" rx="6" ry="9" fill="${skin[s][0]}"/>`;
const face = (s, { brow = INK, mouth = 'smile', eyes = 'dot' } = {}) => {
  const e = eyes === 'dot' ? `<ellipse cx="86" cy="89" rx="3.6" ry="4.4" fill="${INK}"/><ellipse cx="114" cy="89" rx="3.6" ry="4.4" fill="${INK}"/>`
    : `<path d="M80 90q6-6 12 0M108 90q6-6 12 0" fill="none" stroke="${INK}" stroke-width="3.4" stroke-linecap="round"/>`;
  const m = { smile: `<path d="M90 110q10 9 20 0" fill="none" stroke="${INK}" stroke-width="3.2" stroke-linecap="round"/>`,
    open: '<path d="M88 108h24c0 9-5 14-12 14s-12-5-12-14z" fill="#5b1f1f"/><path d="M90 108h20v4H90z" fill="#fff"/>',
    calm: `<path d="M91 112h18" stroke="${INK}" stroke-width="3.2" stroke-linecap="round"/>`,
    side: `<path d="M92 112q9 4 17-3" fill="none" stroke="${INK}" stroke-width="3.2" stroke-linecap="round"/>` }[mouth];
  return `${e}<path d="M79 79q7-5 14-1M107 78q7-4 14 1" fill="none" stroke="${brow}" stroke-width="3.6" stroke-linecap="round"/><path d="M100 90l-4 11h6" fill="none" stroke="${skin[s][1]}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>${m}`;
};
const body = (c) => `<path d="M26 200c2-34 24-52 58-56l16 10 16-10c34 4 56 22 58 56z" fill="${c}"/>`;
const glasses = (c = INK, round = true) => (round
  ? `<g fill="#fff" fill-opacity=".25" stroke="${c}" stroke-width="3.4"><circle cx="85" cy="89" r="12"/><circle cx="115" cy="89" r="12"/></g><path d="M97 87q3-2 6 0M73 86l-8-2M127 86l8-2" stroke="${c}" stroke-width="3.4" fill="none"/>`
  : `<g fill="#fff" fill-opacity=".25" stroke="${c}" stroke-width="3.4"><rect x="72" y="79" width="25" height="19" rx="5"/><rect x="103" y="79" width="25" height="19" rx="5"/></g><path d="M97 86h6M72 85l-7-2M128 85l7-2" stroke="${c}" stroke-width="3.4" fill="none"/>`);

const PEOPLE = {
  // manager: blazer, collar, a folder under the arm
  disha: { bg: '#f4c95d', art: () => `<path d="M60 70c-4-34 18-46 42-45 26 1 40 18 37 46 3 22 1 46-8 62l-14-6c8-20 10-40 4-54-16 2-34-2-44-12-4 8-9 14-15 17-2 22 0 38 8 50l-12 6C50 116 56 92 60 70z" fill="#3a2418"/>${body('#25434a')}${head('b')}
<path d="M84 144l16 14 16-14 7 6-17 24-6-8-6 8-17-24z" fill="#fff"/><path d="M78 146l16 54H60zM122 146l-16 54h34z" fill="#1b3238"/>
<path d="M64 78c2-26 16-38 38-37 20 1 32 13 34 36-14 0-30-5-40-16-6 10-18 16-32 17z" fill="#3a2418"/>${face('b', { mouth: 'smile' })}
<path d="M132 168l40-9 8 41h-40z" fill="#e4572e"/><path d="M140 176l26-6M142 185l26-6" stroke="#fff" stroke-width="4" stroke-linecap="round"/>` },
  // designer: beret, scarf, brush behind the ear
  tuli: { bg: '#f7a7a0', art: () => `<path d="M58 84c-6 26-4 44 2 56h80c6-12 8-30 2-56z" fill="#1f1a1d"/>${body('#f5efe3')}<path d="M42 160h116M36 176h128M32 192h136" stroke="#d1495b" stroke-width="7"/>${head('c')}
<path d="M65 86c-1-16 3-27 12-33h46c9 6 13 17 12 33-4-10-9-17-16-22H81c-7 5-12 12-16 22z" fill="#1f1a1d"/>${face('c', { mouth: 'smile' })}
<path d="M52 54c-2-20 22-33 50-32 30 1 50 14 46 30-2 9-14 10-46 9-32 1-48 2-50-7z" fill="#d1495b"/><path d="M98 23l3-9" stroke="#d1495b" stroke-width="6" stroke-linecap="round"/>
<path d="M128 104l30-52" stroke="#c98b3a" stroke-width="6" stroke-linecap="round"/><path d="M154 58l5-22 12-4-3 13-7 16z" fill="#2c7da0"/>` },
  // front-end: big headphones, hoodie
  rup: { bg: '#8ecae6', art: () => `${body('#f28f3b')}<path d="M62 152c10 22 66 22 76 0l-14-10c-10 10-38 10-48 0z" fill="#d97425"/><path d="M84 164v22M116 164v22" stroke="#fff" stroke-width="4" stroke-linecap="round"/>${head('a')}
<path d="M64 80c-6-32 14-50 40-48 22 0 36 16 32 46-4-8-8-12-12-16-8 4-18 2-22-4-4 8-22 10-28 6-4 4-8 9-10 16z" fill="#171312"/><path d="M76 38l6-14 9 9 9-15 10 13 12-9 4 15z" fill="#171312"/>${face('a', { mouth: 'open' })}
<path d="M58 88c-4-44 22-62 42-62s46 18 42 62" fill="none" stroke="#2b2d42" stroke-width="8"/><rect x="48" y="78" width="18" height="32" rx="9" fill="#ef476f"/><rect x="134" y="78" width="18" height="32" rx="9" fill="#ef476f"/>` },
  // back-end: beard, square glasses, checked shirt
  bhit: { bg: '#a3b18a', art: () => `${body('#3d5a80')}<path d="M52 150v50M76 146v54M124 146v54M148 150v50M34 172h132M28 190h144" stroke="#2c4463" stroke-width="6"/><path d="M84 144l16 20 16-20 8 8-18 26-6-8-6 8-18-26z" fill="#e9eef4"/>${head('b')}
<path d="M66 88c0 36 14 50 34 50s34-14 34-50c-4 8-8 12-14 13-8-5-32-5-40 0-6-1-10-5-14-13z" fill="#2b1d16"/><path d="M90 111q10 7 20 0" fill="none" stroke="#e7b99a" stroke-width="4" stroke-linecap="round"/>
<path d="M63 80c-3-32 14-46 38-46s40 14 36 46c-4-10-8-16-13-20-16 4-34 4-48 0-5 4-10 10-13 20z" fill="#2b1d16"/><ellipse cx="86" cy="89" rx="3.6" ry="4.4" fill="${INK}"/><ellipse cx="114" cy="89" rx="3.6" ry="4.4" fill="${INK}"/><path d="M100 90l-4 10h6" fill="none" stroke="${skin.b[1]}" stroke-width="3" stroke-linecap="round"/>${glasses('#111', false)}` },
  // tester: lens in hand, short bob
  nirikh: { bg: '#b8b3e9', art: () => `<path d="M58 78c-4-32 16-46 42-46s46 14 42 46c2 18 0 32-6 42H64c-6-10-8-24-6-42z" fill="#4a2c2a"/>${body('#2a9d8f')}<path d="M78 147l22 20 22-20" fill="none" stroke="#1f766c" stroke-width="7"/>${head('e')}
<path d="M64 88c-2-28 10-44 36-44s38 16 36 44c-3-10-7-16-12-19-16 4-32 4-48 0-5 3-9 9-12 19z" fill="#4a2c2a"/>${face('e', { mouth: 'side' })}
<path d="M142 142l20 34" stroke="#7a4e2d" stroke-width="10" stroke-linecap="round"/><circle cx="130" cy="116" r="24" fill="#dff6ff" fill-opacity=".62" stroke="#2b2d42" stroke-width="7"/><path d="M118 108q5-9 14-9" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round"/>` },
  // security: cap with a shield
  prohori: { bg: '#e07a5f', art: () => `${body('#1d3557')}<path d="M62 150l8 50M138 150l-8 50" stroke="#14273f" stroke-width="6"/><path d="M100 168l17 6c0 14-6 22-17 28-11-6-17-14-17-28z" fill="#ffd166"/><path d="M92 183l6 6 11-12" fill="none" stroke="#1d3557" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>${head('d')}
<path d="M64 84l3-16h66l3 16-5 8-4-12H73l-4 12z" fill="#120d0b"/>${face('d', { mouth: 'calm', brow: '#120d0b' })}
<path d="M62 66c0-26 16-38 38-38s38 12 38 38z" fill="#1d3557"/><path d="M60 64h80c8 0 12 5 13 10-32-5-74-5-106 0 1-5 5-10 13-10z" fill="#14273f"/><circle cx="100" cy="47" r="7" fill="#ffd166"/>` },
  // researcher: curls, binoculars on a strap
  sondhan: { bg: '#90be6d', art: () => `<g fill="#3b2314"><circle cx="66" cy="62" r="18"/><circle cx="58" cy="84" r="15"/><circle cx="82" cy="42" r="19"/><circle cx="108" cy="36" r="19"/><circle cx="130" cy="52" r="19"/><circle cx="142" cy="76" r="16"/><circle cx="140" cy="98" r="12"/><circle cx="60" cy="102" r="12"/></g>${body('#e9c46a')}<path d="M70 148l22 44M130 148l-22 44" stroke="#7a4e2d" stroke-width="6"/>${head('c')}
<path d="M68 78c4-14 14-22 32-22s28 8 32 22c-10-6-20-9-32-9s-22 3-32 9z" fill="#3b2314"/>${face('c', { mouth: 'open' })}
<g fill="#343a40"><rect x="70" y="164" width="27" height="32" rx="8"/><rect x="103" y="164" width="27" height="32" rx="8"/><rect x="92" y="170" width="16" height="12"/></g><circle cx="83" cy="190" r="8" fill="#8ecae6"/><circle cx="117" cy="190" r="8" fill="#8ecae6"/>` },
  // writer: bun with a pen through it, round glasses
  kolom: { bg: '#cdb4db', art: () => `<path d="M72 30l62-16" stroke="#1d4e89" stroke-width="7" stroke-linecap="round"/><path d="M134 10l14 1-11 9z" fill="#ffd166"/><circle cx="102" cy="26" r="19" fill="#20140f"/>${body('#6d597a')}<path d="M82 145c4 12 32 12 36 0l10 4c-6 24-50 24-56 0z" fill="#8a7399"/>${head('b')}
<path d="M64 86c-3-30 12-45 36-45s39 15 36 45c-4-15-12-25-22-28-10 7-30 8-38 6-6 5-10 12-12 22z" fill="#20140f"/>${face('b', { mouth: 'smile', eyes: 'arc' })}${glasses('#5a3e2b')}` },
  // email: satchel and an envelope
  chithi: { bg: '#ffb703', art: () => `${body('#bc4749')}<path d="M58 146l92 54" stroke="#6b2d1a" stroke-width="10"/><path d="M84 143q16 14 32 0l6 5q-22 22-44 0z" fill="#fff"/>${head('a')}
<path d="M62 86c-5-34 12-52 40-52 24 0 40 16 35 50-3-9-7-15-11-19-20 2-36-3-46-13-3 12-10 24-18 34z" fill="#241712"/>${face('a', { mouth: 'smile' })}
<g transform="rotate(-8 138 166)"><rect x="106" y="146" width="62" height="42" rx="5" fill="#fff" stroke="${INK}" stroke-width="3.4"/><path d="M108 150l29 22 29-22" fill="none" stroke="${INK}" stroke-width="3.4" stroke-linejoin="round"/><circle cx="137" cy="172" r="6" fill="#bc4749"/></g>` },
  // graphics: dyed side cut, paint on the cheek
  chhobi: { bg: '#80d8c3', art: () => `<path d="M62 84c-8-34 12-56 44-54 26 2 40 24 34 62-2 18-4 30-10 40h-16l8-62z" fill="#7b2cbf"/>${body('#22223b')}<path d="M100 156v44" stroke="#3a3a5c" stroke-width="5"/><circle cx="74" cy="176" r="8" fill="#ffd166"/><circle cx="92" cy="188" r="6" fill="#ef476f"/><circle cx="126" cy="174" r="9" fill="#06d6a0"/>${head('e')}
<path d="M66 82c0-24 14-42 40-42 22 0 32 18 30 46-4-14-12-24-22-26-16 2-36 6-48 22z" fill="#7b2cbf"/><path d="M66 82c-2-14 2-24 8-30l8 8c-8 6-13 13-16 22z" fill="#2c1a3d"/>${face('e', { mouth: 'open' })}<path d="M116 100l12-4M118 106l11-3" stroke="#06d6a0" stroke-width="5" stroke-linecap="round"/>` },
  // data: turtleneck, neat grey hair, chart card
  hishab: { bg: '#a8dadc', art: () => `${body('#40514e')}<path d="M80 138h40v18c-10 8-30 8-40 0z" fill="#566b67"/>${head('d')}
<path d="M63 82c-4-32 14-46 38-46s40 14 36 46c-3-10-7-16-12-19-18 3-32 0-44-6-7 5-14 13-18 25z" fill="#8d99ae"/>${face('d', { mouth: 'calm', brow: '#8d99ae' })}<path d="M88 105q12-7 24 0" fill="none" stroke="#8d99ae" stroke-width="5" stroke-linecap="round"/>
<g transform="rotate(6 146 172)"><rect x="116" y="146" width="58" height="48" rx="6" fill="#fff" stroke="${INK}" stroke-width="3.4"/><path d="M128 184v-12M141 184v-22M154 184v-16M164 184v-28" stroke="#e76f51" stroke-width="7"/></g>` },
  // helper: headset with a microphone, wrench in the pocket
  sohayok: { bg: '#f6bd60', art: () => `${body('#4d908e')}<path d="M70 146v54M130 146v54" stroke="#37706e" stroke-width="12"/><rect x="82" y="170" width="36" height="30" rx="4" fill="#37706e"/><path d="M100 182v-22" stroke="#dfe7e6" stroke-width="7" stroke-linecap="round"/><path d="M92 156a9 9 0 1 1 16 0l-5-1v-7h-6v7z" fill="#dfe7e6"/>${head('c')}
<path d="M64 80c-3-30 12-46 37-46 24 0 38 14 35 44-5-10-9-15-13-17-8 5-15 5-22 2-10 5-26 4-37 17z" fill="#5c3d2e"/>${face('c', { mouth: 'smile', eyes: 'arc' })}
<path d="M62 86c-2-40 18-56 38-56s40 16 38 56" fill="none" stroke="#2b2d42" stroke-width="6"/><rect x="54" y="80" width="14" height="24" rx="7" fill="#2b2d42"/><rect x="132" y="80" width="14" height="24" rx="7" fill="#2b2d42"/><path d="M61 102c2 16 12 22 24 22" fill="none" stroke="#2b2d42" stroke-width="4"/><circle cx="87" cy="124" r="5" fill="#2b2d42"/>` },
};

fs.mkdirSync(OUT, { recursive: true });
for (const [id, p] of Object.entries(PEOPLE)) {
  fs.writeFileSync(path.join(OUT, `${id}.svg`), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" role="img"><defs><clipPath id="c"><rect width="200" height="200" rx="0"/></clipPath></defs><rect width="200" height="200" fill="${p.bg}"/><g clip-path="url(#c)">${p.art().replace(/\n/g, '')}</g></svg>\n`);
  // the same person without the background, for the office scene
  fs.writeFileSync(path.join(OUT, `${id}-cut.svg`), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200">${p.art().replace(/\n/g, '')}</svg>\n`);
}
console.log(`${Object.keys(PEOPLE).length} members drawn in ${OUT}`);
