// لوحة التحكم: تعدّل data/content.json عبر الـ API
let data;
const $ = id => document.getElementById(id);

function el(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') e.className = v;
    else if (k === 'text') e.textContent = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v);
  }
  kids.forEach(k => e.append(k));
  return e;
}

// حقل نصي مربوط بالكائن مباشرة
function field(obj, key, label, area = false) {
  const input = el(area ? 'textarea' : 'input', area ? {} : { type: 'text' });
  input.value = obj[key] ?? '';
  input.addEventListener('input', () => { obj[key] = input.value; });
  return el('label', { class: 'f' }, el('span', { text: label }), input);
}

// محرر قوائم (مهام / أعضاء / إحصائيات / روابط)
function listEditor(arr, fields, blank, itemLabel, rerender) {
  const wrap = el('div', { style: 'display:flex;flex-direction:column;gap:16px' });
  arr.forEach((item, i) => {
    const move = d => () => {
      const j = i + d;
      if (j < 0 || j >= arr.length) return;
      [arr[i], arr[j]] = [arr[j], arr[i]];
      rerender();
    };
    const del = () => {
      if (confirm('حذف هذا العنصر؟')) { arr.splice(i, 1); rerender(); }
    };
    wrap.append(el('div', { class: 'item' },
      el('div', { class: 'item-head' },
        el('b', { text: `${itemLabel} ${i + 1}` }),
        el('div', { class: 'tools' },
          el('button', { type: 'button', onclick: move(-1), 'aria-label': 'للأعلى', text: '↑' }),
          el('button', { type: 'button', onclick: move(1), 'aria-label': 'للأسفل', text: '↓' }),
          el('button', { type: 'button', class: 'del', onclick: del, text: 'حذف' }))),
      ...fields.map(([k, l, area]) => field(item, k, l, area))));
  });
  wrap.append(el('button', {
    type: 'button', class: 'add',
    onclick: () => { arr.push({ ...blank }); rerender(); },
    text: `إضافة ${itemLabel}`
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

function membersTab(rerender) {
  const wrap = el('div', { style: 'display:flex;flex-direction:column;gap:16px' });
  wrap.append(el('p', { class: 'hint', text: 'أضف خانة لكل شخص. إذا حطيت أيدي الديسكورد ياخذ اسمه وصورته تلقائياً ويتحدثون لو غيّرهم. الاسم والصورة اليدويين احتياط فقط. المنصب هو اسم القسم اللي يظهر تحته، ومن يشاركه نفس المنصب يجمعهم في قسم واحد.' }));
  const ranks = [...new Set(data.managers.map(m => m.rank).filter(Boolean))];
  const dl = el('datalist', { id: 'rankList' }, ...ranks.map(x => el('option', { value: x })));
  wrap.append(dl);

  data.managers.forEach((m, i) => {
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
    look();

    const idInput = el('input', { type: 'text', inputmode: 'numeric', placeholder: 'مثال: 123456789012345678' });
    idInput.value = m.discordId || '';
    idInput.addEventListener('input', () => { m.discordId = idInput.value; });
    idInput.addEventListener('change', look);

    const rankInput = el('input', { type: 'text', list: 'rankList', placeholder: 'مثال: المدير العام' });
    rankInput.value = m.rank || '';
    rankInput.addEventListener('input', () => { m.rank = rankInput.value; });

    const move = d => () => {
      const j = i + d;
      if (j < 0 || j >= data.managers.length) return;
      [data.managers[i], data.managers[j]] = [data.managers[j], data.managers[i]];
      rerender();
    };
    const del = () => { if (confirm('حذف هذا العضو؟')) { data.managers.splice(i, 1); rerender(); } };

    wrap.append(el('div', { class: 'item' },
      el('div', { class: 'item-head' },
        el('b', { text: `عضو ${i + 1}` }),
        el('div', { class: 'tools' },
          el('button', { type: 'button', onclick: move(-1), 'aria-label': 'للأعلى', text: '↑' }),
          el('button', { type: 'button', onclick: move(1), 'aria-label': 'للأسفل', text: '↓' }),
          el('button', { type: 'button', class: 'del', onclick: del, text: 'حذف' }))),
      el('label', { class: 'f' }, el('span', { text: 'أيدي الديسكورد' }), idInput),
      prev,
      el('label', { class: 'f' }, el('span', { text: 'المنصب / القسم' }), rankInput),
      el('details', { class: 'more' },
        el('summary', { text: 'بيانات يدوية (اختياري، تُستخدم لو ما فيه أيدي)' }),
        field(m, 'name', 'الاسم'),
        field(m, 'avatar', 'رابط الصورة'))));
  });
  wrap.append(el('button', {
    type: 'button', class: 'add',
    onclick: () => { data.managers.push({ name: '', rank: '', discordId: '', avatar: '' }); rerender(); },
    text: 'إضافة عضو'
  }));
  return [wrap];
}

// ---------- من يقدر يدخل لوحة التحكم ----------
let owners = [];
function personRow(id, badge, onDelete) {
  const box = el('div', { class: 'prev' }, el('span', { class: 'hint', text: id }));
  lookupMember(id).then(p => box.replaceChildren(
    el('img', { class: 'pimg', src: p.avatar, alt: '' }),
    el('div', {}, el('b', { text: p.name }), el('div', { class: 'hint', text: id }))
  )).catch(() => {});
  box.style.justifyContent = 'space-between';
  const side = el('div', { class: 'tools' });
  if (badge) side.append(el('span', { class: 'badge', text: badge }));
  if (onDelete) side.append(el('button', { type: 'button', class: 'del', onclick: onDelete, text: 'إزالة' }));
  box.append(side);
  return box;
}

function adminsTab(rerender) {
  const input = el('input', { type: 'text', inputmode: 'numeric', placeholder: 'أيدي الديسكورد، مثال: 123456789012345678' });
  const add = () => {
    const id = input.value.trim();
    if (!/^\d{15,25}$/.test(id)) return toast('الأيدي غير صحيح (أرقام فقط)', true);
    if (owners.includes(id) || data.admins.includes(id)) return toast('هذا الشخص موجود مسبقاً', true);
    data.admins.push(id);
    rerender();
    toast('تمت الإضافة، اضغط حفظ التغييرات');
  };
  input.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); add(); } });
  return [
    el('p', { class: 'hint', text: 'أي شخص تضيف أيديه هنا يقدر يسجل دخول بالديسكورد ويفتح لوحة التحكم ويعدّل كل شيء. أضف فقط من تثق فيه.' }),
    el('div', { class: 'addrow' }, input, el('button', { type: 'button', class: 'add', onclick: add, text: 'إضافة' })),
    el('h3', { class: 'sub', text: 'المالكون (من ملف .env)' }),
    ...(owners.length ? owners.map(id => personRow(id, 'مالك')) : [el('p', { class: 'hint', text: 'لا يوجد' })]),
    el('h3', { class: 'sub', text: 'الأدمنز المضافون' }),
    ...(data.admins.length
      ? data.admins.map((id, i) => personRow(id, '', () => { data.admins.splice(i, 1); rerender(); }))
      : [el('p', { class: 'hint', text: 'ما أضفت أحد بعد.' })])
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
  const out = [el('p', { class: 'hint', text: 'ارفع صورة أو حط رابطها لكل مكان. اترك المكان فاضي ويستخدم الشعار الرئيسي. بعد التغيير اضغط «حفظ التغييرات».' })];
  LOGO_SLOTS.forEach(([key, label, note]) => {
    const shown = L[key] || (key === 'main' ? '/assets/logo.png' : (L.main || '/assets/logo.png'));
    const file = el('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp,image/gif', style: 'display:none' });
    file.addEventListener('change', async () => {
      if (!file.files[0]) return;
      try { L[key] = await uploadImage(file.files[0]); toast('تم الرفع، اضغط حفظ التغييرات'); rerender(); }
      catch (e) { toast(e.message, true); }
    });
    const url = el('input', { type: 'text', placeholder: 'أو رابط الصورة' });
    url.value = L[key] || '';
    url.addEventListener('input', () => { L[key] = url.value.trim(); });
    url.addEventListener('change', rerender);
    out.push(el('div', { class: 'item logo' },
      el('img', { class: 'limg', src: shown, alt: '' }),
      el('div', { class: 'lbody' },
        el('b', { text: label }),
        note ? el('span', { class: 'hint', text: note }) : '',
        url,
        el('div', { class: 'tools' },
          el('button', { type: 'button', onclick: () => file.click(), text: 'رفع صورة' }),
          el('button', { type: 'button', class: 'del', onclick: () => { delete L[key]; rerender(); }, text: key === 'main' ? 'رجوع للأصلي' : 'استخدام الرئيسي' }),
          file))));
  });
  return out;
}

