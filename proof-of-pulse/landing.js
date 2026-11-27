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

// ---------- easter egg: click a piece of tape and the box cutter snips it ----------
(function () {
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  const TAPES = '.tape, .tape-piece, .tape-divider span, .band';
  function tapeAt(x, y) {
    let best = null, bestArea = Infinity;
    for (const el of document.querySelectorAll(TAPES)) {
      if (el.dataset.cut || el.classList.contains('snip-half')) continue;
      const r = el.getBoundingClientRect();
      if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom && r.width * r.height < bestArea) { best = el; bestArea = r.width * r.height; }
    }
    return best;
  }
  function snip(el, x, y) {
    el.dataset.cut = '1';
    const r = el.getBoundingClientRect(), long = r.width > 400;
    const f = Math.max(.15, Math.min(.85, (x - r.left) / r.width));
    const base = getComputedStyle(el).transform; const b = base === 'none' ? '' : base + ' ';
    const mark = document.createElement('span'); mark.className = 'snip-mark'; mark.style.left = x + 'px'; mark.style.top = y + 'px';
    document.body.appendChild(mark);
    mark.animate([{ opacity: 1, transform: 'rotate(-58deg) scaleX(.2)' }, { opacity: 1, transform: 'rotate(-58deg) scaleX(1.2)', offset: .4 }, { opacity: 0, transform: 'rotate(-58deg) scaleX(1.2)' }], { duration: 420, easing: 'ease-out' }).onfinish = () => mark.remove();
    const halves = [['left', `inset(0 ${(1 - f) * 100}% 0 0)`, '0% 50%', long ? -3 : -16], ['right', `inset(0 0 0 ${f * 100}%)`, '100% 50%', long ? 3 : 14]].map(([side, clip, origin, rot]) => {
      const h = el.cloneNode(true); h.classList.add('snip-half'); h.removeAttribute('data-cut');
      h.style.clipPath = clip; h.style.transformOrigin = origin; el.after(h);
      if (!reduce.matches) h.animate([{ transform: b + 'translate(0,0) rotate(0deg)', opacity: 1 },
        { transform: b + `translate(${side === 'left' ? -4 : 4}px, ${long ? 26 : 10}px) rotate(${rot * .6}deg)`, opacity: 1, offset: .45 },
        { transform: b + `translate(${side === 'left' ? -10 : 10}px, ${long ? 70 : 46}px) rotate(${rot}deg)`, opacity: 0 }],
        { duration: long ? 1300 : 900, easing: 'cubic-bezier(.4,0,.7,1)', fill: 'forwards' });
      else h.style.opacity = '0';
      return h;
    });
    el.style.visibility = 'hidden';
    setTimeout(() => {   // a fresh strip of tape goes back on
      halves.forEach(h => h.remove());
      el.style.visibility = ''; delete el.dataset.cut;
      if (!reduce.matches) el.animate([{ opacity: 0, transform: b + 'scaleX(.6)' }, { opacity: 1, transform: b + 'scaleX(1)' }], { duration: 380, easing: 'ease-out' });
    }, 4500);
  }
  document.addEventListener('click', e => {
    if (e.target.closest('a, button, input, textarea, select')) return;
    const t = tapeAt(e.clientX, e.clientY);
    if (t) snip(t, e.clientX, e.clientY);
  });
})();
