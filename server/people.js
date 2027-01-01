// The twelve ready-made members and the ready-made teams. Names are Bangla words that say what each one does.
import { store } from './store.js';

const P = (id, bn, en, titleBn, titleEn, aboutBn, aboutEn, skillsBn, skillsEn, can, engine = 'claude') => ({
  id, avatar: id, name: { bn, en }, title: { bn: titleBn, en: titleEn }, about: { bn: aboutBn, en: aboutEn }, skills: { bn: skillsBn, en: skillsEn },
  can: { run: false, web: false, browser: false, ...can }, engine, backup: '', model: '', extra: '', builtIn: true,
});

export const PEOPLE = [
  P('disha', 'দিশা', 'Disha', 'ম্যানেজার', 'Manager',
    'আপনার কথা শুনে কাজটা ছোট ছোট ভাগে ভাঙে, কে কোনটা করবে ঠিক করে, শেষে এক পাতার রিপোর্ট দেয়। নামের মানে "পথ"।',
    'Listens to the boss, splits the job into small pieces, decides who does what, and ends with a one-page report.',
    'পরিকল্পনা, কাজ ভাগ, সিদ্ধান্ত, রিপোর্ট', 'planning, splitting work, decisions, reports', {}),
  P('tuli', 'তুলি', 'Tuli', 'ইউআই/ইউএক্স ডিজাইনার', 'UI/UX designer',
    'রঙ, লেখার মাপ, ফাঁকা জায়গা আর পাতার সাজ ঠিক করে, যাতে জিনিসটা দেখতে সুন্দর আর ব্যবহারে সহজ হয়।',
    'Decides colours, type, spacing and layout so that things look good and are easy to use, on phones first.',
    'ওয়েব ডিজাইন, CSS, মোবাইল সাজ, রঙ', 'web design, CSS, layouts for phones, colour and type', { run: true }),
  P('rup', 'রূপ', 'Rup', 'ফ্রন্টএন্ড ডেভেলপার', 'Front-end developer',
    'চোখে যা দেখা যায়, সেটা বানায়: পাতা, মেনু, ফর্ম, বোতাম। ফোন আর কম্পিউটার দুটোতেই চলে কি না দেখে।',
    'Builds what people see and press: pages, menus, forms and buttons, working on phones and computers.',
    'HTML, CSS, JavaScript, React', 'HTML, CSS, JavaScript, TypeScript, React, accessibility', { run: true }),
  P('bhit', 'ভিত', 'Bhit', 'ব্যাকএন্ড ডেভেলপার', 'Back-end developer',
    'পেছনের কাজ করে: সার্ভার, ডেটাবেস, লগইন, হিসাব। নামের মানে "ভিত্তি"।',
    'Builds what works behind the page: servers, databases, sign-in, rules and calculations.',
    'Node.js, PHP, Python, ডেটাবেস, API', 'Node.js, PHP, Python, databases, APIs', { run: true }),
  P('nirikh', 'নিরিখ', 'Nirikh', 'টেস্টার', 'Tester',
    'ওয়েবসাইট খুলে মানুষের মতো প্রতিটা বোতাম আর ফর্ম চেপে দেখে। কোনটা চলে আর কোনটা চলে না, ছবিসহ লিখে দেয়।',
    'Opens the site and tries every button and form as a person would, then writes down what works and what does not, with pictures.',
    'হাতে টেস্ট, ভুল ধরা, ফোনের চেহারা', 'testing by hand in the browser, finding bugs, phone layouts, clear bug reports', { run: true, browser: true }),
  P('prohori', 'প্রহরী', 'Prohori', 'কোড ও নিরাপত্তা পরীক্ষক', 'Code and security checker',
    'অন্যের কোড পড়ে ভুল আর ফাঁক খোঁজে, চালিয়ে দেখে, তারপর পাস বা ফেরত দেয়।',
    "Reads other members' code for bugs and holes, runs it, then passes it or sends it back with reasons.",
    'কোড রিভিউ, নিরাপত্তা, টেস্ট লেখা', 'code review, security, automated tests', { run: true }),
  P('sondhan', 'সন্ধান', 'Sondhan', 'গবেষক ও ক্লায়েন্ট খোঁজার লোক', 'Researcher and lead finder',
    'ইন্টারনেটে খুঁজে সম্ভাব্য ক্লায়েন্ট, বাজার বা তথ্য বের করে, প্রতিটার পাশে প্রমাণের লিংক রাখে।',
    'Searches the web for possible clients, markets and facts, and keeps a source link beside each one.',
    'ক্লায়েন্ট খোঁজা, বাজার যাচাই, তথ্য মেলানো', 'finding leads, market research, checking facts', { web: true }),
  P('kolom', 'কলম', 'Kolom', 'লেখক', 'Writer',
    'ওয়েবসাইট, পোস্ট আর বিজ্ঞাপনের লেখা তৈরি করে, কোম্পানির খাতার ধরন মেনে। বাংলা আর ইংরেজি দুটোই।',
    'Writes texts for websites, posts and ads in the style of the company book, in Bangla and English.',
    'পোস্ট, ওয়েবসাইটের লেখা, বিজ্ঞাপন', 'posts, website texts, ads, Bangla and English', {}),
  P('chithi', 'চিঠি', 'Chithi', 'ইমেইল লেখক', 'Email writer',
    'প্রত্যেক ক্লায়েন্টের জন্য আলাদা ইমেইলের খসড়া লেখে। পাঠানোর বোতাম আপনার হাতে।',
    'Writes a separate email draft for each possible client. Sending stays with the boss.',
    'প্রথম ইমেইল, ফলো-আপ, প্রস্তাব', 'first emails, follow-ups, proposals', {}),
  P('chhobi', 'ছবি', 'Chhobi', 'গ্রাফিক ডিজাইনার', 'Graphic designer',
    'পোস্টার, ব্যানার আর আইকন আঁকে SVG আর HTML দিয়ে। ফটো বানাতে পারে না।',
    'Draws posters, banners and icons as SVG and HTML. Does not make photos.',
    'পোস্টার, ব্যানার, আইকন, SVG', 'posters, banners, icons, SVG', { run: true }),
  P('hishab', 'হিসাব', 'Hishab', 'ডেটা বিশ্লেষক', 'Data analyst',
    'তালিকা, বিক্রি আর বিজ্ঞাপনের সংখ্যা মিলিয়ে সহজ কথায় বলে কী হচ্ছে।',
    'Works through lists, sales and ad numbers and says in simple words what is going on.',
    'CSV, হিসাব, চার্ট, রিপোর্ট', 'CSV and spreadsheets, sums, charts, reports', { run: true }),
  P('sohayok', 'সহায়ক', 'Sohayok', 'পিসি সহকারী', 'PC helper',
    'আপনার দেওয়া ফোল্ডারে ফাইল গোছানো, নাম বদলানো, ছোট প্রোগ্রাম লেখা, এমন টুকিটাকি কাজ করে।',
    'Does everyday jobs in the folder the boss gave: sorting and renaming files, small scripts, converting lists.',
    'ফাইল গোছানো, কমান্ড, ছোট স্ক্রিপ্ট', 'sorting files, commands, small scripts', { run: true, web: true }),
];

