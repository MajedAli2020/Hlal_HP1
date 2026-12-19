require('dotenv').config();
const crypto = require('crypto');
const path = require('path');
const express = require('express');
const session = require('express-session');
const db = require('./db');
const { startBot, syncRoster, resolveUser, sendLog } = require('./bot');

const SECTION_NAMES = {
  site: 'معلومات عامة', hero: 'الصفحة الرئيسية', cta: 'بطاقة الانضمام', stats: 'الإحصائيات',
  concept: 'المفهوم', tasks: 'المهام', managers: 'أعضاء الهلال', topGroups: 'ترتيب الخانات', ranks: 'رتب الديسكورد',
  links: 'الروابط', admins: 'الصلاحيات', logChannelId: 'روم اللوق'
};
// يسجّل الحدث في DATA ويرسله لروم اللوق
function logEvent(type, user, title, description, fields) {
  db.addLog({ type, userId: user && user.id, userName: user && user.name, text: description || title });
  sendLog({ title, description, fields, color: type === 'admin_login' ? 0xc8102e : 0xe6b45a });
}

const {
  PORT = 3000,
  SESSION_SECRET,
  DISCORD_CLIENT_ID,
  DISCORD_CLIENT_SECRET,
  DISCORD_REDIRECT_URI,
  OWNER_IDS = ''
} = process.env;

const owners = OWNER_IDS.split(',').map(s => s.trim()).filter(Boolean);
const isAdmin = id => owners.includes(id) || (db.get().admins || []).includes(id);

process.on('unhandledRejection', e => console.error('[unhandled]', e));
const app = express();
app.use(express.json({ limit: '1mb' }));
app.use(session({
  secret: SESSION_SECRET || 'change-me',
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: 'lax', maxAge: 7 * 24 * 3600 * 1000 }
}));

// ---------- حماية لوحة التحكم ----------
function requireAdmin(req, res, next) {
  const u = req.session.user;
  if (!u) {
    return req.path.startsWith('/api') || req.originalUrl.startsWith('/api')
      ? res.status(401).json({ error: 'سجّل دخولك بالديسكورد أولاً' })
      : res.redirect('/auth/login');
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
    const rec = db.recordLogin(req.session.user);
    const admin = isAdmin(me.id);
    logEvent(admin ? 'admin_login' : 'login', req.session.user,
      admin ? '🔐 دخول أدمن' : '👤 تسجيل دخول',
      `<@${me.id}> (${req.session.user.name})`,
      [{ name: 'الأيدي', value: me.id }, { name: 'عدد مرات الدخول', value: String(rec.count) }]);
    res.redirect('/');
  } catch (e) {
    console.error('[auth]', e);
    res.status(500).send('تعذر تسجيل الدخول عبر الديسكورد.');
  }
});

app.get('/auth/logout', (req, res) => req.session.destroy(() => res.redirect('/')));

// ---------- API ----------
app.get('/api/me', (req, res) => {
  const u = req.session.user || null;
  res.json({ user: u, isAdmin: !!u && isAdmin(u.id) });
});

// المحتوى العام (بدون قائمة الأدمنز)
app.get('/api/content', async (req, res) => {
  try {
    const { admins, logChannelId, ranks = [], ...publicContent } = db.get();
    // المدير اللي له أيدي: أي حقل (اسم/صورة) فاضي يتعبّى تلقائياً من الديسكورد
    const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);
    const managers = await Promise.all((publicContent.managers || []).map(async m => {
      if (!m.discordId || (m.name && m.avatar)) return m;
      try {
        const u = await withTimeout(resolveUser(m.discordId), 4000);
        return { ...m, name: m.name || u.name, avatar: m.avatar || u.avatar };
      } catch { return m; }
    }));
    res.json({ ...publicContent, managers, ranks: ranks.map(r => r.name), roster: db.getRoster() });
  } catch (e) {
    console.error('[content]', e);
    res.status(500).json({ error: e.message });
  }
});

// جلب اسم وصورة عضو من الديسكورد بالأيدي (للوحة التحكم)
app.get('/api/admin/discord/:id', requireAdmin, async (req, res) => {
  try { res.json(await resolveUser(req.params.id)); }
  catch (e) { res.status(400).json({ error: e.message }); }
});

app.get('/api/admin/content', requireAdmin, (req, res) => res.json(db.get()));

app.put('/api/admin/content', requireAdmin, (req, res) => {
  const b = req.body;
  if (!b || typeof b !== 'object' || Array.isArray(b)) return res.status(400).json({ error: 'بيانات غير صالحة' });
  const before = db.get();
  const after = db.normalize(JSON.parse(JSON.stringify(b)));
  const changed = Object.keys(SECTION_NAMES).filter(k => JSON.stringify(before[k]) !== JSON.stringify(after[k]));
  db.set(b);
  if (changed.length) {
    const u = req.session.user;
    logEvent('save', u, '📝 تعديل في لوحة التحكم', `<@${u.id}> (${u.name})`,
      [{ name: 'الأقسام اللي تغيّرت', value: changed.map(k => SECTION_NAMES[k]).join('، '), inline: false }]);
  }
  res.json({ ok: true });
});

// بيانات الداتا للوحة التحكم
app.get('/api/admin/users', requireAdmin, (req, res) => res.json(db.getUsers()));
app.get('/api/admin/logs', requireAdmin, (req, res) => res.json(db.getLogs(100)));
app.post('/api/admin/log-test', requireAdmin, async (req, res) => {
  try {
    await sendLog({ title: '✅ رسالة تجربة', description: `اللوق شغّال - أرسلها ${req.session.user.name}` }, true);
    res.json({ ok: true });
  } catch (e) { res.status(400).json({ error: e.message }); }
});

// مزامنة أعضاء الرتب من الديسكورد الآن
app.post('/api/admin/sync', requireAdmin, async (req, res) => {
  try {
    const count = await syncRoster();
    const u = req.session.user;
    logEvent('sync', u, '🔄 مزامنة الرتب', `<@${u.id}> (${u.name})`, [{ name: 'عدد الأعضاء', value: String(count) }]);
    res.json({ count });
  }
  catch (e) { res.status(500).json({ error: e.message }); }
});

// ---------- الملفات ----------
// لوحة التحكم في مجلد private ولا تنفتح إلا للأدمن
app.use('/admin', requireAdmin,
  express.static(path.join(__dirname, 'private'), { index: 'admin.html' }));
app.use(express.static(path.join(__dirname, 'public')));

app.listen(PORT, () => console.log(`[site] http://localhost:${PORT}`));
startBot();

// ===== LOGO-PATCH =====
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
