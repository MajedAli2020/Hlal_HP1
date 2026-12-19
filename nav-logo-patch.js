// تشغيل: node nav-logo-patch.js   (من داخل مجلد المشروع)
// يكبّر شعار الشريط العلوي ويظهره كامل مثل شعار HP1 الكبير. يضيف CSS في آخر ملف style.css فقط.
const fs = require('fs');
const FILE = 'public/css/style.css';
const MARK = '/* ===== NAV-LOGO-PATCH ===== */';
const CSS = `
${MARK}
.brand img { width: 58px; height: 58px; object-fit: contain; border-radius: 50%; box-shadow: none; background: none; }
.brand { gap: 14px; }
@media (max-width: 860px) { .brand img { width: 46px; height: 46px; } }
`;
if (!fs.existsSync(FILE)) { console.log('✗ ما لقيت', FILE, '- شغّل السكربت من داخل مجلد المشروع'); process.exit(1); }
const s = fs.readFileSync(FILE, 'utf8');
if (s.includes(MARK)) { console.log('✓ متعدّل من قبل، تخطيته'); process.exit(0); }
fs.writeFileSync(FILE + '.bak', s);
fs.writeFileSync(FILE, s.replace(/\s*$/, '\n') + CSS);
console.log('✓ تم تعديل', FILE, '(النسخة القديمة: ' + FILE + '.bak)');
