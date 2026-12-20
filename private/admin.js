// لوحة التحكم: تعدّل المحتوى عبر الـ API (نفس الـ API القديم بدون أي تغيير في السيرفر)
let data;            // المحتوى الحالي (يتعدل مباشرة)
let saved = '';      // نسخة آخر حفظ، نقارن فيها لمعرفة التغييرات غير المحفوظة
let owners = [];
let roster = [];     // أعضاء الرتب المتزامنين من الديسكورد (للإحصائيات)
const $ = id => document.getElementById(id);

function el(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') e.className = v;
    else if (k === 'text') e.textContent = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v);
  }
  kids.flat().forEach(k => { if (k !== null && k !== undefined && k !== false) e.append(k); });
  return e;
}

// أيقونات القائمة (خطوط بسيطة)
const ICONS = {
  grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
  home: '<path d="M3 11 12 4l9 7"/><path d="M5 10v10h14V10"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  book: '<path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z"/><path d="M4 19V5"/>',
  list: '<path d="M9 6h12M9 12h12M9 18h12M4 6h.01M4 12h.01M4 18h.01"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14.3c2 .7 3.5 2.6 3.5 5.7"/>',
  badge: '<path d="M12 3 4 6v6c0 4.5 3.2 7.8 8 9 4.8-1.2 8-4.5 8-9V6z"/><path d="m9 12 2 2 4-4"/>',
  image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="m21 16-5-5-8 8"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3A4 4 0 0 0 11 18.7l1-1"/>',
  shield: '<rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>'
};
const icon = n => { const s = el('span'); s.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[n]}</svg>`; return s.firstChild; };

const isPlaceholderUrl = u => !u || /^https?:\/\/discord\.gg\/?$/.test(String(u).trim());

// ---------- الحقول ----------
function field(obj, key, label, opts = {}) {
  const { area = false, ltr = false, ph = '', hint = '' } = opts;
  const input = el(area ? 'textarea' : 'input', area ? {} : { type: 'text' });
  if (ph) input.placeholder = ph;
  if (ltr) input.classList.add('ltr');
  input.value = obj[key] ?? '';
  input.addEventListener('input', () => { obj[key] = input.value; });
  return el('label', { class: 'f' }, el('span', { text: label }), input, hint ? el('span', { class: 'hint', text: hint }) : null);
}
const card = (title, ...kids) => el('section', { class: 'card' }, title ? el('h2', { text: title }) : null, ...kids);

// ---------- محرر القوائم (قابل للطي) ----------
const openItems = new WeakSet();
function listEditor(arr, fields, blank, itemLabel, rerender, nameOf) {
  const wrap = el('div', { class: 'stack' });
  arr.forEach((item, i) => {
    const move = d => () => {
      const j = i + d;
      if (j < 0 || j >= arr.length) return;
      [arr[i], arr[j]] = [arr[j], arr[i]];
      rerender();
    };
    const del = () => { if (confirm('حذف هذا العنصر؟')) { arr.splice(i, 1); rerender(); } };
    const stop = f => e => { e.preventDefault(); e.stopPropagation(); f(); };
    const name = nameOf ? nameOf(item) : '';
    const nameEl = el('span', { class: 'it-name' + (name ? '' : ' empty'), text: name || `${itemLabel} بدون اسم` });
    const body = el('div', { class: 'item-body' },
      ...fields.map(([k, l, area, o]) => {
        const f = field(item, k, l, { area, ...(o || {}) });
        f.querySelector('input,textarea').addEventListener('input', () => {
          const n = nameOf ? nameOf(item) : '';
          nameEl.textContent = n || `${itemLabel} بدون اسم`;
          nameEl.classList.toggle('empty', !n);
        });
        return f;
      }));
    const det = el('details', { class: 'item' },
      el('summary', {},
        el('span', { class: 'it-no', text: String(i + 1) }),
        nameEl,
        el('span', { class: 'tools' },
          el('button', { type: 'button', onclick: stop(move(-1)), 'aria-label': 'للأعلى', text: '↑' }),
          el('button', { type: 'button', onclick: stop(move(1)), 'aria-label': 'للأسفل', text: '↓' }),
          el('button', { type: 'button', class: 'del', onclick: stop(del), text: 'حذف' }))),
      body);
    if (openItems.has(item) || arr.length <= 4) det.open = true;
    det.addEventListener('toggle', () => { det.open ? openItems.add(item) : openItems.delete(item); });
    wrap.append(det);
  });
  wrap.append(el('button', {
    type: 'button', class: 'add',
    onclick: () => { const n = { ...blank }; openItems.add(n); arr.push(n); rerender(); },
    text: `+ إضافة ${itemLabel}`
  }));
  return wrap;
}

// ---------- أعضاء الهلال الأحمر ----------
const lookupCache = new Map();
async function lookupMember(id) {
  if (lookupCache.has(id)) return lookupCache.get(id);
  const r = await fetch('/api/admin/lookup/' + id);
  const j = await r.json();
  if (!r.ok) throw new Error(j.error || 'تعذر الجلب');
  lookupCache.set(id, j);
  return j;
}

let memberFilter = '';
function membersTab(rerender) {
  const ranks = [...new Set(data.managers.map(m => m.rank).filter(Boolean))];
  const search = el('input', { type: 'search', class: 'search', placeholder: 'ابحث بالاسم أو المنصب أو الأيدي', value: memberFilter, 'aria-label': 'بحث في الأعضاء' });
  const list = el('div', { class: 'stack' });

  const draw = () => {
    const q = memberFilter.trim().toLowerCase();
    list.replaceChildren();
    let shown = 0;
    data.managers.forEach((m, i) => {
      if (q && ![m.name, m.rank, m.discordId].some(v => String(v || '').toLowerCase().includes(q))) return;
      shown++;
      list.append(memberItem(m, i, rerender));
    });
    if (!shown) list.append(el('p', { class: 'hint', text: q ? 'ما فيه نتائج للبحث.' : 'ما أضفت أعضاء بعد. اضغط «إضافة عضو».' }));
  };
  search.addEventListener('input', () => { memberFilter = search.value; draw(); });
  draw();

  return [
    el('p', { class: 'note', text: 'أضف خانة لكل شخص. إذا حطيت أيدي الديسكورد ياخذ اسمه وصورته تلقائياً ويتحدثون لو غيّرهم. المنصب هو اسم القسم اللي يظهر تحته، ومن يشاركه نفس المنصب ينجمعون في قسم واحد.' }),
    el('datalist', { id: 'rankList' }, ...ranks.map(x => el('option', { value: x }))),
    el('div', { class: 'toolbar' }, search),
    list,
    el('button', {
      type: 'button', class: 'add',
      onclick: () => { const n = { name: '', rank: '', discordId: '', avatar: '' }; openItems.add(n); data.managers.push(n); memberFilter = ''; rerender(); },
      text: '+ إضافة عضو'
    })
  ];
}

function memberItem(m, i, rerender) {
  const prev = el('div', { class: 'prev' });
  const look = async () => {
    const id = (m.discordId || '').trim();
    if (!id) { prev.replaceChildren(el('span', { class: 'hint', text: 'بدون أيدي: يستخدم الاسم والصورة المكتوبين يدوياً' })); return; }
    if (!/^\d{15,25}$/.test(id)) { prev.replaceChildren(el('span', { class: 'hint err', text: 'الأيدي غير صحيح (أرقام فقط)' })); return; }
    prev.replaceChildren(el('span', { class: 'hint', text: 'جاري الجلب...' }));
    try {
      const p = await lookupMember(id);
      prev.replaceChildren(el('img', { class: 'pimg', src: p.avatar, alt: '' }),
        el('div', {}, el('b', { text: p.name }), el('div', { class: 'ok', text: '✓ يتحدث تلقائياً من الديسكورد' })));
    } catch (e) { prev.replaceChildren(el('span', { class: 'hint err', text: e.message })); }
  };

  const idInput = el('input', { type: 'text', class: 'ltr', inputmode: 'numeric', placeholder: 'مثال: 123456789012345678' });
  idInput.value = m.discordId || '';
  idInput.addEventListener('input', () => { m.discordId = idInput.value; });
  const rankInput = el('input', { type: 'text', list: 'rankList', placeholder: 'مثال: المدير العام' });
  rankInput.value = m.rank || '';

  const nameEl = el('span', { class: 'it-name' });
  const label = () => {
    const cached = lookupCache.get((m.discordId || '').trim());
    const t = (cached && cached.name) || (m.name || '').trim() || (m.discordId ? 'أيدي ' + m.discordId : '');
    nameEl.textContent = (t || 'عضو جديد') + (m.rank ? ' · ' + m.rank : '');
    nameEl.classList.toggle('empty', !t);
  };
  rankInput.addEventListener('input', () => { m.rank = rankInput.value; label(); });
  label();
  look().then(label);
  idInput.addEventListener('change', () => look().then(label));

  const move = d => () => {
    const j = i + d;
    if (j < 0 || j >= data.managers.length) return;
    [data.managers[i], data.managers[j]] = [data.managers[j], data.managers[i]];
    rerender();
  };
  const del = () => { if (confirm('حذف هذا العضو؟')) { data.managers.splice(i, 1); rerender(); } };
  const stop = f => e => { e.preventDefault(); e.stopPropagation(); f(); };

  const det = el('details', { class: 'item' },
    el('summary', {},
      el('span', { class: 'it-no', text: String(i + 1) }), nameEl,
      el('span', { class: 'tools' },
        el('button', { type: 'button', onclick: stop(move(-1)), 'aria-label': 'للأعلى', text: '↑' }),
        el('button', { type: 'button', onclick: stop(move(1)), 'aria-label': 'للأسفل', text: '↓' }),
        el('button', { type: 'button', class: 'del', onclick: stop(del), text: 'حذف' }))),
    el('div', { class: 'item-body' },
      el('div', { class: 'cols' },
        el('label', { class: 'f' }, el('span', { text: 'أيدي الديسكورد' }), idInput),
        el('label', { class: 'f' }, el('span', { text: 'المنصب / القسم' }), rankInput)),
      prev,
      el('details', { class: 'more' },
        el('summary', { text: 'بيانات يدوية (اختياري، تُستخدم لو ما فيه أيدي)' }),
        field(m, 'name', 'الاسم'),
        field(m, 'avatar', 'رابط الصورة', { ltr: true }))));
  if (openItems.has(m) || data.managers.length <= 4) det.open = true;
  det.addEventListener('toggle', () => { det.open ? openItems.add(m) : openItems.delete(m); });
  return det;
}

// ---------- من يقدر يدخل لوحة التحكم ----------
function personRow(id, badge, onDelete) {
  const box = el('div', { class: 'prev' }, el('span', { class: 'hint ltr', text: id }));
  lookupMember(id).then(p => box.replaceChildren(
    el('img', { class: 'pimg', src: p.avatar, alt: '' }),
    el('div', {}, el('b', { text: p.name }), el('div', { class: 'hint ltr', text: id }))
  )).catch(() => {});
  box.style.justifyContent = 'space-between';
  const side = el('div', { class: 'tools', style: 'margin-inline-start:auto' });
  if (badge) side.append(el('span', { class: 'badge', text: badge }));
  if (onDelete) side.append(el('button', { type: 'button', class: 'del', onclick: onDelete, text: 'إزالة' }));
  box.append(side);
  return box;
}

function adminsTab(rerender) {
  const input = el('input', { type: 'text', class: 'ltr', inputmode: 'numeric', placeholder: 'أيدي الديسكورد، مثال: 123456789012345678' });
  const add = () => {
    const id = input.value.trim();
    if (!/^\d{15,25}$/.test(id)) return toast('الأيدي غير صحيح (أرقام فقط)', true);
    if (owners.includes(id) || data.admins.includes(id)) return toast('هذا الشخص موجود مسبقاً', true);
    data.admins.push(id);
    rerender();
    toast('تمت الإضافة، اضغط «حفظ التغييرات»');
  };
  input.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); add(); } });
  return [
    el('p', { class: 'note', text: 'أي شخص تضيف أيديه هنا يقدر يسجل دخول بالديسكورد ويفتح لوحة التحكم ويعدّل كل شيء. أضف فقط من تثق فيه.' }),
    card('إضافة أدمن', el('div', { class: 'addrow' }, input, el('button', { type: 'button', class: 'add', onclick: add, text: 'إضافة' }))),
    card('المالكون (من ملف .env)',
      ...(owners.length ? owners.map(id => personRow(id, 'مالك')) : [el('p', { class: 'hint', text: 'لا يوجد' })])),
    card('الأدمنز المضافون',
      ...(data.admins.length
        ? data.admins.map((id, i) => personRow(id, '', () => { data.admins.splice(i, 1); rerender(); }))
        : [el('p', { class: 'hint', text: 'ما أضفت أحد بعد.' })]))
  ];
}

// ---------- الشعارات ----------
const LOGO_SLOTS = [
  ['main', 'الشعار الرئيسي', 'يُستخدم في كل مكان إذا ما حددت شعار خاص للمكان'],
  ['nav', 'شعار الشريط العلوي', ''],
  ['hero', 'الشعار الكبير في الصفحة الرئيسية', ''],
  ['emblem', 'شعار صفحة المفهوم', ''],
  ['footer', 'شعار أسفل الموقع', ''],
  ['favicon', 'أيقونة تبويب المتصفح', '']
];

async function uploadImage(file) {
  const r = await fetch('/api/admin/upload', { method: 'POST', headers: { 'Content-Type': file.type || 'application/octet-stream' }, body: file });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error || 'فشل الرفع');
  return j.url;
}

function logosTab(rerender) {
  data.site.logos ??= {};
  const L = data.site.logos;
  const grid = el('div', { class: 'logos' });
  LOGO_SLOTS.forEach(([key, label, note]) => {
    const shown = L[key] || (key === 'main' ? '/assets/logo.png' : (L.main || '/assets/logo.png'));
    const file = el('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp,image/gif', style: 'display:none' });
    file.addEventListener('change', async () => {
      if (!file.files[0]) return;
      try { L[key] = await uploadImage(file.files[0]); toast('تم الرفع، اضغط «حفظ التغييرات»'); rerender(); }
      catch (e) { toast(e.message, true); }
    });
    const url = el('input', { type: 'text', class: 'ltr', placeholder: 'أو رابط الصورة' });
    url.value = L[key] || '';
    url.addEventListener('input', () => { L[key] = url.value.trim(); });
    url.addEventListener('change', rerender);
    grid.append(el('div', { class: 'lg' },
      el('img', { class: 'limg', src: shown, alt: '' }),
      el('div', { class: 'lbody' },
        el('b', { text: label }),
        note ? el('span', { class: 'hint', text: note }) : null,
        url,
        el('div', { class: 'tools' },
          el('button', { type: 'button', onclick: () => file.click(), text: 'رفع صورة' }),
          el('button', { type: 'button', class: 'del', onclick: () => { delete L[key]; rerender(); }, text: key === 'main' ? 'رجوع للأصلي' : 'استخدام الرئيسي' }),
          file))));
  });
  return [el('p', { class: 'note', text: 'ارفع صورة أو حط رابطها لكل مكان. اترك المكان فاضي ويستخدم الشعار الرئيسي. بعد التغيير اضغط «حفظ التغييرات».' }), grid];
}

// ---------- نظرة عامة ----------
function overviewTab() {
  const rankCount = name => roster.filter(m => m.rank === name).length;
  const linked = data.ranks.filter(r => r.roleId).length;
  const metrics = [
    [data.tasks.length, 'مهمة معروضة'],
    [data.managers.length, 'عضو في القيادة'],
    [roster.length, 'عضو متزامن من الديسكورد'],
    [`${linked}/${data.ranks.length}`, 'رتبة مربوطة برول'],
    [owners.length + data.admins.length, 'من يقدر يدخل اللوحة']
  ];

  const issues = [];
  if (isPlaceholderUrl(data.site.discordInvite)) issues.push(['رابط دعوة الديسكورد ما انضبط بعد.', 'site']);
  if (isPlaceholderUrl(data.hero.btnLink) || isPlaceholderUrl(data.cta?.btnLink)) issues.push(['أزرار الانضمام تفتح رابط ديسكورد غير مكتمل.', 'hero']);
  if (data.links.some(l => isPlaceholderUrl(l.url))) issues.push(['في «الروابط» رابط ديسكورد غير مكتمل.', 'links']);
  const noRole = data.ranks.filter(r => !r.roleId).length;
  if (noRole) issues.push([`${noRole} من ${data.ranks.length} رتب بدون أيدي رول، فما راح تظهر أسماء أعضائها.`, 'ranks']);
  else if (!roster.length) issues.push(['ما فيه أعضاء متزامنين من الديسكورد. تأكد أن البوت شغال ثم اضغط «مزامنة الآن».', 'ranks']);
  const sample = data.managers.filter(m => !m.discordId && /^اسم /.test(m.name || ''));
  if (sample.length) issues.push([`${sample.length} من القيادة ما زالوا بالأسماء التجريبية.`, 'managers']);

  const checks = issues.length
    ? issues.map(([msg, tab]) => el('div', { class: 'check warn' }, el('span', { class: 'ic', text: '!' }), el('p', { text: msg }),
        el('button', { type: 'button', class: 'ghost', onclick: () => go(tab), text: 'عدّل' })))
    : [el('div', { class: 'check ok' }, el('span', { class: 'ic', text: '✓' }), el('p', { text: 'كل الإعدادات الأساسية مكتملة.' }))];

  return [
    el('div', { class: 'metrics' }, ...metrics.map(([n, l]) => el('div', { class: 'metric' }, el('b', { text: String(n) }), el('span', { text: l })))),
    card('قبل الإطلاق', ...checks),
    card('إجراءات سريعة',
      el('div', { class: 'actions-row' },
        el('a', { class: 'ghost', href: '/', target: '_blank', rel: 'noopener', text: 'فتح الموقع' }),
        el('button', { type: 'button', class: 'ghost', onclick: syncNow, text: 'مزامنة الأعضاء الآن' }),
        el('button', { type: 'button', class: 'ghost', onclick: () => go('managers'), text: 'إضافة عضو' }),
        el('button', { type: 'button', class: 'ghost', onclick: () => go('tasks'), text: 'تعديل المهام' }))),
    data.ranks.length ? card('أعضاء كل رتبة',
      ...data.ranks.map(r => el('div', { class: 'check ' + (r.roleId ? 'ok' : 'warn') },
        el('span', { class: 'ic', text: r.roleId ? '✓' : '!' }),
        el('p', { text: r.name || 'رتبة بدون اسم' }),
        el('span', { class: 'badge' + (r.roleId ? '' : ' warn'), text: r.roleId ? `${rankCount(r.name)} عضو` : 'غير مربوطة' })))) : null
  ];
}

// ---------- الأقسام ----------
const tabs = [
  { id: 'overview', title: 'نظرة عامة', sub: 'ملخص الموقع وما ينقصه', icon: 'grid', page: 'home', render: () => overviewTab() },
  { group: 'المحتوى' },
  { id: 'site', title: 'معلومات عامة', sub: 'الاسم والشعار النصي والروابط الأساسية', icon: 'info', page: 'home', render: () => [
    card('', el('div', { class: 'cols' },
      field(data.site, 'name', 'اسم الموقع'),
      field(data.site, 'serverName', 'اسم السيرفر')),
      field(data.site, 'tagline', 'الشعار النصي', { hint: 'يظهر فوق العنوان الرئيسي وتحت اسم الموقع.' }),
      field(data.site, 'membersTitle', 'اسم قسم الأعضاء', { hint: 'يظهر في القائمة وعنوان الصفحة.' }),
      field(data.site, 'discordInvite', 'رابط دعوة الديسكورد', { ltr: true, ph: 'https://discord.gg/...' }))
  ]},
  { id: 'hero', title: 'الصفحة الرئيسية', sub: 'العنوان والأزرار وبطاقة الانضمام', icon: 'home', page: 'home', render: () => [
    card('الواجهة',
      field(data.hero, 'title', 'العنوان الرئيسي'),
      field(data.hero, 'subtitle', 'النص التعريفي', { area: true }),
      el('div', { class: 'cols' },
        field(data.hero, 'btnText', 'نص الزر'),
        field(data.hero, 'btnLink', 'رابط الزر', { ltr: true }))),
    card('بطاقة الانضمام',
      field(data.cta ??= { title: '', text: '', btnText: '', btnLink: '' }, 'title', 'العنوان'),
      field(data.cta, 'text', 'النص'),
      el('div', { class: 'cols' },
        field(data.cta, 'btnText', 'نص الزر'),
        field(data.cta, 'btnLink', 'رابط الزر', { ltr: true })))
  ]},
  { id: 'stats', title: 'الإحصائيات', sub: 'الأرقام تحت الواجهة الرئيسية', icon: 'chart', page: 'home', render: r => [
    listEditor(data.stats, [['value', 'الرقم', false, { ph: 'مثال: 24/7' }], ['label', 'الوصف']], { value: '', label: '' }, 'إحصائية', r, s => [s.value, s.label].filter(Boolean).join(' - '))
  ]},
  { id: 'concept', title: 'المفهوم', sub: 'صفحة «ما هو الهلال الأحمر؟»', icon: 'book', page: 'concept', render: () => [
    card('', field(data.concept, 'title', 'عنوان القسم'),
      field(data.concept, 'text', 'النص', { area: true, hint: 'كل سطر جديد يظهر كفقرة مستقلة، والفقرة الأولى تظهر بخط أكبر.' }))
  ]},
  { id: 'tasks', title: 'المهام', sub: 'ما يقوم به الفريق', icon: 'list', page: 'tasks', render: r => [
    listEditor(data.tasks, [['icon', 'الأيقونة (إيموجي)', false, { ph: '🚑' }], ['title', 'عنوان المهمة'], ['desc', 'الوصف', true]],
      { icon: '⭐', title: '', desc: '' }, 'مهمة', r, t => [t.icon, t.title].filter(Boolean).join(' '))
  ]},
  { group: 'الأعضاء' },
  { id: 'managers', title: 'أعضاء القيادة', sub: 'أشخاص يظهرون بمنصب محدد أعلى القائمة', icon: 'users', page: 'managers', render: r => membersTab(r) },
  { id: 'ranks', title: 'رتب الديسكورد', sub: 'ربط الرتب بالرولات', icon: 'badge', page: 'managers', render: r => [
    el('p', { class: 'note', text: 'كل رتبة مربوطة برول في الديسكورد: أي عضو ينعطى الرول يظهر تلقائياً في قسم الأعضاء. الترتيب من الأعلى للأدنى، ولو العضو معه أكثر من رتبة تظهر الأعلى فقط.' }),
    listEditor(data.ranks, [['name', 'اسم الرتبة'], ['roleId', 'أيدي الرول في الديسكورد', false, { ltr: true }]], { name: '', roleId: '' }, 'رتبة', r,
      x => x.name ? x.name + (x.roleId ? '' : ' (غير مربوطة)') : ''),
    el('div', { class: 'actions-row' },
      el('button', { type: 'button', class: 'ghost', onclick: syncNow, text: 'حفظ ومزامنة الآن' })),
    el('p', { class: 'hint', text: 'المزامنة تتم تلقائياً كل ما تغيّرت رولات الأعضاء، والزر للتحديث الفوري.' })
  ]},
  { group: 'الموقع' },
  { id: 'logos', title: 'الشعارات', sub: 'شعار كل مكان في الموقع', icon: 'image', page: 'home', render: r => logosTab(r) },
  { id: 'links', title: 'الروابط', sub: 'روابط أسفل الموقع', icon: 'link', page: 'home', render: r => [
    listEditor(data.links, [['label', 'اسم الرابط'], ['url', 'الرابط', false, { ltr: true }]], { label: '', url: '' }, 'رابط', r, l => l.label)
  ]},
  { id: 'admins', title: 'الصلاحيات', sub: 'من يقدر يفتح لوحة التحكم', icon: 'shield', page: 'home', render: r => adminsTab(r) }
];
const real = tabs.filter(t => t.id);
let current = 'overview';
let shownTab = '';

function go(id) { current = id; show(); window.scrollTo(0, 0); }

function show() {
  const tab = real.find(t => t.id === current);
  $('title').textContent = tab.title;
  $('crumb').textContent = tab.sub;
  document.title = tab.title + ' - لوحة التحكم';
  $('view').replaceChildren(...tab.render(show).filter(Boolean));
  if (shownTab !== current) {
    shownTab = current;
    const v = $('view');
    [...v.children].forEach((n, i) => n.style.setProperty('--i', Math.min(i, 12)));
    v.classList.remove('enter'); void v.offsetWidth; v.classList.add('enter');
  }
  $('tabs').replaceChildren(...tabs.map(t => t.group
    ? el('div', { class: 'grp', text: t.group })
    : el('button', { type: 'button', class: t.id === current ? 'on' : '', 'aria-current': t.id === current ? 'page' : 'false', onclick: () => go(t.id) },
        icon(t.icon), el('span', { text: t.title }))));
  refreshDirty();
  syncPreview();
}

// ---------- المعاينة المباشرة ----------
let pvOpen = false;
function syncPreview() {
  if (!pvOpen) return;
  const tab = real.find(t => t.id === current);
  const frame = $('pvFrame');
  const want = '/#' + tab.page;
  const loc = frame.contentWindow && frame.contentWindow.location;
  if (frame.getAttribute('src') === 'about:blank' || !loc) { frame.src = want; return; }
  try { if (loc.hash !== '#' + tab.page) loc.hash = tab.page; } catch { frame.src = want; }
}
$('previewBtn').addEventListener('click', () => {
  pvOpen = !pvOpen;
  $('shell').classList.toggle('pv', pvOpen);
  $('previewBtn').setAttribute('aria-pressed', String(pvOpen));
  if (pvOpen) syncPreview();
});
$('pvReload').addEventListener('click', () => { try { $('pvFrame').contentWindow.location.reload(); } catch { $('pvFrame').src = '/'; } });

// ---------- التغييرات غير المحفوظة ----------
function refreshDirty() {
  const dirty = JSON.stringify(data) !== saved;
  $('state').classList.toggle('dirty', dirty);
  $('state').lastElementChild.textContent = dirty ? 'تغييرات غير محفوظة' : 'محفوظ';
  return dirty;
}
document.addEventListener('input', () => refreshDirty());
document.addEventListener('click', () => setTimeout(refreshDirty, 0));
window.addEventListener('beforeunload', e => { if (data && refreshDirty()) { e.preventDefault(); e.returnValue = ''; } });

let toastTimer;
function toast(msg, err) {
  const t = $('toast');
  t.textContent = msg;
  t.className = 'toast show' + (err ? ' err' : '');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.className = 'toast'; }, 2800);
}

async function saveData() {
  const r = await fetch('/api/admin/content', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data)
  });
  if (!r.ok) throw new Error((await r.json()).error || 'فشل الحفظ');
  saved = JSON.stringify(data);
  refreshDirty();
  try { $('pvFrame').contentWindow.location.reload(); } catch { /* المعاينة مغلقة */ }
}

async function syncNow() {
  try {
    await saveData();
    const r = await fetch('/api/admin/sync', { method: 'POST' });
    const j = await r.json();
    if (!r.ok) throw new Error(j.error || 'فشلت المزامنة');
    toast(`تمت المزامنة: ${j.count} عضو`);
    await loadRoster();
    if (current === 'overview' || current === 'ranks') show();
  } catch (e) {
    toast(e.message, true);
  }
}

async function save() {
  const btn = $('save');
  btn.disabled = true;
  try { await saveData(); toast('تم حفظ التغييرات'); }
  catch (e) { toast(e.message, true); }
  finally { btn.disabled = false; }
}
$('save').addEventListener('click', save);
document.addEventListener('keydown', e => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); save(); }
});

async function loadRoster() {
  try { roster = (await fetch('/api/content').then(r => r.json())).roster || []; } catch { roster = []; }
}

Promise.all([fetch('/api/admin/content').then(r => r.json()), fetch('/api/me').then(r => r.json()), loadRoster()])
  .then(([d, me]) => { data = d; data.site.logos ??= {}; data.cta ??= { title: '', text: '', btnText: '', btnLink: '' }; saved = JSON.stringify(d); owners = me.owners || []; show(); })
  .catch(() => toast('تعذر تحميل البيانات', true));
