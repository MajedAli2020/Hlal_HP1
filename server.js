require('dotenv').config();
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const express = require('express');
const session = require('express-session');
const db = require('./db');
const { startBot, syncRoster, lookupUser } = require('./bot');

const {
  PORT = 3000,
  SESSION_SECRET,
  DISCORD_CLIENT_ID,
  DISCORD_CLIENT_SECRET,
  DISCORD_REDIRECT_URI,
  OWNER_IDS = ''
} = process.env;

if (!SESSION_SECRET || SESSION_SECRET.startsWith('غيّر')) {
  console.error('[config] SESSION_SECRET غير مضبوط في ملف .env - ضع نص عشوائي طويل');
  process.exit(1);
}
for (const k of ['DISCORD_CLIENT_ID', 'DISCORD_CLIENT_SECRET', 'DISCORD_REDIRECT_URI']) {
  if (!process.env[k]) console.warn(`[config] ${k} ناقص - تسجيل الدخول ما راح يشتغل`);
}
const prod = process.env.NODE_ENV === 'production' || /^https:/.test(process.env.SITE_URL || '');

const owners = OWNER_IDS.split(',').map(s => s.trim()).filter(Boolean);
const isAdmin = id => owners.includes(id) || (db.get().admins || []).includes(id);

const app = express();
app.set('trust proxy', 1); // خلف بروكسي الاستضافة (HTTPS)
app.disable('x-powered-by');
app.use(express.json({ limit: '1mb' }));
app.use(session({
  secret: SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: 'lax', secure: prod, maxAge: 7 * 24 * 3600 * 1000 }
}));

// ---------- حماية لوحة التحكم ----------
function requireAdmin(req, res, next) {
  const u = req.session.user;
  if (!u) {
    return req.path.startsWith('/api') || req.originalUrl.startsWith('/api')
      ? res.status(401).json({ error: 'سجّل دخولك بالديسكورد أولاً' })
      : (req.session.returnTo = req.originalUrl, res.redirect('/auth/login'));
  }
  if (!isAdmin(u.id)) {
    return res.status(403).send('ما عندك صلاحية الدخول للوحة التحكم.');
  }
  next();
}

// ---------- تسجيل الدخول بالديسكورد ----------
app.get('/auth/login', (req, res) => {
  const state = crypto.randomBytes(16).toString('hex');
  req.session.oauthState = state;
  const params = new URLSearchParams({
    client_id: DISCORD_CLIENT_ID,
    response_type: 'code',
    redirect_uri: DISCORD_REDIRECT_URI,
    scope: 'identify',
    state
  });
  res.redirect('https://discord.com/oauth2/authorize?' + params);
});

app.get('/auth/callback', async (req, res) => {
  const { code, state } = req.query;
  if (!code || !state || state !== req.session.oauthState) {
    return res.status(400).send('طلب غير صالح، حاول تسجيل الدخول من جديد.');
  }
  delete req.session.oauthState;
  try {
    const tokenRes = await fetch('https://discord.com/api/oauth2/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: DISCORD_CLIENT_ID,
        client_secret: DISCORD_CLIENT_SECRET,
        grant_type: 'authorization_code',
        code,
        redirect_uri: DISCORD_REDIRECT_URI
      })
    });
    const token = await tokenRes.json();
    if (!token.access_token) throw new Error('no token');

    const meRes = await fetch('https://discord.com/api/users/@me', {
      headers: { Authorization: `Bearer ${token.access_token}` }
    });
    const me = await meRes.json();
    req.session.user = {
      id: me.id,
      name: me.global_name || me.username,
      avatar: me.avatar
        ? `https://cdn.discordapp.com/avatars/${me.id}/${me.avatar}.png?size=128`
        : null
    };
    const back = req.session.returnTo; delete req.session.returnTo;
    res.redirect(back && /^\/(?!\/)/.test(back) ? back : '/');
  } catch (e) {
    console.error('[auth]', e);
    res.status(500).send('تعذر تسجيل الدخول عبر الديسكورد.');
  }
});

app.post('/auth/logout', (req, res) => req.session.destroy(() => res.json({ ok: true })));
app.get('/auth/logout', (req, res) => req.session.destroy(() => res.redirect('/')));

// ---------- API ----------
app.get('/api/me', (req, res) => {
  const u = req.session.user || null;
  const admin = !!u && isAdmin(u.id);
  res.json({ user: u, isAdmin: admin, owners: admin ? owners : undefined });
});