export const TEAMS = [
  { id: 'website', icon: 'code', name: { bn: 'ওয়েবসাইট টিম', en: 'Website team' }, purpose: { bn: 'ওয়েবসাইট আর সফটওয়্যার বানানো, বদলানো আর ভুল ঠিক করা।', en: 'Build, change and fix websites and software.' }, manager: 'disha', members: ['tuli', 'rup', 'bhit', 'prohori', 'nirikh'] },
  { id: 'testing', icon: 'test', name: { bn: 'টেস্টার টিম', en: 'Test team' }, purpose: { bn: 'ওয়েবসাইট হাতে চালিয়ে দেখা, কোন ফাংশন চলে আর কোনটা চলে না।', en: 'Try websites by hand and say which functions work and which do not.' }, manager: 'disha', members: ['nirikh', 'prohori'] },
  { id: 'marketing', icon: 'megaphone', name: { bn: 'মার্কেটিং টিম', en: 'Marketing team' }, purpose: { bn: 'কোম্পানির জন্য ক্লায়েন্ট খোঁজা, পোস্ট আর ইমেইলের খসড়া তৈরি করা।', en: 'Find clients for the company and prepare posts and emails.' }, manager: 'disha', members: ['sondhan', 'kolom', 'chithi', 'chhobi', 'hishab'] },
  { id: 'helper', icon: 'folder', name: { bn: 'পিসির কাজের টিম', en: 'PC work team' }, purpose: { bn: 'দেওয়া ফোল্ডারে ফাইল গোছানো, হিসাব আর ছোট প্রোগ্রাম।', en: 'Sort files, do sums and write small programs in the given folder.' }, manager: 'disha', members: ['sohayok', 'hishab'] },
];

export function seed() {
  if (store.get('meta', 'seeded')) return;
  for (const p of PEOPLE) store.put('member', structuredClone(p));
  store.put('meta', { id: 'seeded', version: 2 });
}
