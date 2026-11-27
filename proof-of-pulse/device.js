const { RPC, store: mkStore, trackingNo, STAGES, STATUS, coordsOf, hubsBetween, e5, short, txUrl, errMsg, esc } = POP;
const $ = id => document.getElementById(id);
const store = mkStore('pop.');
if (POP.qs.get('c')) store.set('contract', POP.qs.get('c'));
if (POP.qs.get('p')) store.set('policy', POP.qs.get('p'));

const provider = new ethers.JsonRpcProvider(RPC);
let ABI, iface, contract, wallet = null;
let policyId = null, policy = null, thresholdG = null;
let state = 'idle'; // idle | armed | capturing | sending | done
let peak = 0, sessionPeak = 0, samples = [], t0 = 0, freefallAt = 0, lastBump = 0, bumpCapture = null;

// ---------- wallet ----------
function loadWallet() {
  const k = store.get('oracleKey');
  wallet = k ? new ethers.Wallet(k, provider) : null;
  $('oracleAddr').textContent = wallet ? wallet.address : 'No sensor ID yet. Tap "Make a sensor ID".';
  refreshBalance();
}
async function refreshBalance() {
  if (!wallet) { $('oracleBal').textContent = ''; return; }
  try {
    const b = await provider.getBalance(wallet.address);
    $('oracleBal').innerHTML = `Fuel for sending updates: <b>${Number(ethers.formatEther(b)).toFixed(4)} AVAX</b>` + (b === 0n ? ' <span class="pill bad">empty: ask the seller to send fuel</span>' : ' <span class="pill ok">ready</span>');
  } catch { $('oracleBal').textContent = 'Fuel: can\'t check right now (no internet?)'; }
}
$('contract').value = store.get('contract') || '';
$('policy').value = store.get('policy') || 'latest';
if (!store.get('contract') || !store.get('oracleKey')) $('setup').open = true;
loadWallet();

$('genKey').onclick = () => {
  if (wallet && !confirm('Make a new sensor ID? The old one stops working until the seller links the new one on their tracking page.')) return;
  store.set('oracleKey', ethers.Wallet.createRandom().privateKey); loadWallet(); nonce = null;
};
$('copyAddr').onclick = () => wallet && navigator.clipboard?.writeText(wallet.address).then(() => $('copyAddr').textContent = 'Copied ✓');
$('doImport').onclick = () => {
  try { new ethers.Wallet($('importKey').value.trim()); store.set('oracleKey', $('importKey').value.trim()); $('importKey').value = ''; loadWallet(); nonce = null; }
  catch { showErr('That key doesn\'t look right. Check it and try again.'); }
};
$('saveCfg').onclick = () => {
  store.set('contract', $('contract').value.trim()); store.set('policy', $('policy').value.trim() || 'latest');
  $('setup').open = false; showErr(''); loadShipment().catch(e => showErr(errMsg(e)));
};

// ---------- UI helpers ----------
function showErr(m) { $('err').textContent = m || ''; }
function step(n, cls) { $('s' + n).className = cls || ''; }
function resetSteps() { for (let i = 1; i <= 5; i++) step(i, ''); $('result').innerHTML = ''; }
function flash(c) { document.body.classList.add('flash-' + c); setTimeout(() => document.body.classList.remove('flash-' + c), c === 'green' ? 2500 : 400); }
function activity(text, hash, statusText) {
  if (hash && !/^0x[0-9a-fA-F]{64}$/.test(hash)) hash = null;
  const ul = $('activity'); if (ul.firstChild?.style?.color) ul.innerHTML = '';
  const li = document.createElement('li');
  const link = hash ? (txUrl(hash) ? `<a href="${txUrl(hash)}" target="_blank" rel="noopener noreferrer">${hash.slice(0, 8)}…</a>` : `<span class="mono">${hash.slice(0, 8)}…</span>`) : '';
  li.innerHTML = `<span>${esc(text)}</span>${link}<span>${esc(statusText || '')}</span>`;
  ul.prepend(li); return li;
}
function drawSpark() {
  const c = $('spark'), x = c.getContext('2d'), W = c.width, H = c.height, max = Math.max(4, (thresholdG || 2.5) * 1.4);
  x.clearRect(0, 0, W, H);
  if (thresholdG) {
    for (const [lvl, col] of [[thresholdG, '#E84142'], [thresholdG * 0.6, '#f5a623']]) {
      const y = H - (lvl / max) * H; x.strokeStyle = col; x.setLineDash([10, 8]); x.lineWidth = 2; x.beginPath(); x.moveTo(0, y); x.lineTo(W, y); x.stroke();
    }
    x.setLineDash([]);
  }
  x.strokeStyle = '#1B2A4A'; x.lineWidth = 3; x.beginPath();
  samples.forEach((g, i) => { const px = (i / 199) * W, py = H - Math.min(g / max, 1) * H; i ? x.lineTo(px, py) : x.moveTo(px, py); });
  x.stroke();
}