// المحتوى العام (بدون قائمة الأدمنز)
app.get('/api/content', (req, res) => {
  const { admins, ranks = [], managers = [], ...publicContent } = db.get();
  const profiles = db.getProfiles();
  // لو الشخص له أيدي: الاسم والصورة من الديسكورد تلقائياً، والمكتوب يدوياً احتياط
  const members = managers.map(m => {
    const id = String(m.discordId || '').trim();
    const p = profiles[id];
    return { id, name: (p && p.name) || m.name || '', rank: m.rank || '', avatar: (p && p.avatar) || m.avatar || '' };
  });
  res.json({ ...publicContent, managers: members, ranks: ranks.map(r => r.name), roster: db.getRoster() });
});

app.get('/api/admin/content', requireAdmin, (req, res) => res.json(db.get()));

app.put('/api/admin/content', requireAdmin, (req, res) => {
  const b = req.body;
  const ok = b && typeof b === 'object'
    && b.site && b.hero && b.concept
    && Array.isArray(b.stats) && Array.isArray(b.tasks)
    && Array.isArray(b.managers) && Array.isArray(b.links)
    && Array.isArray(b.admins) && Array.isArray(b.ranks);
  if (!ok) return res.status(400).json({ error: 'بيانات غير مكتملة' });
  b.admins = b.admins.map(x => String(x).trim()).filter(x => /^\d{15,25}$/.test(x));
  b.ranks = b.ranks.map(r => ({ name: String(r.name || '').trim(), roleId: String(r.roleId || '').trim() }));
  b.managers = b.managers.map(m => ({
    name: String(m.name || '').trim(), rank: String(m.rank || '').trim(),
    discordId: String(m.discordId || '').trim(), avatar: String(m.avatar || '').trim()
  }));
  db.set(b);
  syncRoster().catch(() => {}); // يحدّث بيانات الأعضاء بعد الحفظ (لو البوت شغال)
  res.json({ ok: true });
});

// اسم وصورة حساب ديسكورد (للمعاينة في لوحة التحكم)
app.get('/api/admin/lookup/:id', requireAdmin, async (req, res) => {
  const id = req.params.id;
  if (!/^\d{15,25}$/.test(id)) return res.status(400).json({ error: 'الأيدي غير صحيح' });
  try {
    const p = await lookupUser(id);
    if (p) return res.json(p);
  } catch { /* البوت غير متصل - نجرب المحفوظ */ }
  const saved = db.getProfiles()[id];
  if (saved) return res.json(saved);
  res.status(404).json({ error: 'ما لقيت الحساب (تأكد من الأيدي وأن البوت شغال)' });
});

// رفع الشعارات (صور فقط)
const IMG_TYPES = [
  ['png', b => b.length > 8 && b.readUInt32BE(0) === 0x89504e47],
  ['jpg', b => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff],
  ['gif', b => b.length > 6 && b.toString('latin1', 0, 4) === 'GIF8'],
  ['webp', b => b.length > 12 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP']
];
app.post('/api/admin/upload', requireAdmin, express.raw({ type: () => true, limit: '4mb' }), (req, res) => {
  const buf = req.body;
  const type = Buffer.isBuffer(buf) && IMG_TYPES.find(([, test]) => test(buf));
  if (!type) return res.status(400).json({ error: 'الملف لازم يكون صورة PNG أو JPG أو WEBP أو GIF (حد أقصى 4MB)' });
  const name = crypto.randomBytes(8).toString('hex') + '.' + type[0];
  fs.writeFileSync(path.join(db.UPLOADS, name), buf);
  res.json({ url: '/uploads/' + name });
});

// مزامنة أعضاء الرتب من الديسكورد الآن
app.post('/api/admin/sync', requireAdmin, async (req, res) => {
  try { res.json({ count: await syncRoster() }); }
  catch (e) { res.status(500).json({ error: e.message }); }
});

// ---------- الملفات ----------
// لوحة التحكم في مجلد private ولا تنفتح إلا للأدمن
app.use('/admin', requireAdmin,
  express.static(path.join(__dirname, 'private'), { index: 'admin.html' }));
app.use('/uploads', express.static(db.UPLOADS, { maxAge: '7d', setHeaders: r => r.setHeader('X-Content-Type-Options', 'nosniff') }));
app.use(express.static(path.join(__dirname, 'public')));

app.listen(PORT, () => console.log(`[site] http://localhost:${PORT}`));
startBot();
