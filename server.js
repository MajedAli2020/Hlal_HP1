require('dotenv').config();
const crypto = require('crypto');
const path = require('path');
const express = require('express');
const session = require('express-session');
const FileStore = require('session-file-store')(session);
const helmet = require('helmet');
const { rateLimit } = require('express-rate-limit');
const db = require('./db');
const { startBot, syncRoster } = require('./bot');

const {
  PORT = 3000,
  SESSION_SECRET,
  DISCORD_CLIENT_ID,
  DISCORD_CLIENT_SECRET,
  DISCORD_REDIRECT_URI,
  SITE_URL = 'http://localhost:3000',
  OWNER_IDS = ''
} = process.env;

// السر لازم يكون موجود وقوي، وإلا أي أحد يقدر يزوّر جلسة أدمن
if (!SESSION_SECRET || SESSION_SECRET.length < 32) {
  console.error('[fatal] ضع SESSION_SECRET قوي (32 حرف على الأقل) في ملف .env');
  console.error('        للتوليد: node -e "console.log(require(\'crypto\').randomBytes(32).toString(\'hex\'))"');
  process.exit(1);
}

const isHttps = SITE_URL.startsWith('https://');
const owners = OWNER_IDS.split(',').map(s => s.trim()).filter(Boolean);
const isOwner = id => owners.includes(id);
const isAdmin = id => isOwner(id) || (db.get().admins || []).includes(id);

// أي خطأ غير ملتقط في البوت أو غيره يتسجل بدل ما يطفي الموقع
process.on('unhandledRejection', e => console.error('[unhandledRejection]', e));

const app = express();
app.disable('x-powered-by');
if (isHttps) app.set('trust proxy', 1); // خلف Nginx / Cloudflare / منصة استضافة

// للتشخيص فقط: ضع CSP_OFF=1 في متغيرات البيئة لإيقاف سياسة CSP لو كانت تمنع كود إضافي في الصفحة
const cspOff = process.env.CSP_OFF === '1';

app.use(helmet({
  contentSecurityPolicy: cspOff ? false : {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
      fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
      imgSrc: ["'self'", 'data:', 'https:'],
      mediaSrc: ["'self'", 'data:', 'https:'],
      connectSrc: ["'self'"],
      objectSrc: ["'none'"],
      frameAncestors: ["'none'"],
      formAction: ["'self'"],
      upgradeInsecureRequests: isHttps ? [] : null
    }
  }
}));

app.use(express.json({ limit: '1mb' }));
app.use(session({
  name: 'sid',
  store: new FileStore({
    path: path.join(__dirname, 'sessions'),
    ttl: 7 * 24 * 3600,
    retries: 0,
    logFn: () => {}
  }),
  secret: SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: 'lax', secure: isHttps, maxAge: 7 * 24 * 3600 * 1000 }
}));

// ---------- تحديد معدل الطلبات ----------
const limiter = (windowMs, max) => rateLimit({
  windowMs, max, standardHeaders: true, legacyHeaders: false,
  message: { error: 'طلبات كثيرة، حاول بعد شوي.' }
});
app.use('/auth', limiter(15 * 60 * 1000, 40));
app.use('/api/admin', limiter(15 * 60 * 1000, 200));
app.use('/api', limiter(60 * 1000, 300));

// ---------- حماية لوحة التحكم ----------
function requireAdmin(req, res, next) {
  const u = req.session.user;
  if (!u) {
    return req.originalUrl.startsWith('/api')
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
  if (typeof code !== 'string' || typeof state !== 'string' || state !== req.session.oauthState) {
    return res.status(400).send('طلب غير صالح، حاول تسجيل الدخول من جديد.');
  }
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
      }),
      signal: AbortSignal.timeout(10000)
    });
    const token = await tokenRes.json();
    if (!token.access_token) throw new Error('no token');

    const meRes = await fetch('https://discord.com/api/users/@me', {
      headers: { Authorization: `Bearer ${token.access_token}` },
      signal: AbortSignal.timeout(10000)
    });
    const me = await meRes.json();
    if (!meRes.ok || !me.id) throw new Error('bad user');

    const user = {
      id: String(me.id),
      name: me.global_name || me.username,
      avatar: me.avatar
        ? `https://cdn.discordapp.com/avatars/${me.id}/${me.avatar}.png?size=128`
        : null
    };
    // جلسة جديدة بعد الدخول (تمنع session fixation)
    await new Promise((resolve, reject) => req.session.regenerate(e => (e ? reject(e) : resolve())));
    req.session.user = user;
    await new Promise((resolve, reject) => req.session.save(e => (e ? reject(e) : resolve())));
    res.redirect('/');
  } catch (e) {
    console.error('[auth]', e.message);
    if (!res.headersSent) res.status(500).send('تعذر تسجيل الدخول عبر الديسكورد.');
  }
});

