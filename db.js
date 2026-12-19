// تخزين المحتوى في ملفات JSON داخل مجلد data
const fs = require('fs');
const path = require('path');

const FILE = path.join(__dirname, 'data', 'content.json');
const ROSTER = path.join(__dirname, 'data', 'roster.json'); // أعضاء الرتب (يكتبه البوت)

function write(file, obj) {
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(obj, null, 2), 'utf8');
  fs.renameSync(tmp, file); // كتابة آمنة حتى ما يتلف الملف
}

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
  return c;
}

const get = () => {
  const txt = fs.readFileSync(FILE, 'utf8');
  try { return normalize(JSON.parse(txt)); }
  catch (e) { throw new Error('ملف data/content.json فاضي أو تالف: ' + e.message); }
};
const set = obj => write(FILE, normalize(obj));

function getRoster() {
  try { return JSON.parse(fs.readFileSync(ROSTER, 'utf8')); } catch { return []; }
}
const setRoster = list => write(ROSTER, list);

module.exports = { get, set, getRoster, setRoster };