// ---------- shipment ----------
async function loadShipment() {
  ABI = ABI || (await POP.loadArtifact()).abi; iface = iface || new ethers.Interface(ABI);
  const addr = store.get('contract');
  if (!ethers.isAddress(addr || '')) throw new Error('This sensor isn\'t connected yet. Scan the QR code on the seller\'s tracking page (step 1).');
  if (!wallet) throw new Error('Make a sensor ID first (step 1).');
  contract = new ethers.Contract(addr, ABI, provider);
  const [oracle, count] = await Promise.all([contract.oracle(), contract.policyCount()]);
  if (oracle.toLowerCase() !== wallet.address.toLowerCase())
    throw new Error(`This sensor isn't linked to the shipment system yet.\nAsk the seller to paste this sensor ID on their tracking page (Setup → Sensor ID → "Set oracle only").\nSensor ID: ${wallet.address}`);
  if (count === 0n) throw new Error('No parcels booked yet. The seller books one on the tracking page.');
  const p = store.get('policy') || 'latest';
  policyId = p === 'latest' ? count - 1n : BigInt(p);
  policy = await contract.getPolicy(policyId);
  thresholdG = Number(policy.thresholdMilliG) / 1000;
  renderShipment(); renderScans();
  return policy;
}
function renderShipment() {
  $('shipCard').style.display = 'block';
  $('tNo').textContent = trackingNo(policyId);
  $('pLabel').textContent = policy.label || 'Shipment';
  $('pRoute').textContent = `${policy.origin || '?'} → ${policy.destination || '?'}`;
  $('pStage').textContent = STAGES[Number(policy.stage)];
  const st = Number(policy.status);
  $('pStatus').textContent = STATUS[st]; $('pStatus').className = 'pill ' + (st === 1 ? 'warn' : st === 2 ? 'bad' : 'ok');
  $('pMeta').textContent = `If it's damaged, the customer (${short(policy.beneficiary)}) gets ${ethers.formatEther(policy.payout)} AVAX back automatically.`;
  $('gthr').textContent = thresholdG.toFixed(1);
  drawSpark();
}

function scanPlan() {
  const o = policy.origin, d = policy.destination, hubs = hubsBetween(o, d);
  const plan = [{ stage: 1, title: '📦 Picked up', place: `${o} pickup`, city: o }];
  hubs.forEach(h => plan.push({ stage: 2, title: '🏭 Hub scan', place: `${h} sort center`, city: h }));
  if (!hubs.length) plan.push({ stage: 2, title: '🚚 In transit', place: 'In transit', city: null });
  plan.push({ stage: 3, title: '🛵 Out for delivery', place: `${d} delivery hub`, city: d });
  plan.push({ stage: 4, title: '✅ Delivered', place: `${d} — customer door`, city: d });
  return plan;
}
function renderScans() {
  const box = $('scans'); box.innerHTML = '';
  const delivered = Number(policy.stage) === 4;
  scanPlan().forEach(s => {
    const b = document.createElement('button');
    b.innerHTML = `${esc(s.title)}<small>${esc(s.place)}</small>`;
    b.disabled = delivered || Number(policy.stage) > s.stage;
    if (Number(policy.stage) >= s.stage && s.stage > 0) b.classList.add('sent');
    b.onclick = () => doScan(s, b, false);
    box.appendChild(b);
  });
  const g = document.createElement('button');
  g.className = 'full'; g.innerHTML = '📍 Scan where I am now<small>Uses this device\'s real location</small>';
  g.disabled = delivered;
  g.onclick = () => doScan({ stage: Math.max(2, Math.min(3, Number(policy.stage) || 2)), title: '📍 Live GPS', place: 'Live GPS fix' }, g, true);
  box.appendChild(g);
}
function getGPS() {
  return new Promise((res, rej) => {
    if (!navigator.geolocation) return rej(new Error('No GPS on this device/browser.'));
    navigator.geolocation.getCurrentPosition(p => res([p.coords.latitude, p.coords.longitude]), e => rej(new Error('GPS: ' + e.message)), { enableHighAccuracy: true, timeout: 8000 });
  });
}
async function doScan(s, btn, live) {
  showErr('');
  try {
    if (!policy) await loadShipment();
    btn.classList.add('sending');
    let c = live ? await getGPS() : (coordsOf(s.city) || [0, 0]);
    const lat = e5(c[0]), lon = e5(c[1]);
    const data = s.stage === 4
      ? iface.encodeFunctionData('markDelivered', [policyId, s.place, lat, lon])
      : iface.encodeFunctionData('logCheckpoint', [policyId, s.stage, s.place, lat, lon]);
    const li = activity(`${s.title} · ${s.place}`, null, 'signing…');
    const sent = await send(data);
    li.remove(); const li2 = activity(`${s.title} · ${s.place}`, sent.hash, 'confirming…');
    const rc = await receipt(sent.hash);
    li2.lastChild.textContent = rc.status === 1 ? '✓' : 'reverted';
    btn.classList.remove('sending');
    await loadShipment();
  } catch (e) { btn.classList.remove('sending'); showErr('❌ ' + errMsg(e)); }
}

