if (window.top !== window.self) { document.documentElement.innerHTML = ''; try { window.top.location = window.self.location.href; } catch {} throw new Error('framed'); }

// Real Code 39 barcode for the tracking number
(function () {
  const T = { '0':'nnnwwnwnn','1':'wnnwnnnnw','2':'nnwwnnnnw','3':'wnwwnnnnn','4':'nnnwwnnnw','5':'wnnwwnnnn','6':'nnwwwnnnn','7':'nnnwnnwnw','8':'wnnwnnwnn','9':'nnwwnnwnn','P':'nnwnwnnwn','-':'nwnnnnwnw','*':'nwnnwnwnn' };
  const seq = '*PP-100001*'.split('').map(c => T[c]);
  const units = seq.reduce((s, p) => s + [...p].reduce((a, e) => a + (e === 'w' ? 3 : 1), 0) + 1, 0);
  const u = 300 / units; let x = 0, out = '';
  seq.forEach(p => { [...p].forEach((e, i) => { const w = (e === 'w' ? 3 : 1) * u; if (i % 2 === 0) out += `<rect x="${x.toFixed(2)}" y="0" width="${w.toFixed(2)}" height="64"/>`; x += w; }); x += u; });
  document.getElementById('barcode').innerHTML = out;
})();

// QR on the label opens the live tracking page
try {
  const q = qrcode(0, 'M'); q.addData(new URL('dashboard.html', location.href).toString()); q.make();
  document.getElementById('qr').innerHTML = q.createSvgTag({ scalable: true, margin: 0 });
} catch {}


// The one moment: drop the parcel
const label = document.getElementById('label'), under = document.getElementById('under');
let dropped = false;
const note = document.getElementById('note');
function drop(g) {
  if (dropped) return; dropped = true;
  label.classList.add('falling', 'dropped');
  document.getElementById('indText').textContent = 'Impact indicator triggered.';
  setTimeout(() => {
    label.classList.remove('falling');
    document.getElementById('noteG').textContent = g.toFixed(1);
    under.innerHTML = '<button class="btn" id="again">Pack another parcel</button>';
    document.getElementById('again').onclick = reset;
    if (typeof note.showModal === 'function' && !note.open) note.showModal();
    else note.setAttribute('open', '');
  }, 950);
}
function reset() {
  if (note.open) note.close();
  dropped = false; label.classList.remove('dropped');
  document.getElementById('indText').textContent = 'Impact indicator. Turns red if this parcel is hit hard enough to pay out.';
  under.innerHTML = `<button class="btn solid" id="drop">Drop the parcel</button><p id="shakeHint" ${shakeOn ? '' : 'hidden'}>Or give your phone a hard shake.</p>`;
  document.getElementById('drop').onclick = () => drop(3.4);
}
document.getElementById('noteAgain').onclick = reset;
document.getElementById('noteClose').onclick = () => note.close();
// click on the dimmed backdrop closes it
note.addEventListener('click', e => { if (e.target === note) note.close(); });
document.getElementById('drop').onclick = () => drop(3.4);

// On phones, a real shake drops it too (Android Chrome needs no permission prompt)
let shakeOn = false;
if (window.isSecureContext && 'DeviceMotionEvent' in window && typeof DeviceMotionEvent.requestPermission !== 'function') {
  window.addEventListener('devicemotion', e => {
    const a = e.accelerationIncludingGravity; if (!a || a.x == null) return;
    if (!shakeOn) { shakeOn = true; const h = document.getElementById('shakeHint'); if (h) h.hidden = false; }
    const g = Math.hypot(a.x, a.y, a.z) / 9.81;
    if (g > 2.6) drop(g);
  });
}

