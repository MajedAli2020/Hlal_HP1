// تشغيل: node intro-patch.js   (من داخل مجلد المشروع)
// يضيف مقدمة متحركة عند دخول الموقع: كود في آخر public/css/style.css ومقطع داخل public/index.html.
// ما يغيّر أي سطر موجود، ويحفظ نسخة .bak، ولو شغّلته مرتين ما يكرر.
const fs = require('fs');
const MARK = 'INTRO-PATCH';
const CSS = `/* ===== INTRO-PATCH: شاشة الدخول ===== */
html.intro-lock { overflow: hidden; }
#intro { position: fixed; inset: 0; z-index: 9999; display: grid; place-items: center; overflow: hidden; cursor: pointer; font-family: 'Tajawal', system-ui, sans-serif; }
#intro .in-bg { position: absolute; inset: 0; z-index: 2; pointer-events: none; background:
  radial-gradient(700px 500px at 50% 45%, rgba(230,180,90,.22), transparent 70%),
  radial-gradient(600px 500px at 10% 90%, rgba(200,16,46,.14), transparent 70%); }
#intro .in-bg::after { content: ""; position: absolute; inset: 0; opacity: .9;
  background: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='90' height='90' viewBox='0 0 80 80'%3E%3Cg fill='none' stroke='%23e6b45a' stroke-opacity='.1' stroke-width='1'%3E%3Cpath d='M40 0L52 28 80 40 52 52 40 80 28 52 0 40 28 28z'/%3E%3Ccircle cx='40' cy='40' r='14'/%3E%3C/g%3E%3C/svg%3E") 0 0 / 90px 90px;
  -webkit-mask: radial-gradient(ellipse at center, #000, transparent 80%); mask: radial-gradient(ellipse at center, #000, transparent 80%); }
#intro .in-door { position: absolute; top: 0; bottom: 0; width: 50.2%; background: #070504; z-index: 1; transition: transform .9s cubic-bezier(.7,0,.2,1); }
#intro .in-door.l { left: 0; }
#intro .in-door.r { right: 0; }
#intro .in-door::before { content: ""; position: absolute; inset: 0; background: inherit; }
#intro .in-center { position: relative; z-index: 4; text-align: center; padding: 20px; transition: opacity .35s, transform .6s; }
#intro .in-logo { position: relative; width: min(260px, 56vw); aspect-ratio: 1; margin: 0 auto 26px; animation: inLogo 1.1s cubic-bezier(.2,.8,.2,1) both; }
#intro .in-logo img { width: 100%; height: 100%; border-radius: 50%; box-shadow: 0 0 90px rgba(230,180,90,.35); }
#intro .in-ring { position: absolute; inset: -14px; border-radius: 50%; background: conic-gradient(#8a5a1c, #ffd27a, #eceaf0, #8a5a1c);
  -webkit-mask: radial-gradient(farthest-side, transparent calc(100% - 3px), #000 calc(100% - 2px)); mask: radial-gradient(farthest-side, transparent calc(100% - 3px), #000 calc(100% - 2px));
  animation: inSpin 6s linear infinite, inFade .8s .2s both; }
#intro .in-cres { position: absolute; top: -6%; inset-inline-start: -6%; width: 25%; aspect-ratio: 1; border-radius: 50%; background: #c8102e;
  -webkit-mask: radial-gradient(circle at 68% 50%, transparent 0 56%, #000 57%); mask: radial-gradient(circle at 68% 50%, transparent 0 56%, #000 57%);
  animation: inCres .9s .7s cubic-bezier(.2,.9,.3,1.3) both; }
#intro .in-name { font-size: clamp(2.2rem, 8vw, 3.6rem); font-weight: 900; line-height: 1.2; margin-bottom: 4px;
  background: linear-gradient(180deg, #ffd27a 20%, #e6b45a 55%, #8a5a1c); -webkit-background-clip: text; background-clip: text; color: transparent;
  animation: inUp .8s .9s both; }
#intro .in-tag { color: #e6b45a; font-size: 1.15rem; animation: inUp .8s 1.2s both; }
#intro .in-bar { width: min(260px, 60vw); height: 3px; margin: 26px auto 0; border-radius: 3px; background: rgba(230,180,90,.18); overflow: hidden; animation: inFade .5s 1s both; }
#intro .in-bar i { display: block; height: 100%; width: 100%; transform-origin: right; background: linear-gradient(90deg, #8a5a1c, #ffd27a); animation: inBar 1.9s 1s cubic-bezier(.4,0,.2,1) both; }
#intro.out .in-center { opacity: 0; transform: scale(1.12); }
#intro.out .in-door.l { transform: translateX(-100%); }
#intro.out .in-door.r { transform: translateX(100%); }
#intro.out .in-bg { opacity: 0; transition: opacity .9s .2s; }
@keyframes inLogo { from { opacity: 0; transform: scale(.55) rotate(-12deg); filter: blur(10px); } to { opacity: 1; transform: none; filter: none; } }
@keyframes inSpin { to { transform: rotate(360deg); } }
@keyframes inFade { from { opacity: 0; } to { opacity: 1; } }
@keyframes inCres { from { opacity: 0; transform: translate(40px, -40px) rotate(-90deg) scale(.3); } to { opacity: 1; transform: none; } }
@keyframes inUp { from { opacity: 0; transform: translateY(22px); letter-spacing: .08em; } to { opacity: 1; transform: none; letter-spacing: 0; } }
@keyframes inBar { from { transform: scaleX(0); } to { transform: scaleX(1); } }
@media (prefers-reduced-motion: reduce) { #intro { display: none; } }
`;
const HTML = `<!-- INTRO-PATCH -->
<div id="intro" aria-hidden="true">
  <div class="in-bg"></div>
  <div class="in-door l"></div><div class="in-door r"></div>
  <div class="in-center">
    <div class="in-logo"><img src="/assets/logo.png" alt=""><span class="in-ring"></span><span class="in-cres"></span></div>
    <h1 class="in-name" id="inName">الهلال الأحمر</h1>
    <p class="in-tag" id="inTag">نسعف .. ننقذ .. نحيا</p>
    <div class="in-bar"><i></i></div>
  </div>
</div>
`;
const JS = `<script>
(function () {
  var el = document.getElementById('intro');
  if (!el) return;
  var seen = false;
  try { seen = !window.INTRO_DEMO && sessionStorage.getItem('introSeen') === '1'; } catch (e) {}
  if (seen) { el.remove(); return; }
  document.documentElement.classList.add('intro-lock');
  try { sessionStorage.setItem('introSeen', '1'); } catch (e) {}
  // الاسم والشعار النصي من لوحة التحكم
  fetch('/api/content').then(function (r) { return r.json(); }).then(function (c) {
    if (c.site && c.site.name) document.getElementById('inName').textContent = c.site.name;
    if (c.site && c.site.tagline) document.getElementById('inTag').textContent = c.site.tagline;
  }).catch(function () {});
  var done = false;
  function finish() {
    if (done) return; done = true;
    el.classList.add('out');
    setTimeout(function () { el.remove(); document.documentElement.classList.remove('intro-lock'); }, 1200);
  }
  el.addEventListener('click', finish);          // اضغط لتخطي المقدمة
  setTimeout(finish, 3200);
})();

</script>`;

