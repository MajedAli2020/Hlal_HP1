// يشيل الشعار الكبير من الصفحة الرئيسية (شعار القائمة والفوتر يبقون).
// التشغيل من داخل مجلد المشروع:   node hide-big-logo.js
const fs = require('fs');
const path = require('path');

const cssFile = path.join(__dirname, 'public/css/style.css');
const marker = '/* hide-big-logo */';
let css = fs.readFileSync(cssFile, 'utf8');

if (css.includes(marker)) {
  console.log('مطبّق من قبل.');
} else {
  css += `
${marker}
.hero-logo, .hero-logo * { display: none !important; }
.hero { grid-template-columns: 1fr !important; min-height: 0 !important; text-align: center; }
`;
  fs.writeFileSync(cssFile, css, 'utf8');
  console.log('تم: أُخفي الشعار الكبير (public/css/style.css).');
}

// عناصر أخرى محتملة للمقدمة/الشعار الكبير: نطبعها لو لقيناها لنعرف لو بقي شي
const htmlFile = path.join(__dirname, 'public/index.html');
if (fs.existsSync(htmlFile)) {
  const html = fs.readFileSync(htmlFile, 'utf8');
  const found = new Set();
  for (const m of html.matchAll(/(?:class|id)="([^"]*(?:intro|splash|loader|preload|cover|big|emblem|logo)[^"]*)"/gi)) found.add(m[1]);
  if (found.size) console.log('\nأسماء عناصر مرتبطة بالشعار/المقدمة في index.html:\n - ' + [...found].join('\n - '));
}
