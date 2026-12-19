// تخزين المحتوى في ملف JSON داخل مجلد data
const fs = require('fs');
const path = require('path');

const FILE = path.join(__dirname, 'data', 'content.json');

function get() {
  return JSON.parse(fs.readFileSync(FILE, 'utf8'));
}

function set(obj) {
  const tmp = FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(obj, null, 2), 'utf8');
  fs.renameSync(tmp, FILE); // كتابة آمنة حتى ما يتلف الملف
}

module.exports = { get, set };