// ---------- parallax: layers drift by depth with the mouse (desktop), tilt (phones) and scroll ----------
(function () {
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  const wrap = document.querySelector('.hero-wrap'), lift = document.getElementById('lift'), label = document.getElementById('label');
  const layers = [...document.querySelectorAll('.hero-wrap [data-depth]')].map(el => ({ el, d: +el.dataset.depth, k: +(el.dataset.scroll || 0) }));
  const clamp = v => Math.max(-1, Math.min(1, v));
  let tx = 0, ty = 0, px = 0, py = 0, running = false;

  window.addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse') return;
    tx = clamp((e.clientX / window.innerWidth - 0.5) * 2); ty = clamp((e.clientY / window.innerHeight - 0.5) * 2); kick();
  }, { passive: true });
  window.addEventListener('deviceorientation', e => {
    if (e.gamma == null) return;
    tx = clamp(e.gamma / 25); ty = clamp((e.beta - 45) / 25); kick();
  }, { passive: true });
  window.addEventListener('scroll', kick, { passive: true });

  function kick() { if (!running && !reduce.matches) { running = true; requestAnimationFrame(frame); } }
  function frame() {
    px += (tx - px) * 0.08; py += (ty - py) * 0.08;
    const sy = window.scrollY;
    if (sy < wrap.offsetHeight + 200) {
      for (const { el, d, k } of layers) {
        el.style.transform = `translate3d(${(-px * d * 24).toFixed(2)}px, ${(-py * d * 18 + sy * k).toFixed(2)}px, 0)`;
      }
      // the label's shadow falls away from the "light", selling the lift
      label.style.setProperty('--sx', (px * 14).toFixed(2));
      label.style.setProperty('--sy', (py * 10).toFixed(2));
    }
    if (Math.abs(tx - px) > 0.002 || Math.abs(ty - py) > 0.002) requestAnimationFrame(frame); else running = false;
  }
  reduce.addEventListener?.('change', () => { if (reduce.matches) layers.forEach(({ el }) => el.style.transform = ''); });
})();

// ---------- scroll parallax for the receipts and the last section's cards ----------
(function () {
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  const items = [...document.querySelectorAll('[data-px]')].map(el => ({ el, k: +el.dataset.px, y: 0 }));
  let queued = false;
  function frame() {
    queued = false;
    const vh = window.innerHeight, small = window.innerWidth < 900;
    for (const it of items) {
      const r = it.el.getBoundingClientRect();
      const centre = r.top + r.height / 2 - it.y;           // position without our own offset
      const d = centre - vh / 2;
      if (centre < -vh || centre > vh * 2) continue;        // off screen: skip
      const isStop = it.el.classList.contains('stop');
      let y = reduce.matches || (small && isStop) ? 0 : -d * it.k * (small ? 0.4 : 1);
      if (isStop) y = Math.max(-28, Math.min(34, y));   // never drift into the heading above
      it.y = y;
      it.el.style.transform = `translate3d(0, ${it.y.toFixed(1)}px, 0)`;
    }
  }
  const kick = () => { if (!queued) { queued = true; requestAnimationFrame(frame); } };
  window.addEventListener('scroll', kick, { passive: true });
  window.addEventListener('resize', kick);
  kick();
})();

