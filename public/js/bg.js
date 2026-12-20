// خلفية متحركة: نجوم تتوهج وخطوط تربطها (كوكبة) + مثلثات نجدية تطفو + هالات ضوء تتحرك. تتفاعل مع المؤشر.
(() => {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const c = document.createElement('canvas');
  c.setAttribute('aria-hidden', 'true');
  c.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;z-index:-1;pointer-events:none';
  document.body.prepend(c);
  const g = c.getContext('2d');
  let W = 0, H = 0, dpr = 1, stars = [], tris = [], t0 = performance.now();
  const mouse = { x: -999, y: -999 };
  const rnd = (a, b) => a + Math.random() * (b - a);

  function size() {
    dpr = Math.min(devicePixelRatio || 1, 2);
    W = innerWidth; H = innerHeight;
    c.width = W * dpr; c.height = H * dpr;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const n = Math.max(34, Math.min(90, Math.round(W * H / 17000)));
    stars = Array.from({ length: n }, () => ({
      x: rnd(0, W), y: rnd(0, H), vx: rnd(-.16, .16), vy: rnd(-.12, .12),
      r: rnd(.7, 1.9), ph: rnd(0, 6.28), sp: rnd(.6, 1.8)
    }));
    tris = Array.from({ length: W < 700 ? 3 : 6 }, () => ({
      x: rnd(0, W), y: rnd(0, H), s: rnd(110, 280), a: rnd(0, 6.28),
      vx: rnd(-.12, .12), vy: rnd(-.1, .1), va: rnd(-.0007, .0007), f: Math.random() < .5
    }));
  }

  function frame(now) {
    const t = (now - t0) / 1000;
    g.clearRect(0, 0, W, H);

    // هالات ضوء دافئة تتحرك ببطء
    const blob = (x, y, r, a) => {
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, `rgba(214,170,110,${a})`); gr.addColorStop(1, 'rgba(214,170,110,0)');
      g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
    };
    blob(W * (.78 + .08 * Math.sin(t * .13)), H * (.18 + .08 * Math.cos(t * .11)), Math.max(W, H) * .5, .16);
    blob(W * (.15 + .07 * Math.cos(t * .1)), H * (.62 + .1 * Math.sin(t * .09)), Math.max(W, H) * .42, .1);

    // مثلثات نجدية طافية
    for (const s of tris) {
      s.x += s.vx; s.y += s.vy; s.a += s.va;
      if (s.x < -s.s) s.x = W + s.s; if (s.x > W + s.s) s.x = -s.s;
      if (s.y < -s.s) s.y = H + s.s; if (s.y > H + s.s) s.y = -s.s;
      g.save(); g.translate(s.x, s.y); g.rotate(s.a); g.beginPath();
      const h = s.s * .87;
      g.moveTo(0, -h / 1.5); g.lineTo(s.s / 2, h / 3); g.lineTo(-s.s / 2, h / 3); g.closePath();
      g.fillStyle = 'rgba(217,164,65,.035)'; g.fill();
      g.strokeStyle = 'rgba(217,164,65,.13)'; g.lineWidth = 1; g.stroke();
      g.restore();
    }

    // نجوم + خطوط الكوكبة
    for (const p of stars) {
      p.x += p.vx; p.y += p.vy;
      const dx = p.x - mouse.x, dy = p.y - mouse.y, d2 = dx * dx + dy * dy;
      if (d2 < 14400) { const d = Math.sqrt(d2) || 1, f = (120 - d) / 120 * .6; p.x += dx / d * f; p.y += dy / d * f; }
      if (p.x < -10) p.x = W + 10; if (p.x > W + 10) p.x = -10;
      if (p.y < -10) p.y = H + 10; if (p.y > H + 10) p.y = -10;
    }
    g.lineWidth = 1;
    for (let i = 0; i < stars.length; i++) {
      const a = stars[i];
      for (let j = i + 1; j < stars.length; j++) {
        const b = stars[j], dx = a.x - b.x, dy = a.y - b.y, d = dx * dx + dy * dy;
        if (d < 16900) {
          g.strokeStyle = `rgba(214,170,110,${(1 - Math.sqrt(d) / 130) * .22})`;
          g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke();
        }
      }
      const mx = a.x - mouse.x, my = a.y - mouse.y, md = mx * mx + my * my;
      if (md < 25600) {
        g.strokeStyle = `rgba(240,196,106,${(1 - Math.sqrt(md) / 160) * .35})`;
        g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(mouse.x, mouse.y); g.stroke();
      }
    }
    for (const p of stars) {
      const tw = .45 + .55 * (.5 + .5 * Math.sin(t * p.sp + p.ph));
      g.fillStyle = `rgba(245,206,130,${tw})`;
      g.beginPath(); g.arc(p.x, p.y, p.r, 0, 6.2832); g.fill();
    }
    if (!reduce) requestAnimationFrame(frame);
  }

  size();
  addEventListener('resize', size);
  addEventListener('pointermove', e => { mouse.x = e.clientX; mouse.y = e.clientY; }, { passive: true });
  addEventListener('pointerleave', () => { mouse.x = mouse.y = -999; });
  requestAnimationFrame(frame);
})();
