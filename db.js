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

const get = () => {
  const txt = fs.readFileSync(FILE, 'utf8');
  try { return JSON.parse(txt); }
  catch (e) { throw new Error('ملف data/content.json فاضي أو تالف: ' + e.message); }
};
const set = obj => write(FILE, obj);

function getRoster() {
  try { return JSON.parse(fs.readFileSync(ROSTER, 'utf8')); } catch { return []; }
}
const setRoster = list => write(ROSTER, list);

module.exports = { get, set, getRoster, setRoster };
