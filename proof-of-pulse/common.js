// Shared helpers for the phone sensor page and the tracking dashboard.
(function () {
  if (window.top !== window.self) { document.documentElement.innerHTML = ''; try { window.top.location = window.self.location.href; } catch {} throw new Error('framed'); }
  const FUJI = { rpc: 'https://api.avax-test.network/ext/bc/C/rpc', chainId: 43113, hex: '0xa869', explorer: 'https://testnet.snowtrace.io' };
  const qs = new URLSearchParams(location.search);
  const rpcParam = qs.get('rpc');
  // ?rpc= is only for local testing; ignore anything that isn't a local chain
  const RPC = rpcParam && /^http:\/\/(127\.0\.0\.1|localhost):\d+\/?$/.test(rpcParam) ? rpcParam : FUJI.rpc;

  // Cities for route planning + map (lat, lon). Unknown places still work, just without a map pin.
  const CITIES = {
    'Lahore': [31.5204, 74.3587], 'Karachi': [24.8607, 67.0011], 'Islamabad': [33.6844, 73.0479],
    'Rawalpindi': [33.5651, 73.0169], 'Peshawar': [34.0151, 71.5249], 'Topi': [34.0700, 72.6200],
    'Multan': [30.1575, 71.5249], 'Faisalabad': [31.4504, 73.1350], 'Quetta': [30.1798, 66.9750],
    'Hyderabad': [25.3960, 68.3578], 'Sukkur': [27.7052, 68.8574], 'Gujranwala': [32.1877, 74.1945],
    'Sialkot': [32.4945, 74.5229], 'Bahawalpur': [29.3956, 71.6836], 'Abbottabad': [34.1688, 73.2215],
    'Mardan': [34.1986, 72.0404], 'Sargodha': [32.0836, 72.6711], 'Rahim Yar Khan': [28.4202, 70.2952],
    'Dera Ismail Khan': [31.8314, 70.9019], 'Gwadar': [25.1216, 62.3254],
  };
  const cityKey = name => Object.keys(CITIES).find(k => k.toLowerCase() === String(name || '').trim().toLowerCase());
  const coordsOf = name => { const k = cityKey(name); return k ? CITIES[k] : null; };

  // Pick up to 2 known cities that lie roughly between origin and destination, in travel order.
  function hubsBetween(origin, destination) {
    const a = coordsOf(origin), b = coordsOf(destination);
    if (!a || !b) return [];
    const dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy, L = Math.sqrt(L2);
    const cand = Object.entries(CITIES).map(([n, c]) => {
      const t = ((c[0] - a[0]) * dx + (c[1] - a[1]) * dy) / L2;
      const px = a[0] + t * dx, py = a[1] + t * dy, d = Math.hypot(c[0] - px, c[1] - py);
      return { n, c, t, d };
    }).filter(x => x.t > 0.15 && x.t < 0.85 && x.d < Math.max(1.2, L * 0.18) && x.n !== cityKey(origin) && x.n !== cityKey(destination))
      .sort((x, y) => x.d - y.d).slice(0, 2).sort((x, y) => x.t - y.t);
    return cand.map(x => x.n);
  }

  const STAGES = ['Label created', 'Picked up', 'In transit', 'Out for delivery', 'Delivered'];
  const STATUS = ['None', 'Insured', 'Refunded', 'Delivered safe'];
  const trackingNo = id => 'PP-' + String(100000 + Number(id));
  const idFromTracking = t => { const m = String(t || '').match(/(\d{6})/); return m ? Number(m[1]) - 100000 : null; };
  const e5 = v => Math.round(v * 1e5);

  const mem = {};
  const store = ns => ({
    get: k => { try { return localStorage.getItem(ns + k) ?? mem[ns + k] ?? null; } catch { return mem[ns + k] ?? null; } },
    set: (k, v) => { mem[ns + k] = v; try { localStorage.setItem(ns + k, v); } catch {} },
  });

  let artifact = null;
  async function loadArtifact() {
    if (!artifact) artifact = await (await fetch('ProofOfPulse.json')).json();
    return artifact;
  }

  const short = a => a ? a.slice(0, 6) + '…' + a.slice(-4) : '';
  const isFuji = RPC === FUJI.rpc;
  const txUrl = h => isFuji ? `${FUJI.explorer}/tx/${h}` : null;
  const addrUrl = a => isFuji ? `${FUJI.explorer}/address/${a}` : null;
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const errMsg = e => e?.info?.error?.message || e?.shortMessage || e?.reason || e?.message || String(e);

  window.POP = { FUJI, RPC, qs, isFuji, CITIES, cityKey, coordsOf, hubsBetween, STAGES, STATUS, trackingNo, idFromTracking, e5, store, loadArtifact, short, txUrl, addrUrl, errMsg, esc };
})();
