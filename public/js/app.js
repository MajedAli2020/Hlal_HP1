// يجلب المحتوى من السيرفر ويعرضه (كل النصوص تتعدل من لوحة التحكم)
const $ = id => document.getElementById(id);

function el(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') e.className = v;
    else if (k === 'text') e.textContent = v;
    else e.setAttribute(k, v);
  }
  kids.forEach(k => e.append(k));
  return e;
}

// روابط آمنة فقط (http / https / #)
const safeUrl = u => (/^(https?:\/\/|#|\/(?![\/\\]))/.test(u || '') ? u : '#');

// ---------- التنقل بين الصفحات ----------
const PAGES = ['home', 'concept', 'tasks', 'managers'];
function route() {
  const h = location.hash.slice(1);
  if (h === 'contact') { $('contact').scrollIntoView({ behavior: 'smooth' }); return; }
  const p = PAGES.includes(h) ? h : 'home';
  document.querySelectorAll('.page').forEach(s => s.classList.toggle('on', s.dataset.page === p));
  document.querySelectorAll('.menu a[data-page]').forEach(a => {
    const on = a.dataset.page === p;
    a.classList.toggle('on', on);
    if (on) a.scrollIntoView({ inline: 'center', block: 'nearest' });
  });
  window.scrollTo(0, 0);
}
window.addEventListener('hashchange', route);
route();

// ---------- أعضاء الهلال الأحمر حسب الأقسام ----------
const USER_ICON = '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7z"/></svg>';
function personCard(name, rank, avatarUrl) {
  let avatar;
  if (avatarUrl) {
    avatar = el('img', { class: 'avatar', src: safeUrl(avatarUrl), alt: name, loading: 'lazy' });
    avatar.addEventListener('error', () => { const ph = el('div', { class: 'avatar ph', 'aria-hidden': 'true' }); ph.innerHTML = USER_ICON; avatar.replaceWith(ph); });
  } else {
    avatar = el('div', { class: 'avatar ph', 'aria-hidden': 'true' });
    avatar.innerHTML = USER_ICON;
  }
  return el('article', { class: 'person' }, avatar, el('div', { class: 'info' }, el('h3', { text: name }), el('p', { text: rank })));
}

function stagger() {
  ['.stat', '.task', '.person', '.chips button'].forEach(sel =>
    document.querySelectorAll(sel).forEach((n, i) => n.style.setProperty('--i', Math.min(i, 14))));
}
function countUp() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  document.querySelectorAll('.stat b').forEach(b => {
    const m = /^(\D*)(\d+)(\D*)$/.exec(b.textContent.trim());
    if (!m) return;
    const [, pre, num, post] = m, end = +num, t0 = performance.now(), dur = 1400;
    const step = now => {
      const k = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - k, 3);
      b.textContent = pre + Math.round(end * e) + post;
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
}

let activeGroup = 'all';
function drawManagers(content) {
  // الأقسام: أولاً اللي تضيفها يدوياً (حسب المنصب)، وبعدها رتب الديسكورد. نفس الشخص ما يتكرر.
  const map = new Map();
  const seen = new Set();
  const group = (name, top) => {
    if (!map.has(name)) map.set(name, { name, top, cards: [] });
    return map.get(name);
  };
  (content.managers || []).forEach(m => {
    if (!m.name && !m.id) return;
    if (m.id) seen.add(m.id);
    group(m.rank || 'الأعضاء', true).cards.push(personCard(m.name || '—', m.rank || 'عضو', m.avatar));
  });
  const roster = content.roster || [];
  (content.ranks || []).forEach(rank => {
    const list = roster.filter(m => m.rank === rank && !seen.has(m.id));
    if (list.length) group(rank, false).cards.push(...list.map(m => personCard(m.name, rank, m.avatar)));
  });
  const groups = [...map.values()];
  if (!groups.some(g => g.name === activeGroup)) activeGroup = 'all';

  const chip = (key, label) => {
    const b = el('button', { type: 'button', 'aria-pressed': String(activeGroup === key), text: label });
    b.addEventListener('click', () => { activeGroup = key; drawManagers(content); });
    return b;
  };
  $('rankChips').replaceChildren(...(groups.length > 1 ? [chip('all', 'الكل'), ...groups.map(g => chip(g.name, g.name))] : []));

  const shown = activeGroup === 'all' ? groups : groups.filter(g => g.name === activeGroup);
  $('peopleBox').replaceChildren(...(shown.length ? shown.map(g =>
    el('div', { class: 'group' + (g.top ? ' top' : '') },
      el('h3', { class: 'rank' }, document.createTextNode(g.name), el('small', { text: String(g.cards.length) })),
      el('div', { class: 'people' }, ...g.cards))
  ) : [el('p', { class: 'empty', text: 'ما فيه أعضاء حالياً.' })]));
  stagger();
}

async function load() {
  const [content, me] = await Promise.all([
    fetch('/api/content').then(r => r.json()),
    fetch('/api/me').then(r => r.json())
  ]);

  document.title = content.site.name;
  const L = content.site.logos || {};
  const logo = k => safeUrl(L[k] || L.main || '/assets/logo.png');
  $('navLogo').src = logo('nav');
  $('heroLogo').src = logo('hero');
  $('emblemLogo').src = logo('emblem');
  $('footLogo').src = logo('footer');
  $('favicon').href = logo('favicon');
  const mt = content.site.membersTitle || 'أعضاء ' + content.site.name;
  $('membersTitle').textContent = mt;
  $('navMembers').textContent = content.site.membersTitle || 'أعضاء ' + content.site.name;
  $('siteName').textContent = content.site.name;
  $('tagline').textContent = content.site.tagline;
  $('heroTitle').textContent = content.hero.title;
  $('heroSub').textContent = content.hero.subtitle;
  const hb = $('heroBtn');
  hb.textContent = content.hero.btnText;
  hb.href = safeUrl(content.hero.btnLink);

  $('stats').replaceChildren(...content.stats.map(s =>
    el('div', { class: 'stat' }, el('b', { text: s.value }), el('span', { text: s.label }))));

  $('conceptTitle').textContent = content.concept.title;
  $('conceptText').replaceChildren(...content.concept.text.split('\n')
    .filter(Boolean).map(p => el('p', { text: p })));

  $('taskGrid').replaceChildren(...content.tasks.map(t =>
    el('article', { class: 'task' },
      el('div', { class: 'ico', 'aria-hidden': 'true', text: t.icon }),
      el('div', {},
        el('h3', { text: t.title }),
        el('p', { text: t.desc })))));

  drawManagers(content);

  const cta = content.cta || {};
  $('ctaTitle').textContent = cta.title || '';
  $('ctaText').textContent = cta.text || '';
  $('ctaBtn').textContent = cta.btnText || 'انضم الآن';
  $('ctaBtn').href = safeUrl(cta.btnLink || content.site.discordInvite);

  $('emblemName').textContent = content.site.name;
  $('emblemTag').textContent = content.site.tagline;
  const t = $('stats'); t.hidden = !content.stats.length;
  $('copy').textContent = `© ${new Date().getFullYear()} ${content.site.name} - ${content.site.serverName}`;

  $('footName').textContent = `${content.site.name} - ${content.site.serverName}`;
  $('links').replaceChildren(...content.links.map(l =>
    el('a', { class: 'chip', href: safeUrl(l.url), target: '_blank', rel: 'noopener', text: l.label })));

  // الشريط المتحرك (عناوين المهام) + عدّاد الأرقام + ترتيب ظهور العناصر
  const words = content.tasks.map(t => t.title).filter(Boolean);
  const tick = $('tickerTrack');
  tick.parentElement.hidden = !words.length;
  tick.replaceChildren(...Array.from({ length: 4 }, () => el('div', { style: 'display:flex' }, ...words.map(w => el('span', { text: w })))));
  stagger();
  countUp();

  // حساب المستخدم
  const acc = $('account');
  if (me.user) {
    const parts = [];
    if (me.isAdmin) parts.push(el('a', { class: 'chip solid', href: '/admin', text: 'لوحة التحكم' }));
    const who = el('span', { class: 'me' });
    if (me.user.avatar) who.append(el('img', { src: me.user.avatar, alt: '' }));
    who.append(el('span', { text: me.user.name }));
    parts.push(who, el('a', { class: 'chip', href: '/auth/logout', text: 'خروج' }));
    acc.replaceChildren(...parts);
  } else {
    acc.replaceChildren(el('a', { class: 'chip solid', href: '/auth/login', text: 'دخول بالديسكورد' }));
  }
}

load().catch(() => {
  document.body.prepend(el('p', { class: 'lead', text: 'تعذر تحميل المحتوى.' }));
});
