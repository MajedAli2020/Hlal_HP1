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

// محرر قوائم (مهام / مدراء / إحصائيات / روابط)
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

const DEFAULT_GROUP = 'الإدارة العليا';
const ID_RE = /^\d{17,20}$/;

async function lookupDiscord(id) {
  const r = await fetch('/api/admin/discord/' + id);
  const j = await r.json();
  if (!r.ok) throw new Error(j.error || 'تعذر جلب البيانات');
  return j;
}

// محرر المدراء: إضافة، حذف، ترتيب (سحب / أسهم / رقم)، وجلب الاسم والصورة بالأيدي
function managerEditor(rerender) {
  const arr = data.managers;
  const wrap = el('div', { class: 'mgr-list' });
  let dragFrom = null;

  // الخانات العليا: ترتيبها هنا هو ترتيب ظهورها في الموقع (فوق رتب الديسكورد من 1 إلى 11)
  const gOf = m => (m.group || '').trim() || DEFAULT_GROUP;
  if (!Array.isArray(data.topGroups)) data.topGroups = [];
  arr.forEach(m => { const g = gOf(m); if (!data.topGroups.includes(g)) data.topGroups.push(g); });
  const tg = data.topGroups;
  const dl = el('datalist', { id: 'grpList' }, ...tg.map(g => el('option', { value: g })));
  const gmove = (i, d) => { const j = i + d; if (j < 0 || j >= tg.length) return; [tg[i], tg[j]] = [tg[j], tg[i]]; rerender(); };
  const groupRows = tg.map((g, i) => {
    const inp = el('input', { type: 'text' });
    inp.value = g;
    inp.addEventListener('change', () => {
      const nv = inp.value.trim();
      if (!nv || (nv !== g && tg.includes(nv))) { toast('اسم الخانة فاضي أو مكرر', true); rerender(); return; }
      arr.forEach(m => { if (gOf(m) === g) m.group = nv; });
      tg[i] = nv;
      rerender();
    });
    const count = arr.filter(m => gOf(m) === g).length;
    return el('div', { class: 'grow' },
      el('span', { class: 'n', text: String(i + 1) }), inp, el('small', { text: `${count} عضو` }),
      el('div', { class: 'tools' },
        el('button', { type: 'button', 'aria-label': 'للأعلى', text: '↑', onclick: () => gmove(i, -1) }),
        el('button', { type: 'button', 'aria-label': 'للأسفل', text: '↓', onclick: () => gmove(i, 1) }),
        el('button', { type: 'button', class: 'del', text: 'حذف', onclick: () => {
          if (count) { toast('انقل أعضاء الخانة لخانة ثانية أو احذفهم أول', true); return; }
          tg.splice(i, 1); rerender();
        } })));
  });
  wrap.append(dl, el('div', { class: 'item' },
    el('b', { text: 'الخانات (بالترتيب من فوق لتحت)', style: 'color:var(--gold-hi)' }),
    el('p', { class: 'hint', text: 'تظهر في الموقع بنفس هذا الترتيب، وتحتها رتب الديسكورد من 1 (الأعلى) إلى 11 (الأدنى). غيّر الاسم واضغط Enter وينطبق على أعضاء الخانة.' }),
    ...groupRows,
    el('button', {
      type: 'button', class: 'add', text: '+ إضافة خانة جديدة',
      onclick: () => {
        const name = (prompt('اسم الخانة الجديدة:') || '').trim();
        if (!name) return;
        if (tg.includes(name)) { toast('الخانة موجودة', true); return; }
        tg.push(name); rerender();
      }
    })));

  const moveTo = (from, to) => {
    to = Math.max(0, Math.min(arr.length - 1, to));
    if (from === to) return;
    const [x] = arr.splice(from, 1);
    arr.splice(to, 0, x);
    rerender();
  };

  arr.forEach((m, i) => {
    const pv = el('div', { class: 'pv' });
    pv.append(m.avatar ? el('img', { src: m.avatar, alt: '' }) : el('span', { text: (m.name || '?').trim().charAt(0) }));

    const status = el('small', { class: 'st' });
    const idInput = el('input', { type: 'text', inputmode: 'numeric', placeholder: 'مثال: 123456789012345678' });
    idInput.value = m.discordId || '';
    const fetchNow = async () => {
      const id = idInput.value.trim();
      m.discordId = id;
      if (!ID_RE.test(id)) { status.textContent = 'الأيدي لازم يكون أرقام فقط (17 إلى 20 رقم)'; return; }
      status.textContent = 'جاري جلب البيانات...';
      try {
        const u = await lookupDiscord(id);
        m.name = u.name; m.avatar = u.avatar;
        toast('تم جلب: ' + u.name);
        rerender();
      } catch (e) { status.textContent = e.message; }
    };
    let t;
    idInput.addEventListener('input', () => {
      m.discordId = idInput.value.trim();
      clearTimeout(t);
      if (ID_RE.test(m.discordId)) t = setTimeout(fetchNow, 500);
    });

    const posInput = el('input', { type: 'number', min: '1', max: String(arr.length) });
    posInput.value = i + 1;
    posInput.addEventListener('change', () => moveTo(i, (parseInt(posInput.value, 10) || i + 1) - 1));

    const handle = el('span', { class: 'handle', title: 'اسحب لتغيير الترتيب', text: '⠿' });
    const card = el('div', { class: 'item mgr' },
      el('div', { class: 'item-head' },
        el('div', { class: 'ttl' }, handle, el('b', { text: `عضو ${i + 1}` })),
        el('div', { class: 'tools' },
          el('button', { type: 'button', 'aria-label': 'للأعلى', text: '↑', onclick: () => moveTo(i, i - 1) }),
          el('button', { type: 'button', 'aria-label': 'للأسفل', text: '↓', onclick: () => moveTo(i, i + 1) }),
          el('button', { type: 'button', class: 'del', text: 'حذف', onclick: () => {
            if (confirm('حذف هذا العضو؟')) { arr.splice(i, 1); rerender(); }
          } }))),
      el('div', { class: 'mgr-body' },
        pv,
        el('div', { class: 'mgr-fields' },
          el('label', { class: 'f id' }, el('span', { text: 'أيدي الديسكورد (يجيب الاسم والصورة تلقائياً)' }), idInput, status),
          field(m, 'name', 'الاسم'),
          (() => {
            const gi = el('input', { type: 'text', list: 'grpList', placeholder: DEFAULT_GROUP });
            gi.value = m.group || '';
            gi.addEventListener('input', () => { m.group = gi.value; });
            gi.addEventListener('change', rerender);
            return el('label', { class: 'f' }, el('span', { text: 'الخانة (القسم اللي يظهر تحته)' }), gi);
          })(),
          field(m, 'rank', 'المنصب / الرتبة'),
          field(m, 'avatar', 'رابط الصورة'),
          el('label', { class: 'f pos' }, el('span', { text: 'الترتيب' }), posInput))));

    handle.addEventListener('mousedown', () => { card.draggable = true; });
    card.addEventListener('dragstart', e => { dragFrom = i; card.classList.add('drag'); e.dataTransfer.effectAllowed = 'move'; });
    card.addEventListener('dragend', () => { card.draggable = false; card.classList.remove('drag'); });
    card.addEventListener('dragover', e => { e.preventDefault(); card.classList.add('over'); });
    card.addEventListener('dragleave', () => card.classList.remove('over'));
    card.addEventListener('drop', e => { e.preventDefault(); if (dragFrom !== null) moveTo(dragFrom, i); dragFrom = null; });
    wrap.append(card);
  });

  wrap.append(el('button', {
    type: 'button', class: 'add',
    onclick: () => { arr.push({ name: '', rank: '', group: arr.length ? (arr[arr.length - 1].group || '') : '', discordId: '', avatar: '' }); rerender(); window.scrollTo(0, document.body.scrollHeight); },
    text: '+ إضافة عضو جديد'
  }));
  return wrap;
}

