/* Spidey Tab Overlay — injects the original glossy-black spider + draggable mini-dock onto any webpage tab */
(() => {
  const ROOT_ID = '__spidey_overlay_root__';
  const existing = document.getElementById(ROOT_ID);
  if (existing && typeof existing.__spideyDestroy === 'function') {
    existing.__spideyDestroy();
    return;
  }

  // ---------- Original Spider (exact silhouette & 2-bone IK from src/spider/Spider.ts) ----------
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
  const DEG = Math.PI / 180;
  const DEFS = [
    { hf: 0.12, hs: 0.13, rf: 0.6, rs: 0.72, pole: 18 },
    { hf: 0.05, hs: 0.17, rf: 0.2, rs: 0.98, pole: 58 },
    { hf: -0.03, hs: 0.17, rf: -0.2, rs: 0.98, pole: 124 },
    { hf: -0.1, hs: 0.13, rf: -0.56, rs: 0.76, pole: 166 },
  ];

  class Spider {
    constructor(lh, x, y) {
      this.x = x; this.y = y; this.vx = 0; this.vy = 0;
      this.heading = -Math.PI / 2; this.speed = 0;
      this.sx = 0; this.sy = 0; this.hasSmooth = false;
      this.anchorX = x; this.legs = []; this.lastGroup = 1; this.sinceStop = 99;
      this.L = lh * 0.85; this.R = 3.5 * this.L; this.thigh = 0.7 * this.R; this.shin = 0.66 * this.R;
      for (const side of [-1, 1]) DEFS.forEach((def, idx) => {
        this.legs.push({ def, side, idx, group: (idx + (side > 0 ? 1 : 0)) % 2, hx: 0, hy: 0, fx: 0, fy: 0, kx: 0, ky: 0, stepping: false, t: 0, dur: 0.1, sx: 0, sy: 0, jx: 0, jy: 0, lift: 0 });
      });
      this.placeHips();
      for (const g of this.legs) { const r = this.rest(g); g.fx = r[0]; g.fy = r[1]; }
      this.solve();
    }
    update(dtIn, target, speedSetting) {
      const dt = Math.max(dtIn, 1e-4);
      const s = clamp(speedSetting, 0, 1);
      if (target) {
        if (!this.hasSmooth) { this.sx = this.x; this.sy = this.y; this.hasSmooth = true; }
        const a = 1 - Math.exp(-dt / lerp(0.12, 0.035, s));
        this.sx += (target.x - this.sx) * a; this.sy += (target.y - this.sy) * a;
        const w = lerp(3.2, 11, s);
        const n = Math.max(1, Math.ceil(dt / (1 / 120)));
        const h = dt / n;
        for (let i = 0; i < n; i++) {
          this.vx += (w * w * (this.sx - this.x) - 2 * w * this.vx) * h;
          this.vy += (w * w * (this.sy - this.y) - 2 * w * this.vy) * h;
          this.x += this.vx * h; this.y += this.vy * h;
        }
        const sp = Math.hypot(this.vx, this.vy), max = lerp(380, 1300, s);
        if (sp > max) { this.vx *= max / sp; this.vy *= max / sp; }
        if (Math.hypot(this.sx - this.x, this.sy - this.y) < 0.75 && sp < 6) { this.vx = this.vy = 0; }
      } else {
        this.hasSmooth = false;
        const k = Math.exp(-9 * dt);
        this.vx *= k; this.vy *= k;
        if (Math.hypot(this.vx, this.vy) < 4) this.vx = this.vy = 0;
        this.x += this.vx * dt; this.y += this.vy * dt;
      }
      this.speed = Math.hypot(this.vx, this.vy);
      if (this.speed > 25) {
        const want = Math.atan2(this.vy, this.vx);
        let d = want - this.heading;
        d = Math.atan2(Math.sin(d), Math.cos(d));
        this.heading += d * (1 - Math.exp(-lerp(5, 13, clamp(this.speed / 420, 0, 1)) * dt));
      }
      this.anchorX += (this.x - this.anchorX) * (1 - Math.exp(-dt / 0.3));
      if (this.speed > 8) this.sinceStop = 0; else this.sinceStop += dt;
      this.placeHips(); this.gait(dt); this.solve();
    }
    placeHips() {
      const c = Math.cos(this.heading), s = Math.sin(this.heading), L = this.L;
      for (const g of this.legs) {
        const f = g.def.hf * L, r = g.def.hs * L * g.side;
        g.hx = this.x + c * f - s * r; g.hy = this.y + s * f + c * r;
      }
    }
    rest(g) {
      const c = Math.cos(this.heading), s = Math.sin(this.heading), R = this.R;
      const f = g.def.rf * R, r = g.def.rs * R * g.side;
      return [this.x + c * f - s * r, this.y + s * f + c * r];
    }
    baseDur() { return lerp(0.17, 0.062, Math.pow(clamp(this.speed / 800, 0, 1), 0.7)); }
    target(g, dur, jitter) {
      const R = this.R, reach = this.thigh + this.shin;
      const r = this.rest(g);
      let lx = this.vx * (dur * 0.6 + 0.05), ly = this.vy * (dur * 0.6 + 0.05);
      const ll = Math.hypot(lx, ly), cap = 0.45 * R;
      if (ll > cap) { lx *= cap / ll; ly *= cap / ll; }
      let tx = r[0] + lx + (jitter ? g.jx : 0), ty = r[1] + ly + (jitter ? g.jy : 0);
      const dx = tx - g.hx, dy = ty - g.hy, d = Math.hypot(dx, dy), max = 0.9 * reach;
      if (d > max) { tx = g.hx + (dx * max) / d; ty = g.hy + (dy * max) / d; }
      return [tx, ty];
    }
    startStep(g) {
      g.stepping = true; g.t = 0; g.sx = g.fx; g.sy = g.fy;
      g.dur = this.baseDur() * (0.9 + 0.2 * Math.random());
      g.jx = (Math.random() * 2 - 1) * 0.05 * this.R;
      g.jy = (Math.random() * 2 - 1) * 0.05 * this.R;
    }
    gait(dt) {
      const R = this.R, reach = this.thigh + this.shin;
      let any = false;
      for (const g of this.legs) {
        if (!g.stepping) continue;
        g.t += dt / g.dur;
        const tg = this.target(g, g.dur, true);
        if (g.t >= 1) { g.fx = tg[0]; g.fy = tg[1]; g.stepping = false; g.lift = 0; continue; }
        any = true;
        const e = ease(g.t), arc = Math.sin(Math.PI * g.t);
        let px = lerp(g.sx, tg[0], e), py = lerp(g.sy, tg[1], e);
        const ox = px - g.hx, oy = py - g.hy, ol = Math.hypot(ox, oy) || 1;
        px += (ox / ol) * arc * 0.09 * R; py += (oy / ol) * arc * 0.09 * R - arc * 0.05 * R;
        g.fx = px; g.fy = py; g.lift = arc;
      }
      if (!any) {
        const moving = this.speed > 8;
        const thr = (moving ? 0.3 : this.sinceStop < 0.9 ? 0.1 : 0.3) * R;
        const bd = this.baseDur();
        const need = [0, 0];
        for (const g of this.legs) {
          const t = this.target(g, bd, false);
          need[g.group] = Math.max(need[g.group], Math.hypot(t[0] - g.fx, t[1] - g.fy) / thr);
        }
        const other = 1 - this.lastGroup;
        let start = -1;
        if (need[other] >= 1) start = other; else if (need[this.lastGroup] >= 1.15) start = this.lastGroup;
        if (start >= 0) {
          for (const g of this.legs) {
            if (g.group !== start) continue;
            const t = this.target(g, bd, false);
            if (Math.hypot(t[0] - g.fx, t[1] - g.fy) < 0.3 * thr) continue;
            this.startStep(g);
          }
          this.lastGroup = start;
        }
      }
      for (const g of this.legs)
        if (!g.stepping && Math.hypot(g.fx - g.hx, g.fy - g.hy) > 0.985 * reach) this.startStep(g);
    }
    solve() {
      const a = this.thigh, b = this.shin;
      for (const g of this.legs) {
        const dx = g.fx - g.hx, dy = g.fy - g.hy;
        const d = clamp(Math.hypot(dx, dy), Math.abs(a - b) + 1e-3, (a + b) * 0.9995);
        const base = Math.atan2(dy, dx);
        const A = Math.acos(clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1));
        const pole = this.heading + g.side * g.def.pole * DEG;
        const px = Math.cos(pole), py = Math.sin(pole);
        const k1x = Math.cos(base + A) * a, k1y = Math.sin(base + A) * a;
        const k2x = Math.cos(base - A) * a, k2y = Math.sin(base - A) * a;
        const pick1 = k1x * px + k1y * py >= k2x * px + k2y * py;
        g.kx = g.hx + (pick1 ? k1x : k2x); g.ky = g.hy + (pick1 ? k1y : k2y);
      }
    }
    draw(ctx) {
      const L = this.L, c = Math.cos(this.heading), s = Math.sin(this.heading);
      const at = (f, sd) => [this.x + c * f * L - s * sd * L, this.y + s * f * L + c * sd * L];
      ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      const ab = at(-0.86, 0);
      ctx.strokeStyle = 'rgba(24, 22, 20, 0.55)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(this.anchorX, 0); ctx.quadraticCurveTo(this.anchorX, ab[1] * 0.6, ab[0], ab[1]); ctx.stroke();
      ctx.strokeStyle = 'rgba(32, 178, 170, 0.36)'; ctx.beginPath();
      for (const g of this.legs) { ctx.moveTo(this.x, this.y); ctx.lineTo(g.kx, g.ky); }
      for (let i = 0; i < 8; i += 4) for (let k = 0; k < 3; k++) { const p = this.legs[i + k], q = this.legs[i + k + 1]; ctx.moveTo(p.kx, p.ky); ctx.lineTo(q.kx, q.ky); }
      ctx.stroke();
      ctx.strokeStyle = '#5b5b5b'; ctx.lineWidth = 1.5; ctx.beginPath();
      for (const g of this.legs) { ctx.moveTo(g.hx, g.hy); ctx.lineTo(g.kx, g.ky); ctx.lineTo(g.fx, g.fy); }
      ctx.stroke();
      ctx.fillStyle = '#606060'; ctx.beginPath();
      for (const g of this.legs) { ctx.moveTo(g.kx + 2, g.ky); ctx.arc(g.kx, g.ky, 2, 0, Math.PI * 2); const r = 2 + 0.6 * g.lift; ctx.moveTo(g.fx + r, g.fy); ctx.arc(g.fx, g.fy, r, 0, Math.PI * 2); }
      ctx.fill();
      ctx.strokeStyle = '#1c1c1c'; ctx.lineWidth = 1.6;
      for (const sd of [-1, 1]) { ctx.beginPath(); const p0 = at(0.4, 0.08 * sd), p1 = at(0.56, 0.15 * sd), p2 = at(0.68, 0.12 * sd); ctx.moveTo(p0[0], p0[1]); ctx.lineTo(p1[0], p1[1]); ctx.lineTo(p2[0], p2[1]); ctx.stroke(); }
      const grad = ctx.createLinearGradient(0, ab[1] - 0.95 * L, 0, ab[1] + 0.95 * L);
      grad.addColorStop(0, '#2a2a2c'); grad.addColorStop(0.5, '#0e0e0f'); grad.addColorStop(1, '#050505');
      ctx.fillStyle = grad; ctx.beginPath(); ctx.ellipse(ab[0], ab[1], 0.95 * L, 0.4 * L, this.heading, 0, Math.PI * 2); ctx.fill();
      const hd = at(0.16, 0);
      ctx.fillStyle = '#141415'; ctx.beginPath(); ctx.ellipse(hd[0], hd[1], 0.3 * L, 0.26 * L, this.heading, 0, Math.PI * 2); ctx.fill();
      ctx.save(); ctx.beginPath(); ctx.ellipse(ab[0], ab[1], 0.95 * L, 0.4 * L, this.heading, 0, Math.PI * 2); ctx.clip();
      const hx = ab[0] - 0.35 * L, hy = ab[1] - 0.2 * L;
      const hg = ctx.createRadialGradient(hx, hy, 0, hx, hy, 0.75 * L);
      hg.addColorStop(0, 'rgba(255,255,255,0.42)'); hg.addColorStop(0.35, 'rgba(255,255,255,0.12)'); hg.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = hg; ctx.fillRect(ab[0] - L * 1.2, ab[1] - L * 1.2, L * 2.4, L * 2.4);
      ctx.restore(); ctx.restore();
    }
  }

  // ---------- Host & Shadow DOM ----------
  const host = document.createElement('div');
  host.id = ROOT_ID;
  host.style.cssText = 'position:fixed;inset:0;z-index:2147483647;pointer-events:none;';
  const shadow = host.attachShadow({ mode: 'open' });

  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;';
  shadow.appendChild(canvas);

  const COLORS = {
    pink: '#ff6996',
    cyan: '#5ce1d6',
    yellow: '#ffd21f',
    orange: '#f47a49',
  };
  const COLOR_KEYS = Object.keys(COLORS);

  const style = document.createElement('style');
  style.textContent = `
    .dock {
      position: fixed; right: 18px; bottom: 18px; pointer-events: auto;
      background: #fffaf0; color: #171311;
      border: 2.5px solid #171311; border-radius: 14px;
      box-shadow: 4px 4px 0 #171311;
      font: 700 12px/1.2 ui-monospace, 'Cascadia Mono', Menlo, Consolas, monospace;
      user-select: none; overflow: hidden;
    }
    .row { display: flex; flex-wrap: wrap; align-items: center; gap: 7px; padding: 7px 10px; cursor: grab; }
    .row:active { cursor: grabbing; }
    .brand { display: inline-flex; align-items: center; gap: 6px; padding-right: 7px; border-right: 2px solid rgba(23,19,17,0.2); font-weight: 900; text-transform: uppercase; }
    .dot-brand { width: 9px; height: 9px; border-radius: 999px; background: #c21f1d; }
    .swatch { width: 17px; height: 17px; border-radius: 999px; border: 2px solid #14110f; cursor: pointer; padding: 0; }
    .swatch.on { box-shadow: 0 0 0 2px #fffaf0, 0 0 0 4px #14110f; }
    .btn { background: #fffaf0; color: #171311; border: 2px solid #171311; border-radius: 7px; padding: 3px 8px; font: 800 11px ui-monospace, monospace; cursor: pointer; box-shadow: 1.5px 1.5px 0 #171311; }
    .btn:hover { background: #ffd21f; }
    .btn.on { background: #c21f1d; color: #fffaf0; }
    .spd { display: inline-flex; align-items: center; gap: 4px; }
    .spd input { width: 52px; accent-color: #c21f1d; cursor: pointer; }
    .pill { display: none; padding: 6px 12px; background: #14110f; color: #fffaf0; font: 900 12px ui-monospace, monospace; border: 0; cursor: pointer; align-items: center; gap: 7px; }
    .pill .y { width: 9px; height: 9px; border-radius: 999px; background: #ffd21f; }
    .dock.min .row { display: none; }
    .dock.min .pill { display: inline-flex; }
  `;
  shadow.appendChild(style);

  const dock = document.createElement('div');
  dock.className = 'dock';
  dock.innerHTML = `
    <div class="row" id="row">
      <span class="brand"><span class="dot-brand"></span>Spidey</span>
      <button class="swatch on" data-m="mix" title="Mix all" style="background:conic-gradient(#5ce1d6,#ff6996,#ffd21f,#f47a49)"></button>
      <button class="swatch" data-m="pink" title="Pink" style="background:#ff6996"></button>
      <button class="swatch" data-m="cyan" title="Cyan" style="background:#5ce1d6"></button>
      <button class="swatch" data-m="yellow" title="Yellow" style="background:#ffd21f"></button>
      <button class="swatch" data-m="orange" title="Orange" style="background:#f47a49"></button>
      <label class="spd" title="Speed">Spd<input id="spd" type="range" min="10" max="100" value="56"></label>
      <button class="btn" id="pause">Pause</button>
      <button class="btn" id="undo" title="Undo last mark">Undo</button>
      <button class="btn" id="clear" title="Clear all marks">Clear</button>
      <button class="btn" id="min" title="Collapse">–</button>
      <button class="btn on" id="close" title="Remove spider">✕</button>
    </div>
    <button class="pill" id="expand"><span class="y"></span>Spidey +</button>
  `;
  shadow.appendChild(dock);
  document.documentElement.appendChild(host);

  // ---------- Highlight history using CSS Highlights API / safe range wrap ----------
  let marker = 'mix';
  let speed = 0.56;
  let paused = false;
  let mouse = null;
  let lastMarkAt = 0;
  let lastText = null;
  const marked = []; // { el, bg, color }

  function pickColor() {
    if (marker !== 'mix') return COLORS[marker];
    return COLORS[COLOR_KEYS[Math.floor(Math.random() * COLOR_KEYS.length)]];
  }

  function highlightAt(x, y, now) {
    if (now - lastMarkAt < 170) return;
    if (!document.caretRangeFromPoint && !document.caretPositionFromPoint) return;
    let node = null, offset = 0;
    if (document.caretRangeFromPoint) {
      const r = document.caretRangeFromPoint(x, y);
      if (!r) return;
      node = r.startContainer; offset = r.startOffset;
    } else {
      const p = document.caretPositionFromPoint(x, y);
      if (!p) return;
      node = p.offsetNode; offset = p.offset;
    }
    if (!node || node.nodeType !== 3 || !node.parentElement) return;
    const parent = node.parentElement;
    if (host.contains(parent) || parent.closest('script,style,input,textarea,select,button,.pdfpage,.w,[contenteditable="true"],[data-spidey-mark]')) return;
    if (getComputedStyle(parent).color === 'rgba(0, 0, 0, 0)') return;
    const txt = node.nodeValue || '';
    if (offset >= txt.length) return;
    let s = offset, e = offset;
    while (s > 0 && /\S/.test(txt[s - 1])) s--;
    while (e < txt.length && /\S/.test(txt[e])) e++;
    if (e - s < 2 || e - s > 40) return;
    const key = txt.slice(s, e) + ':' + s;
    if (key === lastText) return;
    lastText = key; lastMarkAt = now;
    try {
      const range = document.createRange();
      range.setStart(node, s); range.setEnd(node, e);
      const span = document.createElement('mark');
      span.dataset.spideyMark = '1';
      span.style.cssText = `background:${pickColor()};color:#14110f;border-radius:3px;padding:0 1px;`;
      range.surroundContents(span);
      marked.push(span);
    } catch { /* ignore cross-node ranges */ }
  }

  function unwrap(span) {
    if (!span || !span.parentNode) return;
    const p = span.parentNode;
    while (span.firstChild) p.insertBefore(span.firstChild, span);
    p.removeChild(span);
    p.normalize();
  }

  // ---------- Canvas sizing & animation ----------
  const ctx = canvas.getContext('2d');
  let vw = window.innerWidth, vh = window.innerHeight;
  function resize() {
    const dpr = window.devicePixelRatio || 1;
    vw = window.innerWidth; vh = window.innerHeight;
    canvas.width = Math.round(vw * dpr);
    canvas.height = Math.round(vh * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  resize();
  const spider = new Spider(20, vw * 0.5, vh * 0.35);

  const onMove = (e) => { mouse = { x: e.clientX, y: e.clientY }; };
  const onLeave = () => { mouse = null; };
  const onKey = (e) => {
    const t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
    if (e.key === ' ') { e.preventDefault(); paused = !paused; pauseBtn.textContent = paused ? 'Resume' : 'Pause'; }
    else if (e.key === 'Escape') destroy();
  };
  window.addEventListener('resize', resize);
  window.addEventListener('mousemove', onMove, { passive: true });
  window.addEventListener('mouseleave', onLeave);
  window.addEventListener('keydown', onKey);

  // ---------- Dock controls ----------
  const pauseBtn = shadow.getElementById('pause');
  shadow.querySelectorAll('.swatch').forEach((b) => b.addEventListener('click', () => {
    marker = b.dataset.m;
    shadow.querySelectorAll('.swatch').forEach((x) => x.classList.toggle('on', x === b));
  }));
  shadow.getElementById('spd').addEventListener('input', (e) => { speed = Number(e.target.value) / 100; });
  pauseBtn.addEventListener('click', () => { paused = !paused; pauseBtn.textContent = paused ? 'Resume' : 'Pause'; });
  shadow.getElementById('undo').addEventListener('click', () => unwrap(marked.pop()));
  shadow.getElementById('clear').addEventListener('click', () => { while (marked.length) unwrap(marked.pop()); });
  shadow.getElementById('min').addEventListener('click', () => dock.classList.add('min'));
  shadow.getElementById('expand').addEventListener('click', () => dock.classList.remove('min'));
  shadow.getElementById('close').addEventListener('click', destroy);

  // Dragging
  let drag = null;
  shadow.getElementById('row').addEventListener('pointerdown', (e) => {
    if (e.target.closest('button,input')) return;
    const r = dock.getBoundingClientRect();
    drag = { x: e.clientX - r.left, y: e.clientY - r.top };
    e.currentTarget.setPointerCapture(e.pointerId);
  });
  shadow.getElementById('row').addEventListener('pointermove', (e) => {
    if (!drag) return;
    dock.style.left = clamp(e.clientX - drag.x, 8, vw - dock.offsetWidth - 8) + 'px';
    dock.style.top = clamp(e.clientY - drag.y, 8, vh - dock.offsetHeight - 8) + 'px';
    dock.style.right = 'auto'; dock.style.bottom = 'auto';
  });
  shadow.getElementById('row').addEventListener('pointerup', () => { drag = null; });

  let raf = 0, last = performance.now(), dead = false;
  window.dispatchEvent(new CustomEvent('spidey:overlay', { detail: { active: true } }));
  function frame(now) {
    if (dead) return;
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (!paused) {
      spider.update(dt, mouse, speed);
      if (spider.speed > 18) highlightAt(spider.x, spider.y, now);
    }
    ctx.clearRect(0, 0, vw, vh);
    spider.draw(ctx);
  }
  raf = requestAnimationFrame(frame);

  function destroy() {
    dead = true;
    cancelAnimationFrame(raf);
    window.removeEventListener('resize', resize);
    window.removeEventListener('mousemove', onMove);
    window.removeEventListener('mouseleave', onLeave);
    window.removeEventListener('keydown', onKey);
    while (marked.length) unwrap(marked.pop());
    host.remove();
    window.dispatchEvent(new CustomEvent('spidey:overlay', { detail: { active: false } }));
  }
  host.__spideyDestroy = destroy;
})();