// ---------- easter egg: one click and the box cutter slices the tape along its length ----------
(function () {
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  const TAPES = '.tape, .tape-piece, .tape-divider span, .band';
  const KNIFE = 'url("data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="-2 -3 48 18"><path d="M0 4 L12 4 L12 9 L5 9 Z" fill="#E3E8EC" stroke="#0E1730" stroke-width="1.1" stroke-linejoin="round"/><path d="M4 4 L9 9" stroke="#8a949c" stroke-width=".8"/><path d="M8 4 L13 9" stroke="#8a949c" stroke-width=".8"/><rect x="11" y="3" width="5" height="7" rx="1" fill="#A7B0B8" stroke="#0E1730" stroke-width="1.1"/><rect x="15" y="1.6" width="29" height="9.8" rx="3" fill="#1F3A6E" stroke="#0E1730" stroke-width="1.3"/><rect x="19" y="7.6" width="21" height="3.8" rx="1.6" fill="#0E1730"/><path d="M17 3.4 H41" stroke="#4E6FAE" stroke-width="1" stroke-linecap="round"/><rect x="21" y="-0.4" width="7" height="3.4" rx="1" fill="#FFC21A" stroke="#0E1730" stroke-width=".8"/></svg>') + '")';
  let busy = false;
  function tapeAt(x, y) {
    let best = null, bestArea = Infinity;
    for (const el of document.querySelectorAll(TAPES)) {
      if (el.dataset.cut || el.classList.contains('snip-half')) continue;
      const r = el.getBoundingClientRect();
      if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom && r.width * r.height < bestArea) { best = el; bestArea = r.width * r.height; }
    }
    return best;
  }
  function cut(el) {
    busy = true; el.dataset.cut = '1';
    const cs = getComputedStyle(el), m = cs.transform === 'none' ? null : new DOMMatrix(cs.transform);
    const ang = m ? Math.atan2(m.b, m.a) : 0;                       // the tape's own angle
    const r = el.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    const L = el.offsetWidth, ux = Math.cos(ang), uy = Math.sin(ang);
    // the cut runs through the middle of the tape, end to end (trimmed to the screen for long strips)
    let t0 = -L / 2, t1 = L / 2;
    if (Math.abs(ux) > .2) { t0 = Math.max(t0, (8 - cx) / ux); t1 = Math.min(t1, (innerWidth - 8 - cx) / ux); }
    const sx = cx + ux * t0, sy = cy + uy * t0, len = t1 - t0;
    const dur = reduce.matches ? 0 : Math.max(380, Math.min(1100, len * 0.9));
    const line = document.createElement('div'); line.className = 'cut-line';
    Object.assign(line.style, { left: sx + 'px', top: (sy - 1.25) + 'px', width: len + 'px', transform: `rotate(${ang}rad) scaleX(0)` });
    const knife = document.createElement('div'); knife.className = 'cut-knife'; knife.style.backgroundImage = KNIFE;
    document.body.append(line, knife);
    const deg = ang * 180 / Math.PI;
    // the blade tip leads; the knife rides the cut line from one end of the tape to the other
    const kf = [0, 1].map(f => ({ left: (sx + ux * (len * f - 36)) + 'px', top: (sy + uy * (len * f - 36)) + 'px', transform: `rotate(${deg + 180}deg)` }));
    knife.animate(kf, { duration: dur, easing: 'cubic-bezier(.45,0,.4,1)', fill: 'forwards' });
    const grow = line.animate([{ transform: `rotate(${ang}rad) scaleX(0)` }, { transform: `rotate(${ang}rad) scaleX(1)` }], { duration: dur, easing: 'cubic-bezier(.45,0,.4,1)', fill: 'forwards' });
    grow.onfinish = () => {
      knife.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200, fill: 'forwards' }).onfinish = () => knife.remove();
      line.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 250, fill: 'forwards' }).onfinish = () => line.remove();
      split(el, cs.transform === 'none' ? '' : cs.transform + ' ', L > 400);
    };
  }
  function split(el, b, long) {
    const halves = [['top', 'inset(0 0 50% 0)', -1], ['bottom', 'inset(50% 0 0 0)', 1]].map(([side, clip, dir]) => {
      const h = el.cloneNode(true); h.classList.add('snip-half'); h.removeAttribute('data-cut');
      h.style.clipPath = clip; h.style.transformOrigin = side === 'top' ? '50% 0' : '50% 100%'; el.after(h);
      const lift = dir < 0 ? (long ? -18 : -14) : (long ? 60 : 40), tilt = dir < 0 ? -4 : 6;
      if (!reduce.matches) h.animate([{ transform: b + 'translateY(0) rotate(0deg)', opacity: 1 },
        { transform: b + `translateY(${lift * .35}px) rotate(${tilt * .4}deg)`, opacity: 1, offset: .35 },
        { transform: b + `translateY(${lift}px) rotate(${tilt}deg)`, opacity: 0 }],
        { duration: long ? 1200 : 850, easing: 'cubic-bezier(.4,0,.7,1)', fill: 'forwards' });
      else h.style.opacity = '0';
      return h;
    });
    el.style.visibility = 'hidden'; busy = false;
    setTimeout(() => {   // a fresh strip of tape goes back on
      halves.forEach(h => h.remove());
      el.style.visibility = ''; delete el.dataset.cut;
      if (!reduce.matches) el.animate([{ opacity: 0, transform: b + 'scaleX(.6)' }, { opacity: 1, transform: b + 'scaleX(1)' }], { duration: 380, easing: 'ease-out' });
    }, 4200);
  }
  document.addEventListener('click', e => {
    if (busy || e.target.closest('a, button, input, textarea, select')) return;
    const t = tapeAt(e.clientX, e.clientY);
    if (t) cut(t);
  });
})();
