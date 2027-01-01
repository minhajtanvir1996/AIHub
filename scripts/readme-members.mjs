// Prints the member table for the READMEs, from the same list the program uses.
process.env.AIHUB_DATA ||= (await import('node:fs')).mkdtempSync(`${(await import('node:os')).tmpdir()}/aihub-`);
const { PEOPLE } = await import('../server/people.js');
const k = process.argv[2] || 'en';
const hands = (c) => [k === 'bn' ? 'ফাইল' : 'files', c.run && (k === 'bn' ? 'কমান্ড' : 'commands'), c.web && (k === 'bn' ? 'ইন্টারনেট' : 'web'), c.browser && (k === 'bn' ? 'ব্রাউজার' : 'browser')].filter(Boolean).join(', ');
console.log(k === 'bn' ? '| | সদস্য | কী করে | হাত |\n|---|---|---|---|' : '| | Member | What it does | Hands |\n|---|---|---|---|');
for (const p of PEOPLE) console.log(`| <img src="web/avatars/${p.avatar}.svg" width="76" alt="${p.name.en}"> | **${p.name[k]}**${k === 'en' ? ` (${p.name.bn})` : ''}<br>${p.title[k]} | ${p.about[k]} | ${hands(p.can)} |`);
