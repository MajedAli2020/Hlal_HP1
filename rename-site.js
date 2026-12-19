// يغيّر "الهلال الأحمر" إلى اسم جديد في كل ملفات الموقع.
// التشغيل (من داخل مجلد المشروع):   node rename-site.js
// لتغيير الاسم الجديد عدّل السطر التالي ثم أعد التشغيل على نسخة جديدة من الملفات.
const NEW_NAME = 'HP1';

const fs = require('fs');
const path = require('path');

const root = __dirname;
const files = [
  'README.md', 'package.json', 'bot.js', 'data/content.json',
  ...['public', 'private'].flatMap(d => walk(path.join(root, d)))
    .map(f => path.relative(root, f))
].filter(f => /\.(html|js|json|md|css)$/.test(f));

function walk(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(e =>
    e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]);
}

const rules = [
  [/بالهلال\s+ال[أا]حمر/g, 'بـ ' + NEW_NAME],
  [/الهلال\s+ال[أا]حمر/g, NEW_NAME]
];

let changed = 0;
for (const f of new Set(files)) {
  const p = path.join(root, f);
  if (!fs.existsSync(p)) continue;
  let s = fs.readFileSync(p, 'utf8');
  const before = s;
  for (const [re, to] of rules) s = s.replace(re, to);

  // لو اسم الموقع واسم السيرفر نفس الكلمة، ما نكرر "HP1 - HP1" في الفوتر
  if (f.replace(/\\/g, '/') === 'public/js/app.js') {
    s = s.split('${content.site.name} - ${content.site.serverName}').join(
      "${[...new Set([content.site.name, content.site.serverName].filter(Boolean))].join(' - ')}");
  }

  if (s !== before) {
    fs.writeFileSync(p, s, 'utf8');
    console.log('تم تعديل:', f);
    changed++;
  }
}
console.log(changed ? `\nانتهى: ${changed} ملف.` : '\nما لقيت شي يتغير (يمكن تم التغيير من قبل).');
