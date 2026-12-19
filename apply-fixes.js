// يطبّق إصلاحات الأمان الصغيرة على ملفاتك الحالية (app.js و style.css) بدون ما يمسح تعديلاتك.
// التشغيل من داخل مجلد المشروع:   node apply-fixes.js
// آمن لو شغّلته أكثر من مرة.
const fs = require('fs');
const path = require('path');

function patch(file, fn) {
  const p = path.join(__dirname, file);
  if (!fs.existsSync(p)) return console.log('غير موجود:', file);
  const before = fs.readFileSync(p, 'utf8');
  const after = fn(before);
  if (after !== before) { fs.writeFileSync(p, after, 'utf8'); console.log('تم تعديل:', file); }
  else console.log('بدون تغيير:', file);
}

patch('public/js/app.js', s => {
  // 1) رابط آمن: يمنع //evil.com
  s = s.replace("/^(https?:\\/\\/|#|\\/)/.test(u || '')", "/^(https?:\\/\\/|#|\\/(?!\\/))/.test(u || '')");
  // 2) روابط خارجية
  s = s.replace("rel: 'noopener', text: l.label", "rel: 'noopener noreferrer', text: l.label");
  // 3) عدم تكرار "HP1 - HP1" في الفوتر
  s = s.split('${content.site.name} - ${content.site.serverName}').join(
    "${[...new Set([content.site.name, content.site.serverName].filter(Boolean))].join(' - ')}");
  // 4) تسجيل الخروج صار POST: أي رابط /auth/logout يتحول لطلب POST
  if (!s.includes('/* logout-post */')) {
    s += `
/* logout-post */
document.addEventListener('click', e => {
  const a = e.target.closest && e.target.closest('a[href="/auth/logout"]');
  if (!a) return;
  e.preventDefault();
  fetch('/auth/logout', { method: 'POST' }).catch(() => {}).finally(() => location.reload());
});
`;
  }
  return s;
});

patch('public/css/style.css', s =>
  s.includes('button.chip') ? s : s + '\nbutton.chip { background: none; font-family: inherit; cursor: pointer; }\n');