const tabs = [
  { id: 'site', title: 'معلومات عامة', render: () => [
    field(data.site, 'name', 'اسم الموقع'),
    field(data.site, 'tagline', 'الشعار النصي'),
    field(data.site, 'serverName', 'اسم السيرفر'),
    field(data.site, 'membersTitle', 'اسم صفحة الأعضاء (الافتراضي: أعضاء الهلال)'),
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
  { id: 'managers', title: 'أعضاء الهلال', render: r => [
    el('p', { class: 'hint', text: 'كل عضو له «خانة» (مثل: مدير الهلال الأحمر، نائب المدير). أنشئ الخانات من الصندوق الأول، ثم اختر خانة كل عضو. ضع الأيدي وبيجيب الاسم والصورة تلقائياً. غيّر الترتيب بالسحب من المقبض ⠿ أو بالأسهم أو برقم الترتيب. لا تنسى حفظ التغييرات.' }),
    managerEditor(r)
  ]},
  { id: 'ranks', title: 'رتب الديسكورد', render: r => [
    el('p', { class: 'hint', text: 'كل رتبة مربوطة برول في الديسكورد: أي عضو ينعطى الرول يظهر تلقائياً في صفحة أعضاء الهلال. الترتيب من الأعلى للأدنى، ولو العضو معه أكثر من رتبة تظهر الأعلى فقط.' }),
    listEditor(data.ranks, [['name', 'اسم الرتبة'], ['roleId', 'أيدي الرول في الديسكورد']], { name: '', roleId: '' }, 'رتبة', r),
    el('button', { type: 'button', class: 'add', onclick: syncNow, text: 'حفظ ومزامنة الآن' }),
    el('p', { class: 'hint', text: 'المزامنة تتم تلقائياً كل ما تغيّرت رولات الأعضاء، والزر للتحديث الفوري.' })
  ]},
  { id: 'links', title: 'الروابط', render: r => [
    listEditor(data.links, [['label', 'اسم الرابط'], ['url', 'الرابط']], { label: '', url: '' }, 'رابط', r)
  ]},
  { id: 'logs', title: 'السجل والبيانات', render: () => {
    const fmt = t => new Date(t).toLocaleString('ar-EG-u-nu-latn', { dateStyle: 'short', timeStyle: 'short' });
    const usersBox = el('div', { class: 'rows' }, el('p', { class: 'hint', text: 'جاري التحميل...' }));
    const logsBox = el('div', { class: 'rows' }, el('p', { class: 'hint', text: 'جاري التحميل...' }));
    const test = async () => {
      try {
        await saveData();
        const r = await fetch('/api/admin/log-test', { method: 'POST' });
        const j = await r.json();
        if (!r.ok) throw new Error(j.error || 'فشل الإرسال');
        toast('انرسلت رسالة التجربة للروم');
      } catch (e) { toast(e.message, true); }
    };
    const load = async () => {
      try {
        const [users, logs] = await Promise.all([
          fetch('/api/admin/users').then(r => r.json()),
          fetch('/api/admin/logs').then(r => r.json())
        ]);
        usersBox.replaceChildren(...(users.length ? users.map(u => el('div', { class: 'row' },
          u.avatar ? el('img', { src: u.avatar, alt: '' }) : el('span', { class: 'dot' }),
          el('div', {}, el('b', { text: u.name }), el('small', { text: `${u.id} · آخر دخول ${fmt(u.lastLogin)} · ${u.count} مرة` }))))
          : [el('p', { class: 'hint', text: 'ما أحد سجّل دخول للحين.' })]));
        logsBox.replaceChildren(...(logs.length ? logs.map(l => el('div', { class: 'row' },
          el('div', {}, el('b', { text: ({ login: 'دخول', admin_login: 'دخول أدمن', save: 'تعديل', sync: 'مزامنة' })[l.type] || l.type }),
            el('small', { text: `${fmt(l.time)} · ${l.userName || ''} ${l.text || ''}` }))))
          : [el('p', { class: 'hint', text: 'ما فيه أحداث للحين.' })]));
      } catch { usersBox.textContent = logsBox.textContent = 'تعذر تحميل البيانات'; }
    };
    load();
    return [
      field(data, 'logChannelId', 'أيدي روم اللوق في الديسكورد'),
      el('p', { class: 'hint', text: 'فعّل وضع المطور في الديسكورد (الإعدادات > متقدم)، ثم كليك يمين على الروم > نسخ الأيدي. لازم البوت يشوف الروم ويقدر يرسل فيه. اللوق يوصله: تسجيل الدخول، دخول الأدمن، التعديلات في اللوحة، والمزامنة.' }),
      el('button', { type: 'button', class: 'add', onclick: test, text: 'حفظ وإرسال رسالة تجربة' }),
      el('h3', { class: 'sec', text: 'من سجّل دخول بالديسكورد' }), usersBox,
      el('h3', { class: 'sec', text: 'آخر الأحداث' }), logsBox,
      el('p', { class: 'hint', text: 'كل البيانات (المحتوى، سجل الدخول، الأحداث، ونسخ احتياطية لآخر 30 حفظ) محفوظة في مجلد DATA.' })
    ];
  }},
  { id: 'admins', title: 'الصلاحيات', render: () => {
    const ta = el('textarea');
    ta.value = data.admins.join('\n');
    ta.addEventListener('input', () => {
      data.admins = ta.value.split('\n').map(s => s.trim()).filter(Boolean);
    });
    return [
      el('label', { class: 'f' }, el('span', { text: 'أيدي الديسكورد للأدمنز (كل أيدي في سطر)' }), ta),
      el('p', { class: 'hint', text: 'المالكين المضافين في ملف .env يدخلون دائماً حتى لو ما كانوا هنا.' })
    ];
  }}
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

fetch('/api/admin/content')
  .then(r => r.json())
  .then(d => { data = d; show(); })
  .catch(() => toast('تعذر تحميل البيانات', true));

// ===== LOGO-PATCH =====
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
