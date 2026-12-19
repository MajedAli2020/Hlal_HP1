require('dotenv').config();
const crypto = require('crypto');
const path = require('path');
const express = require('express');
const session = require('express-session');
const db = require('./db');
const { startBot, syncRoster, resolveUser } = require('./bot');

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
    const { admins, ranks = [], ...publicContent } = db.get();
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
  const ok = b && typeof b === 'object'
    && b.site && b.hero && b.concept
    && Array.isArray(b.stats) && Array.isArray(b.tasks)
    && Array.isArray(b.managers) && Array.isArray(b.links)
    && Array.isArray(b.admins) && Array.isArray(b.ranks);
  if (!ok) return res.status(400).json({ error: 'بيانات غير مكتملة' });
  db.set(b);
  res.json({ ok: true });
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
app.use(express.static(path.join(__dirname, 'public')));

app.listen(PORT, () => console.log(`[site] http://localhost:${PORT}`));
startBot();