const CSS_FILE = 'public/css/style.css', HTML_FILE = 'public/index.html';
for (const f of [CSS_FILE, HTML_FILE]) {
  if (!fs.existsSync(f)) { console.log('✗ ما لقيت', f, '- شغّل السكربت من داخل مجلد المشروع'); process.exit(1); }
}
let css = fs.readFileSync(CSS_FILE, 'utf8'), page = fs.readFileSync(HTML_FILE, 'utf8');
if (css.includes(MARK) || page.includes(MARK)) { console.log('✓ المقدمة مضافة من قبل، تخطيتها'); process.exit(0); }
if (!/<body[^>]*>/.test(page) || !page.includes('</body>')) { console.log('✗ ما قدرت ألقى <body> في index.html'); process.exit(1); }
fs.writeFileSync(CSS_FILE + '.bak', css);
fs.writeFileSync(HTML_FILE + '.bak', page);
fs.writeFileSync(CSS_FILE, css.replace(/\s*$/, '\n') + '\n' + CSS);
page = page.replace(/<body[^>]*>/, m => m + '\n' + HTML);
page = page.replace('</body>', JS + '\n</body>');
fs.writeFileSync(HTML_FILE, page);
console.log('✓ تمت إضافة المقدمة (النسخ القديمة: style.css.bak و index.html.bak)');
