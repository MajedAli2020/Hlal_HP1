// تخزين المحتوى في ملفات JSON داخل مجلد data (مع كاش في الذاكرة لتخفيف القراءة من القرص)
const fs = require('fs');
const path = require('path');

const FILE = path.join(__dirname, 'data', 'content.json');
const ROSTER = path.join(__dirname, 'data', 'roster.json'); // أعضاء الرتب (يكتبه البوت)

let contentCache = null;
let rosterCache = null;

function write(file, obj) {
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(obj, null, 2), 'utf8');
  fs.renameSync(tmp, file); // كتابة آمنة حتى ما يتلف الملف
}

function get() {
  if (!contentCache) contentCache = JSON.parse(fs.readFileSync(FILE, 'utf8'));
  return contentCache;
}
function set(obj) {
  write(FILE, obj);
  contentCache = obj;
}

function getRoster() {
  if (!rosterCache) {
    try { rosterCache = JSON.parse(fs.readFileSync(ROSTER, 'utf8')); } catch { rosterCache = []; }
  }
  return rosterCache;
}
function setRoster(list) {
  write(ROSTER, list);
  rosterCache = list;
}

module.exports = { get, set, getRoster, setRoster };
