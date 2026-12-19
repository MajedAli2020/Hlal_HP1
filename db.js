// مجلد DATA: يحفظ كل شي (محتوى الموقع، الأعضاء، سجل الدخول، اللوق، النسخ الاحتياطية)
const fs = require('fs');
const path = require('path');

const DIR = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(__dirname, 'DATA');
const OLD_DIR = path.join(__dirname, 'data');
const BACKUPS = path.join(DIR, 'backups');
fs.mkdirSync(BACKUPS, { recursive: true });

// نقل الملفات القديمة من مجلد data مرة وحدة (لو موجودة)
for (const f of ['content.json', 'roster.json']) {
  const dst = path.join(DIR, f), src = path.join(OLD_DIR, f);
  if (!fs.existsSync(dst) && fs.existsSync(src)) fs.copyFileSync(src, dst);
}

const FILE = path.join(DIR, 'content.json');   // نصوص الموقع والإعدادات
const ROSTER = path.join(DIR, 'roster.json');  // أعضاء الرتب (يكتبه البوت)
const USERS = path.join(DIR, 'users.json');    // كل من سجّل دخول بالديسكورد
const LOGS = path.join(DIR, 'logs.json');      // سجل الأحداث

function write(file, obj) {
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(obj, null, 2), 'utf8');
  fs.renameSync(tmp, file); // كتابة آمنة حتى ما يتلف الملف
}
const readJson = (file, def) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return def; } };

const DEFAULT_RANKS = ['طبيب استشاري', 'طبيب نائب', 'طبيب', 'صيدلي استشاري', 'صيدلي أول', 'صيدلي',
  'أخصائي استشاري', 'أخصائي أول', 'أخصائي', 'فني', 'مساعد صحي']; // من الأعلى (1) للأدنى (11)
const DEFAULT_TOP_GROUPS = ['مدير الهلال الأحمر', 'نائب مدير الهلال الأحمر'];

// يكمّل أي قسم ناقص في الملف بقيم افتراضية عشان ما يفشل الحفظ
function normalize(c) {
  c = c && typeof c === 'object' ? c : {};
  c.site = { name: 'الهلال الأحمر', tagline: '', serverName: '', discordInvite: '', ...(c.site || {}) };
  c.hero = { title: '', subtitle: '', btnText: '', btnLink: '', ...(c.hero || {}) };
  c.concept = { title: '', text: '', ...(c.concept || {}) };
  c.cta = { title: '', text: '', btnText: '', btnLink: '', ...(c.cta || {}) };
  for (const k of ['stats', 'tasks', 'managers', 'links', 'admins', 'ranks']) {
    if (!Array.isArray(c[k])) c[k] = [];
  }
  // الخانات العليا (فوق الرتب) بالترتيب اللي تظهر فيه
  c.topGroups = Array.isArray(c.topGroups) ? c.topGroups.map(g => String(g).trim()).filter(Boolean) : [...DEFAULT_TOP_GROUPS];
  // أول مرة: لو الرتب فاضية نعبّيها بالـ 11 رتبة الافتراضية
  if (!c.ranksInit) {
    if (!c.ranks.length) c.ranks = DEFAULT_RANKS.map(name => ({ name, roleId: '' }));
    c.ranksInit = true;
  }
  c.logChannelId = typeof c.logChannelId === 'string' ? c.logChannelId.trim() : '';
  return c;
}

const get = () => {
  if (!fs.existsSync(FILE)) return normalize({});
  const txt = fs.readFileSync(FILE, 'utf8');
  try { return normalize(JSON.parse(txt)); }
  catch (e) { throw new Error('ملف DATA/content.json فاضي أو تالف: ' + e.message); }
};

// نسخة احتياطية قبل كل حفظ (آخر 30 نسخة)
function backup() {
  if (!fs.existsSync(FILE)) return;
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  fs.copyFileSync(FILE, path.join(BACKUPS, `content-${stamp}.json`));
  const old = fs.readdirSync(BACKUPS).filter(f => f.startsWith('content-')).sort();
  old.slice(0, Math.max(0, old.length - 30)).forEach(f => fs.unlinkSync(path.join(BACKUPS, f)));
}
const set = obj => { backup(); write(FILE, normalize(obj)); };

const getRoster = () => readJson(ROSTER, []);
const setRoster = list => write(ROSTER, list);

// ---------- سجل الدخول ----------
function recordLogin(u) {
  const users = readJson(USERS, {});
  const now = new Date().toISOString();
  const prev = users[u.id];
  users[u.id] = {
    id: u.id, name: u.name, avatar: u.avatar || null,
    firstLogin: prev ? prev.firstLogin : now, lastLogin: now, count: (prev ? prev.count : 0) + 1
  };
  write(USERS, users);
  return users[u.id];
}
const getUsers = () => Object.values(readJson(USERS, {})).sort((a, b) => b.lastLogin.localeCompare(a.lastLogin));

// ---------- سجل الأحداث ----------
function addLog(entry) {
  const logs = readJson(LOGS, []);
  logs.unshift({ time: new Date().toISOString(), ...entry });
  write(LOGS, logs.slice(0, 500));
}
const getLogs = (n = 100) => readJson(LOGS, []).slice(0, n);

module.exports = { get, set, normalize, getRoster, setRoster, recordLogin, getUsers, addLog, getLogs };
