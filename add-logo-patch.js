// تشغيل: node add-logo-patch.js   (من داخل مجلد المشروع)
// يضيف ميزة تغيير الشعار في لوحة التحكم بإضافة كود في آخر server.js و private/admin.js فقط.
// ما يغيّر أي سطر موجود، ويحفظ نسخة .bak قبل التعديل، ولو شغّلته مرتين ما يكرر.
const fs = require('fs');
const MARK = '// ===== LOGO-PATCH =====';

const SERVER = `
${MARK}
// رفع شعار جديد من لوحة التحكم (يستبدل public/assets/logo.png ويحفظ نسخة من القديم)
app.post('/api/admin/logo', requireAdmin, express.raw({ type: '*/*', limit: '5mb' }), (req, res) => {
  const fs = require('fs'), path = require('path');
  const b = req.body;
  if (!Buffer.isBuffer(b) || b.length < 12) return res.status(400).json({ error: 'ما وصلت صورة' });
  const png = b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  const jpg = b[0] === 0xff && b[1] === 0xd8;
  const webp = b.subarray(0, 4).toString() === 'RIFF' && b.subarray(8, 12).toString() === 'WEBP';
  if (!(png || jpg || webp)) return res.status(400).json({ error: 'الصيغة لازم تكون PNG أو JPG أو WEBP' });
  const file = path.join(__dirname, 'public', 'assets', 'logo.png');
  const old = path.join(__dirname, 'public', 'assets', 'logo-backup.png');
  try {
    if (fs.existsSync(file)) fs.copyFileSync(file, old);
    fs.writeFileSync(file, b);
    res.json({ ok: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// الرجوع للشعار السابق
app.post('/api/admin/logo/restore', requireAdmin, (req, res) => {
  const fs = require('fs'), path = require('path');
  const file = path.join(__dirname, 'public', 'assets', 'logo.png');
  const old = path.join(__dirname, 'public', 'assets', 'logo-backup.png');
  if (!fs.existsSync(old)) return res.status(404).json({ error: 'ما فيه شعار سابق محفوظ' });
  fs.copyFileSync(old, file);
  res.json({ ok: true });
});
`;

const ADMIN = `
${MARK}
// تبويب الشعار في لوحة التحكم
tabs.splice(Math.max(tabs.length - 1, 0), 0, { id: 'logo', title: 'الشعار', render: () => {
  const img = el('img', { src: '/assets/logo.png?' + Date.now(), alt: '', style: 'width:200px;height:200px;object-fit:contain;border-radius:50%;border:2px solid var(--gold);background:#0f0b07;align-self:center' });
  const input = el('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp', style: 'color:var(--muted)' });
  const refresh = () => { img.src = '/assets/logo.png?' + Date.now(); };
  const send = async (url, body, type) => {
    const r = await fetch(url, { method: 'POST', headers: type ? { 'Content-Type': type } : {}, body });
    const j = await r.json();
    if (!r.ok) throw new Error(j.error || 'فشلت العملية');
  };
  const upload = el('button', { type: 'button', class: 'add', text: 'رفع الشعار الجديد', onclick: async () => {
    const f = input.files[0];
    if (!f) return toast('اختر صورة أول', true);
    if (f.size > 5 * 1024 * 1024) return toast('الصورة أكبر من 5MB', true);
    try { await send('/api/admin/logo', f, f.type || 'application/octet-stream'); refresh(); toast('تم تغيير الشعار (اضغط Ctrl+F5 في الموقع لو ما تغيّر)'); }
    catch (e) { toast(e.message, true); }
  } });
  const restore = el('button', { type: 'button', class: 'add', text: 'الرجوع للشعار السابق', onclick: async () => {
    if (!confirm('الرجوع للشعار السابق؟')) return;
    try { await send('/api/admin/logo/restore'); refresh(); toast('تم الرجوع للشعار السابق'); }
    catch (e) { toast(e.message, true); }
  } });
  return [
    el('p', { class: 'hint', text: 'الشعار يظهر في الشريط العلوي والصفحة الرئيسية والفوتر. الأفضل صورة مربعة PNG شفافة (حد أقصى 5MB). يتحفظ الشعار السابق تلقائياً.' }),
    img, input, el('div', { style: 'display:flex;gap:10px;flex-wrap:wrap' }, upload, restore)
  ];
} });
`;

function patch(file, code) {
  if (!fs.existsSync(file)) { console.log('✗ ما لقيت', file, '- شغّل السكربت من داخل مجلد المشروع'); return false; }
  const s = fs.readFileSync(file, 'utf8');
  if (s.includes(MARK)) { console.log('✓', file, 'متعدّل من قبل، تخطيته'); return true; }
  fs.writeFileSync(file + '.bak', s);
  fs.writeFileSync(file, s.replace(/\s*$/, '\n') + code);
  console.log('✓ تم تعديل', file, '(النسخة القديمة:', file + '.bak)');
  return true;
}
patch('server.js', SERVER) && patch('private/admin.js', ADMIN);