const tabs = [
  { id: 'site', title: 'معلومات عامة', render: () => [
    field(data.site, 'name', 'اسم الموقع'),
    field(data.site, 'tagline', 'الشعار النصي'),
    field(data.site, 'serverName', 'اسم السيرفر'),
    field(data.site, 'membersTitle', 'اسم قسم الأعضاء (يظهر في القائمة والعنوان)'),
    field(data.site, 'discordInvite', 'رابط دعوة الديسكورد')
  ]},
  { id: 'hero', title: 'الصفحة الرئيسية', render: () => [
    field(data.hero, 'title', 'العنوان الرئيسي'),
    field(data.hero, 'subtitle', 'النص التعريفي', true),
    field(data.hero, 'btnText', 'نص الزر'),
    field(data.hero, 'btnLink', 'رابط الزر'),
    field(data.cta ??= { title: '', text: '', btnText: '', btnLink: '' }, 'title', 'عنوان بطاقة الانضمام'),
    field(data.cta, 'text', 'نص بطاقة الانضمام'),
    field(data.cta, 'btnText', 'نص زر الانضمام'),
    field(data.cta, 'btnLink', 'رابط زر الانضمام')
  ]},
  { id: 'stats', title: 'الإحصائيات', render: r => [
    listEditor(data.stats, [['value', 'الرقم'], ['label', 'الوصف']], { value: '', label: '' }, 'إحصائية', r)
  ]},
  { id: 'concept', title: 'المفهوم', render: () => [
    field(data.concept, 'title', 'عنوان القسم'),
    field(data.concept, 'text', 'النص', true),
    el('p', { class: 'hint', text: 'كل سطر جديد يظهر كفقرة مستقلة في الموقع.' })
  ]},
  { id: 'tasks', title: 'المهام', render: r => [
    listEditor(data.tasks, [['icon', 'الأيقونة (إيموجي)'], ['title', 'عنوان المهمة'], ['desc', 'الوصف', true]],
      { icon: '⭐', title: '', desc: '' }, 'مهمة', r)
  ]},
  { id: 'managers', title: 'أعضاء الهلال الأحمر', render: r => membersTab(r) },
  { id: 'logos', title: 'الشعارات', render: r => logosTab(r) },
  { id: 'ranks', title: 'رتب الديسكورد', render: r => [
    el('p', { class: 'hint', text: 'كل رتبة مربوطة برول في الديسكورد: أي عضو ينعطى الرول يظهر تلقائياً في قسم الأعضاء. الترتيب من الأعلى للأدنى، ولو العضو معه أكثر من رتبة تظهر الأعلى فقط.' }),
    listEditor(data.ranks, [['name', 'اسم الرتبة'], ['roleId', 'أيدي الرول في الديسكورد']], { name: '', roleId: '' }, 'رتبة', r),
    el('button', { type: 'button', class: 'add', onclick: syncNow, text: 'حفظ ومزامنة الآن' }),
    el('p', { class: 'hint', text: 'المزامنة تتم تلقائياً كل ما تغيّرت رولات الأعضاء، والزر للتحديث الفوري.' })
  ]},
  { id: 'links', title: 'الروابط', render: r => [
    listEditor(data.links, [['label', 'اسم الرابط'], ['url', 'الرابط']], { label: '', url: '' }, 'رابط', r)
  ]},
  { id: 'admins', title: 'الصلاحيات', render: r => adminsTab(r) }
];