// تسجيل الخروج بـ POST (حتى ما يقدر موقع آخر يطلّعك بدون إذنك)
app.post('/auth/logout', (req, res) => req.session.destroy(() => {
  res.clearCookie('sid');
  res.json({ ok: true });
}));

// ---------- API ----------
app.get('/api/me', (req, res) => {
  const u = req.session.user || null;
  res.json({ user: u, isAdmin: !!u && isAdmin(u.id) });
});

// المحتوى العام: بدون الأدمنز ولا أيديات الديسكورد ولا أيدي الرولات
app.get('/api/content', (req, res) => {
  const { admins, ranks = [], managers = [], ...rest } = db.get();
  res.json({
    ...rest,
    managers: managers.map(({ discordId, ...m }) => m),
    ranks: ranks.map(r => r.name),
    roster: db.getRoster().map(({ id, ...m }) => m)
  });
});

app.get('/api/admin/content', requireAdmin, (req, res) => res.json(db.get()));

// ---------- تنظيف وفحص المحتوى قبل الحفظ ----------
const str = (v, max) => String(v ?? '').trim().slice(0, max);
const url = v => {
  const s = str(v, 500);
  return /^(https?:\/\/|#|\/(?!\/))/.test(s) ? s : '';
};
const httpUrl = v => {
  const s = str(v, 500);
  return /^https?:\/\//.test(s) ? s : '';
};
const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
const list = (v, max, fn) => (Array.isArray(v) ? v.slice(0, max).filter(isObj).map(fn) : null);

function sanitize(b) {
  if (!isObj(b) || !isObj(b.site) || !isObj(b.hero) || !isObj(b.concept)) return null;
  const cta = isObj(b.cta) ? b.cta : {};
  const out = {
    site: {
      name: str(b.site.name, 80), tagline: str(b.site.tagline, 120),
      serverName: str(b.site.serverName, 80), discordInvite: url(b.site.discordInvite)
    },
    hero: {
      title: str(b.hero.title, 120), subtitle: str(b.hero.subtitle, 600),
      btnText: str(b.hero.btnText, 60), btnLink: url(b.hero.btnLink)
    },
    cta: {
      title: str(cta.title, 120), text: str(cta.text, 400),
      btnText: str(cta.btnText, 60), btnLink: url(cta.btnLink)
    },
    concept: { title: str(b.concept.title, 120), text: str(b.concept.text, 4000) },
    stats: list(b.stats, 12, s => ({ value: str(s.value, 20), label: str(s.label, 80) })),
    tasks: list(b.tasks, 30, t => ({ icon: str(t.icon, 8), title: str(t.title, 80), desc: str(t.desc, 400) })),
    managers: list(b.managers, 50, m => ({
      name: str(m.name, 80), rank: str(m.rank, 80),
      discordId: str(m.discordId, 25).replace(/\D/g, ''), avatar: httpUrl(m.avatar)
    })),
    links: list(b.links, 20, l => ({ label: str(l.label, 60), url: url(l.url) })),
    ranks: list(b.ranks, 40, r => ({ name: str(r.name, 60), roleId: str(r.roleId, 25).replace(/\D/g, '') })),
    admins: Array.isArray(b.admins)
      ? [...new Set(b.admins.map(a => str(a, 25).replace(/\D/g, '')).filter(Boolean))].slice(0, 100)
      : null
  };
  const ok = out.stats && out.tasks && out.managers && out.links && out.ranks && out.admins;
  return ok ? out : null;
}

app.put('/api/admin/content', requireAdmin, (req, res) => {
  const clean = sanitize(req.body);
  if (!clean) return res.status(400).json({ error: 'بيانات غير مكتملة' });
  // تعديل قائمة الأدمنز للمالكين فقط (المذكورين في OWNER_IDS)
  if (!isOwner(req.session.user.id)) clean.admins = db.get().admins || [];
  db.set(clean);
  res.json({ ok: true });
});

// مزامنة فورية لأعضاء الرتب من الديسكورد
app.post('/api/admin/sync', requireAdmin, async (req, res) => {
  try { res.json({ count: await syncRoster() }); }
  catch (e) { res.status(500).json({ error: e.message }); }
});

// ---------- الملفات ----------
// لوحة التحكم في مجلد private ولا تنفتح إلا للأدمن
app.use('/admin', requireAdmin,
  express.static(path.join(__dirname, 'private'), { index: 'admin.html' }));
app.use(express.static(path.join(__dirname, 'public')));

// معالج أخطاء (مثلاً JSON غير صالح)
app.use((err, req, res, next) => {
  if (err.type === 'entity.parse.failed' || err.type === 'entity.too.large') {
    return res.status(400).json({ error: 'بيانات غير صالحة' });
  }
  console.error('[server]', err);
  res.status(500).json({ error: 'خطأ في السيرفر' });
});

app.listen(PORT, () => console.log(`[site] http://localhost:${PORT}`));
startBot();