// ---------- tx queue (pre-fetched nonce + fees: one network call at the moment of impact) ----------
let nonce = null, txBase = null, queue = Promise.resolve();
async function prewarm() {
  const [n, fee, net, bal] = await Promise.all([
    provider.getTransactionCount(wallet.address, 'pending'), provider.getFeeData(), provider.getNetwork(), provider.getBalance(wallet.address)]);
  if (bal === 0n) throw new Error(`This sensor has no fuel to send updates.\nAsk the seller to press "Send AVAX to sensor" on their tracking page.`);
  const maxFee = (fee.maxFeePerGas ?? fee.gasPrice) * 2n, prio = fee.maxPriorityFeePerGas ?? 1n;
  nonce = n;
  txBase = { chainId: net.chainId, type: 2, gasLimit: 300000n, maxFeePerGas: maxFee, maxPriorityFeePerGas: prio < maxFee ? prio : maxFee };
}
function send(data) {
  const job = queue.then(async () => {
    if (nonce === null) await prewarm();
    const signed = await wallet.signTransaction({ ...txBase, nonce, to: store.get('contract'), data });
    if (state === 'sending') step(3, 'done'), step(4, 'active');
    try { const r = await provider.broadcastTransaction(signed); nonce++; return r; }
    catch (e) { nonce = null; throw e; }
  });
  queue = job.catch(() => {});
  return job;
}
async function receipt(hash) {
  for (let i = 0; i < 150; i++) { const rc = await provider.getTransactionReceipt(hash); if (rc) return rc; await new Promise(r => setTimeout(r, 200)); }
  throw new Error('No confirmation yet. Check the internet connection and the tracking page.');
}

// ---------- impact ----------
async function fire(g) {
  state = 'sending';
  try {
    const sent = await send(iface.encodeFunctionData('reportImpact', [policyId, Math.min(Math.round(g * 1000), 4294967295)]));
    step(3, 'done'); step(4, 'done'); step(5, 'active');
    const rc = await receipt(sent.hash);
    if (rc.status !== 1) throw new Error('The update was rejected. This parcel may already be refunded or delivered.');
    const paid = rc.logs.map(l => { try { return iface.parseLog(l); } catch { return null; } }).find(e => e && e.name === 'PaidOut');
    const secs = ((performance.now() - t0) / 1000).toFixed(2);
    step(5, 'done'); state = 'done'; flash('green'); navigator.vibrate?.([100, 60, 100, 60, 300]);
    activity(`💥 Hard hit (${g.toFixed(2)} g): refund sent`, sent.hash, '✓');
    const link = txUrl(sent.hash) ? `<br><a href="${txUrl(sent.hash)}" target="_blank" rel="noopener noreferrer">See the proof on Avalanche ↗</a>` : '';
    $('result').innerHTML = paid
      ? `✅ Customer refunded ${ethers.formatEther(paid.args.amount)} AVAX in ${secs}s<br><span style="font-size:14px;color:var(--mut)">Hit of ${g.toFixed(2)} g. No claim form needed.</span>${link}`
      : `Bump written down (${g.toFixed(2)} g). Not hard enough for a refund.${link}`;
    $('arm').textContent = 'Refund paid. Keep scanning stops, or start over.'; $('arm').disabled = true;
    loadShipment().catch(() => {});
  } catch (e) {
    state = 'armed'; [2, 3, 4, 5].forEach(i => step(i, ''));
    showErr('❌ ' + errMsg(e));
  }
}
function trigger(g) {
  if (state !== 'armed') return;
  state = 'capturing'; t0 = performance.now(); peak = g;
  step(2, 'done'); flash('red'); navigator.vibrate?.(200);
  $('arm').textContent = `💥 Hard hit (${g.toFixed(1)} g), telling the insurance…`;
  setTimeout(() => fire(peak), 120); // capture the true peak for 120 ms
}
function bump(g) {
  // Rough handling: log on-chain (no payout), at most once every 4 s.
  if (!$('bumps').checked || bumpCapture || performance.now() - lastBump < 4000) return;
  lastBump = performance.now(); bumpCapture = { peak: g };
  setTimeout(async () => {
    const pk = bumpCapture.peak; bumpCapture = null;
    if (state !== 'armed' || pk >= thresholdG) return; // a real breach is handled by trigger()
    const li = activity(`⚠️ Rough handling (${pk.toFixed(2)} g)`, null, 'sending…');
    try {
      const s = await send(iface.encodeFunctionData('reportImpact', [policyId, Math.round(pk * 1000)]));
      li.remove(); const li2 = activity(`⚠️ Rough handling (${pk.toFixed(2)} g)`, s.hash, '…');
      const rc = await receipt(s.hash); li2.lastChild.textContent = rc.status === 1 ? '✓' : 'reverted';
    } catch (e) { li.lastChild.textContent = 'failed'; }
  }, 150);
}