let current = tabs[0].id;

function show() {
  const tab = tabs.find(t => t.id === current);
  $('title').textContent = tab.title;
  $('view').replaceChildren(...tab.render(show));
  $('tabs').replaceChildren(...tabs.map(t => el('button', {
    type: 'button', class: t.id === current ? 'on' : '',
    onclick: () => { current = t.id; show(); }, text: t.title
  })));
}

let toastTimer;
function toast(msg, err) {
  const t = $('toast');
  t.textContent = msg;
  t.className = 'toast show' + (err ? ' err' : '');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.className = 'toast'; }, 2600);
}

async function saveData() {
  const r = await fetch('/api/admin/content', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data)
  });
  if (!r.ok) throw new Error((await r.json()).error || 'فشل الحفظ');
}

async function syncNow() {
  try {
    await saveData();
    const r = await fetch('/api/admin/sync', { method: 'POST' });
    const j = await r.json();
    if (!r.ok) throw new Error(j.error || 'فشلت المزامنة');
    toast(`تمت المزامنة: ${j.count} عضو`);
  } catch (e) {
    toast(e.message, true);
  }
}

$('save').addEventListener('click', async () => {
  const btn = $('save');
  btn.disabled = true;
  try {
    await saveData();
    toast('تم حفظ التغييرات');
  } catch (e) {
    toast(e.message, true);
  } finally {
    btn.disabled = false;
  }
});

Promise.all([fetch('/api/admin/content').then(r => r.json()), fetch('/api/me').then(r => r.json())])
  .then(([d, me]) => { data = d; owners = me.owners || []; show(); })
  .catch(() => toast('تعذر تحميل البيانات', true));
