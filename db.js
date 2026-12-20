// تخزين المحتوى في ملفات JSON داخل مجلد data
const fs = require('fs');
const path = require('path');

const FILE = path.join(__dirname, 'data', 'content.json');
const ROSTER = path.join(__dirname, 'data', 'roster.json'); // أعضاء الرتب (يكتبه البوت)

const PROFILES = path.join(__dirname, 'data', 'profiles.json'); // اسم وصورة الأعضاء من الديسكورد (يكتبه البوت)
const UPLOADS = path.join(__dirname, 'data', 'uploads');
fs.mkdirSync(UPLOADS, { recursive: true });

function write(file, obj) {
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(obj, null, 2), 'utf8');
  fs.renameSync(tmp, file); // كتابة آمنة حتى ما يتلف الملف
}

const get = () => JSON.parse(fs.readFileSync(FILE, 'utf8'));
const set = obj => write(FILE, obj);

function getRoster() {
  try { return JSON.parse(fs.readFileSync(ROSTER, 'utf8')); } catch { return []; }
}
const setRoster = list => write(ROSTER, list);

function getProfiles() {
  try { return JSON.parse(fs.readFileSync(PROFILES, 'utf8')); } catch { return {}; }
}
const setProfiles = obj => write(PROFILES, obj);

module.exports = { get, set, getRoster, setRoster, getProfiles, setProfiles, UPLOADS };