// ---------- sensor ----------
let lastPaint = 0;
function onMotion(e) {
  const a = e.accelerationIncludingGravity;
  if (!a || a.x == null) return;
  const g = Math.hypot(a.x, a.y, a.z) / 9.81, now = performance.now();
  if (g < 0.35) freefallAt = now;
  if (state === 'capturing' && g > peak) peak = g;
  if (bumpCapture && g > bumpCapture.peak) bumpCapture.peak = g;
  if (g > sessionPeak) sessionPeak = g;
  samples.push(g); if (samples.length > 200) samples.shift();
  if (state === 'armed' && thresholdG) {
    if (g >= thresholdG) trigger(g);
    else if (g >= thresholdG * 0.6) bump(g);
  }
  if (now - lastPaint > 50) {
    lastPaint = now;
    $('gval').textContent = g.toFixed(2); $('gpeak').textContent = sessionPeak.toFixed(2);
    const ms = $('motionState');
    if (now - freefallAt < 600) { ms.textContent = 'falling!'; ms.className = 'pill bad'; }
    else if (state === 'armed') { ms.textContent = 'watching'; ms.className = 'pill warn'; }
    else { ms.textContent = 'ready'; ms.className = 'pill ok'; }
    drawSpark();
  }
}
let listening = false, gotSample = false;
async function startSensor() {
  if (typeof DeviceMotionEvent !== 'undefined' && typeof DeviceMotionEvent.requestPermission === 'function') {
    const r = await DeviceMotionEvent.requestPermission(); // iPhone: must run inside the tap
    if (r !== 'granted') throw new Error('Movement access was blocked. Allow it and try again.');
  }
  if (!window.isSecureContext) throw new Error('Open this page from its https:// link so the sensor can sense movement.');
  if (!listening) { window.addEventListener('devicemotion', e => { gotSample = true; onMotion(e); }); listening = true; }
}

$('arm').onclick = async () => {
  showErr(''); $('arm').disabled = true; $('arm').textContent = 'Starting…';
  try {
    const perm = startSensor();
    try { await navigator.wakeLock?.request('screen'); } catch {}
    await perm;
    await loadShipment();
    if (Number(policy.status) !== 1) throw new Error(`Parcel ${trackingNo(policyId)} is already "${STATUS[Number(policy.status)]}". The seller books a new one, then tap "Start over" below.`);
    await prewarm();
    resetSteps(); sessionPeak = 0; state = 'armed'; step(1, 'done');
    $('arm').textContent = '👀 Watching… the parcel is on its way';
    setTimeout(() => { if (!gotSample) showErr('This device isn\'t sending movement data. Open this page in Chrome on a device with a motion sensor, or use the demo button at the bottom.'); }, 1500);
  } catch (e) {
    $('arm').disabled = false; $('arm').textContent = 'Start watching the parcel'; showErr('❌ ' + errMsg(e));
  }
};
$('simulate').onclick = async () => {
  showErr('');
  try {
    if (state !== 'armed') {
      await loadShipment();
      if (Number(policy.status) !== 1) throw new Error('This parcel isn\'t insured any more. The seller books a new one.');
      await prewarm(); resetSteps(); step(1, 'done'); state = 'armed';
    }
    trigger(thresholdG * 1.4);
  } catch (e) { showErr('❌ ' + errMsg(e)); }
};
$('reset').onclick = () => {
  state = 'idle'; resetSteps(); showErr(''); sessionPeak = 0; nonce = null;
  $('arm').disabled = false; $('arm').textContent = 'Start watching the parcel'; refreshBalance();
  loadShipment().catch(e => showErr(errMsg(e)));
};

drawSpark();
if (store.get('contract') && wallet) loadShipment().catch(e => showErr(errMsg(e)));
