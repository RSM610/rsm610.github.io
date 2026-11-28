const { RPC, FUJI, isFuji, qs, STAGES, STATUS, coordsOf, hubsBetween, trackingNo, idFromTracking, short, txUrl, addrUrl, errMsg, CITIES, esc } = POP;
const $ = id => document.getElementById(id);
const store = POP.store('popdash.');
if (qs.get('c')) store.set('contract', qs.get('c'));
const fmt = (wei, d = 4) => Number(ethers.formatEther(wei)).toFixed(d);
const trim0 = s => s.replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '');
const isHash = h => /^0x[0-9a-fA-F]{64}$/.test(h);
const link = (h, text) => !isHash(h) ? '' : txUrl(h) ? `<a href="${txUrl(h)}" target="_blank" rel="noopener noreferrer">${esc(text || h.slice(0, 10) + '…')} ↗</a>` : `<a>${esc(text || h.slice(0, 10) + '…')}</a>`;
const alink = a => !ethers.isAddress(a) ? '' : addrUrl(a) ? `<a href="${addrUrl(a)}" target="_blank" rel="noopener noreferrer">${short(a)}</a>` : short(a);
$('cities').innerHTML = Object.keys(CITIES).map(c => `<option value="${c}">`).join('');

let ABI, iface, C = null, signer = null;
const reader = new ethers.JsonRpcProvider(RPC);

// ================= SETUP =================
function log(m) { $('log').textContent = new Date().toLocaleTimeString() + '  ' + m + '\n' + $('log').textContent; }
$('setupBtn').onclick = () => $('setup').classList.toggle('open');
document.addEventListener('keydown', e => { if (e.key.toLowerCase() === 's' && !['INPUT'].includes(e.target.tagName)) $('setup').classList.toggle('open'); });
$('overlay').onclick = () => $('overlay').classList.remove('show');

// ---------- wallets: Core first (Avalanche's own wallet), any other wallet as fallback ----------
// Core announces itself through EIP-6963 and also exposes window.avalanche, so we can pick it
// even when MetaMask is installed too.
const announced = new Map();
window.addEventListener('eip6963:announceProvider', e => {
  const d = e.detail;
  if (d && d.info && d.provider && typeof d.provider.request === 'function') { announced.set(d.info.uuid || d.info.rdns, d); renderWalletUI(); }
});
const looksLikeCore = d => /(^|\.)core(\.|$)|avax|avalabs|ava labs|^core$/i.test(`${d.info.rdns || ''} ${d.info.name || ''}`.trim()) || /^core\b/i.test(d.info.name || '');
const safeIcon = i => typeof i === 'string' && /^data:image\/(svg\+xml|png|webp|jpeg)[;,]/.test(i) ? i : null;

function findCore() {
  for (const d of announced.values()) if (looksLikeCore(d)) return { provider: d.provider, name: d.info.name || 'Core', icon: safeIcon(d.info.icon), core: true };
  if (window.avalanche && typeof window.avalanche.request === 'function') return { provider: window.avalanche, name: 'Core', icon: null, core: true };
  return null;
}
function findOther() {
  for (const d of announced.values()) if (!looksLikeCore(d)) return { provider: d.provider, name: d.info.name || 'Browser wallet', icon: safeIcon(d.info.icon), core: false };
  if (window.ethereum && window.ethereum !== window.avalanche) return { provider: window.ethereum, name: 'Browser wallet', icon: null, core: false };
  return null;
}

let wallet = null; // { provider, name, icon, core }
function renderWalletUI() {
  const core = findCore();
  $('connectCore').hidden = !core; $('getCore').hidden = !!core;
  const ic = $('coreIcon');
  if (core && core.icon) { ic.src = core.icon; ic.hidden = false; } else ic.hidden = true;
  $('connectOther').hidden = !findOther();
  const chip = $('walletChip');
  if (signer && wallet) {
    chip.hidden = false; chip.classList.toggle('is-core', wallet.core);
    $('chipName').textContent = wallet.core ? 'Core' : wallet.name;
    $('chipAddr').textContent = short(signer.address);
    const ci = $('chipIcon'); if (wallet.icon) { ci.src = wallet.icon; ci.hidden = false; } else ci.hidden = true;
  } else chip.hidden = true;
}

async function ensureFuji(provider) {
  if (!isFuji) return;
  try { await provider.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: FUJI.hex }] }); }
  catch (e) {
    if (e.code === 4902 || /Unrecognized|not added|unknown chain/i.test(e.message || '')) {
      await provider.request({ method: 'wallet_addEthereumChain', params: [{ chainId: FUJI.hex, chainName: 'Avalanche Fuji C-Chain',
        nativeCurrency: { name: 'Avalanche', symbol: 'AVAX', decimals: 18 }, rpcUrls: [FUJI.rpc], blockExplorerUrls: [FUJI.explorer] }] });
    } else if (wallet && wallet.core) {
      throw new Error('Core is not on Fuji. In Core, open Settings → Advanced and turn on Testnet Mode, then connect again.');
    } else throw e;
  }
}
async function connect(choice) {
  const w = choice === 'other' ? findOther() : (findCore() || (choice === 'any' ? findOther() : null));
  if (!w) throw new Error(choice === 'other' ? 'No other wallet found.' : 'Core not detected. Install Core from core.app, then reload this page.');
  await w.provider.request({ method: 'eth_requestAccounts' });
  wallet = w; signer = null;
  await ensureFuji(w.provider);
  signer = await new ethers.BrowserProvider(w.provider).getSigner();
  $('acct').textContent = `Connected with ${w.core ? 'Core' : w.name}: ${signer.address}`;
  if (typeof w.provider.on === 'function' && !w.listening) {
    w.listening = true;
    w.provider.on('accountsChanged', () => { signer = null; renderWalletUI(); connect(w.core ? 'core' : 'other').then(() => { renderWalletUI(); lastRenderSig = ''; render(); }).catch(() => {}); });
    w.provider.on('chainChanged', () => { signer = null; renderWalletUI(); });
  }
  renderWalletUI(); lastRenderSig = ''; if (S.policies.length) render();
  return signer;
}
async function getSigner() { return signer || connect('any'); }

const writable = () => { if (!C) throw new Error('Set or deploy a contract first.'); return C.connect(signer); };
async function run(label, fn) {
  try { await getSigner(); log(label + '…'); const r = await fn(); log('✓ ' + label + (r ? ' · ' + r : '')); refresh(); }
  catch (e) { log('✗ ' + label + ': ' + errMsg(e)); }
}
$('connectCore').onclick = () => run('Connect Core', async () => (await connect('core')).address);
$('connectOther').onclick = () => run('Connect wallet', async () => (await connect('other')).address);
$('walletChip').onclick = () => $('setup').classList.add('open');
window.dispatchEvent(new Event('eip6963:requestProvider')); // ask installed wallets (Core) to announce
renderWalletUI(); setTimeout(renderWalletUI, 600); // late announcements
$('useAddr').onclick = async () => {
  const a = $('cAddr').value.trim(); if (!ethers.isAddress(a)) return log('✗ That is not a valid address.');
  // A contract deployed from Remix must be exactly contracts/ProofOfPulse.sol, or the dashboard can't read it.
  try {
    if ((await reader.getCode(a)) === '0x') return log('✗ No contract at that address on this network. Check Remix deployed to Fuji (Core in Testnet Mode).');
    await new ethers.Contract(a, ABI, reader).deployBlock();
  } catch { return log('✗ That contract is not the POP (Proof-of-Pulse) contract. Deploy contracts/ProofOfPulse.sol from this zip in Remix, unchanged.'); }
  setContract(a); log('✓ Using contract ' + a);
};
$('deploy').onclick = () => run('Deploy', async () => {
  const oracle = $('oracleIn').value.trim();
  if (!ethers.isAddress(oracle)) throw new Error('Enter the sensor ID first.');
  const art = await POP.loadArtifact();
  const c = await new ethers.ContractFactory(art.abi, art.bytecode, await getSigner()).deploy(oracle, { value: ethers.parseEther($('poolIn').value || '0') });
  log('deploy tx ' + c.deploymentTransaction().hash);
  await c.waitForDeployment(); const a = await c.getAddress(); setContract(a); return a;
});
$('setOracle').onclick = () => run('Set oracle', async () => {
  const o = $('oracleIn').value.trim(); if (!ethers.isAddress(o)) throw new Error('That sensor ID doesn\'t look right');
  await (await writable().setOracle(o)).wait(); return short(o);
});
$('sendGas').onclick = () => run('Send fuel to sensor', async () => {
  const o = $('oracleIn').value.trim() || (C && await C.oracle()); if (!ethers.isAddress(o)) throw new Error('Enter the sensor ID');
  await (await (await getSigner()).sendTransaction({ to: o, value: ethers.parseEther($('gasIn').value) })).wait(); return short(o);
});
$('fund').onclick = () => run('Fund pool', async () => { await (await writable().fund({ value: ethers.parseEther($('fundIn').value) })).wait(); return $('fundIn').value + ' AVAX'; });
$('create').onclick = () => run('Create shipment', async () => {
  const ben = $('benIn').value.trim() || (await getSigner()).address; if (!ethers.isAddress(ben)) throw new Error('That payout wallet address doesn\'t look right');
  const payout = ethers.parseEther($('payIn').value), premium = (payout * 500n + 9999n) / 10000n;
  const thr = Math.round(parseFloat($('thrIn').value) * 1000);
  const from = POP.cityKey($('fromIn').value) || $('fromIn').value.trim(), to = POP.cityKey($('toIn').value) || $('toIn').value.trim();
  await (await writable().createPolicy(ben, payout, thr, $('labIn').value, from, to, { value: premium })).wait();
  selected = null; return `${from} → ${to}, ${$('payIn').value} AVAX cover`;
});

function setContract(addr) {
  store.set('contract', addr); $('cAddr').value = addr;
  C = new ethers.Contract(addr, ABI, reader);
  const url = new URL('device.html', location.href); url.search = '';
  url.searchParams.set('c', addr); if (!isFuji) url.searchParams.set('rpc', RPC);
  $('phoneLink').textContent = url.toString();
  try { const q = qrcode(0, 'M'); q.addData(url.toString()); q.make(); $('qr').innerHTML = q.createSvgTag({ scalable: true, margin: 2 }); } catch {}
  S = freshState(); refresh();
}

// ================= DATA =================
const freshState = () => ({ deployBlock: null, scannedTo: null, events: [], seen: new Set(), blockTs: new Map(), policies: [], first: true, meta: {} });
let S = freshState();
let selected = null; // null = follow latest
let lastRenderSig = '', prevBal = null, prevBalAddr = null, polling = false;

async function scanLogs(addr, latest) {
  if (S.deployBlock === null) S.deployBlock = Number(await C.deployBlock());
  let from = S.scannedTo === null ? S.deployBlock : S.scannedTo + 1;
  const fresh = [];
  while (from <= latest) {
    const to = Math.min(from + 1999, latest);
    const logs = await reader.getLogs({ address: addr, fromBlock: from, toBlock: to });
    for (const l of logs) {
      const key = l.transactionHash + ':' + l.index; if (S.seen.has(key)) continue; S.seen.add(key);
      let ev; try { ev = iface.parseLog(l); } catch { continue; }
      if (!ev) continue;
      const e = { name: ev.name, args: ev.args, block: l.blockNumber, idx: l.index, hash: l.transactionHash };
      S.events.push(e); fresh.push(e);
    }
    S.scannedTo = to; from = to + 1;
  }
  const need = [...new Set(fresh.map(e => e.block))].filter(b => !S.blockTs.has(b));
  await Promise.all(need.map(async b => { const blk = await reader.getBlock(b); S.blockTs.set(b, blk ? blk.timestamp : 0); }));
  S.events.sort((a, b) => a.block - b.block || a.idx - b.idx);
  return fresh;
}

async function refresh() {
  if (!C || polling) return; polling = true;
  try {
    const addr = await C.getAddress();
    const latest = await reader.getBlockNumber();
    const [count, free, totalPaid, oracle] = await Promise.all([C.policyCount(), C.freeLiquidity(), C.totalPaidOut(), C.oracle()]);
    S.meta = { addr, latest, free, totalPaid, oracle };
    S.policies = await Promise.all([...Array(Number(count)).keys()].map(i => C.getPolicy(i)));
    const fresh = await scanLogs(addr, latest);
    $('netState').innerHTML = `<span style="color:var(--green)">●</span> ${isFuji ? 'Avalanche Fuji' : 'Local chain'} · block ${latest}`;
    if (!S.first) fresh.filter(e => e.name === 'PaidOut').forEach(showOverlay);
    S.first = false;
    await render();
  } catch (e) {
    $('netState').innerHTML = `<span style="color:var(--red)">● ${esc(errMsg(e).slice(0, 70))}</span>`;
  } finally { polling = false; }
}

// ================= RENDER =================
const evFor = id => S.events.filter(e => e.args && e.args.id !== undefined && Number(e.args.id) === id);
const tsOf = e => S.blockTs.get(e.block) || 0;
const fmtTime = ts => ts ? new Date(ts * 1000).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '';

function view(p, id) {
  const st = Number(p.status), stage = Number(p.stage), thr = Number(p.thresholdMilliG) / 1000, peakG = Number(p.peakMilliG) / 1000;
  if (st === 2) return { head: stage === 4 ? 'Delivered — damaged, seller paid' : 'Damaged in transit — seller paid', cls: 'red', pill: ['💸 Paid out', 'bad'], dot: 'var(--red)' };
  if (st === 3) return { head: 'Delivered — no damage', cls: 'green', pill: ['✓ Closed · no claim', 'ok'], dot: 'var(--green)' };
  if (peakG >= thr * 0.6) return { head: STAGES[stage] + ' — rough handling detected', cls: 'amber', pill: ['🛡️ Insured', 'warn'], dot: 'var(--amber)' };
  return { head: stage === 0 ? 'Label created — awaiting pickup' : STAGES[stage], cls: 'blue', pill: ['🛡️ Insured', 'blue'], dot: 'var(--blue)' };
}

async function render() {
  const P = S.policies;
  // KPIs
  $('kShip').textContent = P.length;
  $('kTransit').textContent = P.filter(p => Number(p.stage) < 4 && Number(p.status) === 1).length;
  $('kDamaged').textContent = P.filter(p => Number(p.status) === 2).length;
  $('kSafe').textContent = P.filter(p => Number(p.status) === 3).length;
  $('kPaid').textContent = trim0(fmt(S.meta.totalPaid, 3)) + ' AVAX';
  $('kPool').textContent = fmt(S.meta.free, 3) + ' AVAX';

  if (!P.length) { $('emptyState').style.display = 'block'; $('detailBody').style.display = 'none'; $('list').innerHTML = '<div class="mut" style="font-size:13px">No shipments yet.</div>'; return; }
  const sel = selected === null ? P.length - 1 : Math.min(selected, P.length - 1);
  $('followBtn').style.visibility = selected === null ? 'hidden' : 'visible';

  // List
  $('list').innerHTML = P.map((p, i) => ({ p, i })).reverse().map(({ p, i }) => {
    const v = view(p, i), mine = signer && p.beneficiary.toLowerCase() === signer.address.toLowerCase();
    return `<div class="ship ${i === sel ? 'sel' : ''}" data-i="${i}"><div class="t"><span>${trackingNo(i)}${mine ? ' <span class="mine">your parcel</span>' : ''}</span><span class="pill ${v.pill[1]}" style="padding:2px 8px;font-size:10px">${v.pill[0]}</span></div>
      <div class="l">${escapeHtml(p.label || 'Shipment')}</div><div class="r"><span class="dot" style="background:${v.dot}"></span>${escapeHtml(p.origin)} → ${escapeHtml(p.destination)} · ${STAGES[Number(p.stage)]}</div></div>`;
  }).join('');
  [...document.querySelectorAll('.ship')].forEach(el => el.onclick = () => { selected = Number(el.dataset.i); render(); });

  // Detail
  $('emptyState').style.display = 'none'; $('detailBody').style.display = 'block';
  const p = P[sel], v = view(p, sel), evs = evFor(sel);
  const thr = Number(p.thresholdMilliG) / 1000, peakG = Number(p.peakMilliG) / 1000, stage = Number(p.stage), st = Number(p.status);
  $('dNo').textContent = 'TRACKING ' + trackingNo(sel);
  $('dLabel').textContent = p.label || 'Shipment';
  $('dRoute').textContent = `${p.origin} → ${p.destination}`;
  $('dIns').textContent = v.pill[0]; $('dIns').className = 'pill ' + v.pill[1];
  $('dCreated').textContent = 'Booked ' + fmtTime(Number(p.createdAt));
  $('dHead').textContent = v.head; $('dHead').className = 'headline ' + v.cls;
  const lastScan = [...evs].reverse().find(e => e.name === 'Checkpoint');
  $('dSub').textContent = lastScan ? `Last scan: ${lastScan.args.place} · ${fmtTime(tsOf(lastScan))}` : 'Waiting for the first scan from the parcel\'s sensor';

  // Stepper (with damage marker at the stage where the breach happened)
  const breach = evs.find(e => e.name === 'Impact' && e.args.breached);
  let dmgStage = null;
  if (breach) { const before = evs.filter(e => e.name === 'Checkpoint' && (e.block < breach.block || (e.block === breach.block && e.idx < breach.idx))); dmgStage = before.length ? Number(before[before.length - 1].args.stage) : 0; }
  $('stepper').innerHTML = STAGES.map((s, i) => {
    const cls = i < stage || (i === stage && stage === 4) ? 'done' : i === stage ? 'cur' : '';
    const dm = dmgStage !== null && i === dmgStage + 1 ? ' dmg' : '';
    const bang = dmgStage !== null && i === dmgStage + 1 ? `<span class="bang">💥 ${(Number(breach.args.milliG) / 1000).toFixed(1)} g</span>` : '';
    return `<div class="st ${cls}${dm}">${bang}<div class="c">${cls === 'done' ? '✓' : ''}</div>${s}</div>`;
  }).join('');

  renderDamage(p, evs, thr, peakG);
  renderTimeline(p, evs, sel);
  await renderInsurance(p, evs, st);
  const sig = sel + ':' + evs.length + ':' + stage;
  if (sig !== lastRenderSig) { lastRenderSig = sig; renderMap(p, evs, sel); }
}

function renderDamage(p, evs, thr, peakG) {
  const impacts = evs.filter(e => e.name === 'Impact');
  const rough = impacts.filter(e => !e.args.breached).length, breaches = impacts.filter(e => e.args.breached).length;
  let grade, sub, col;
  if (!impacts.length) { grade = 'No impacts recorded'; sub = 'Package handled within normal limits'; col = 'var(--green)'; }
  else if (breaches) { grade = 'Damage threshold breached'; sub = `Peak ${peakG.toFixed(2)} g exceeded the ${thr.toFixed(1)} g payout trigger`; col = 'var(--red)'; }
  else { grade = 'Rough handling'; sub = `Peak ${peakG.toFixed(2)} g. Below the ${thr.toFixed(1)} g payout trigger`; col = 'var(--amber)'; }
  $('grade').textContent = grade; $('grade').style.color = col; $('gradeSub').textContent = sub;
  const max = thr * 1.6;
  $('needle').style.left = `calc(${Math.min(peakG / max, 1) * 100}% - 2px)`;
  $('meter').style.background = `linear-gradient(90deg,#a9d8b8 0%,#a9d8b8 ${60 / 1.6}%,#f3d27a ${60 / 1.6}%,#f3d27a ${100 / 1.6}%,#f1a39b ${100 / 1.6}%)`;
  $('labThr').textContent = `payout ${thr.toFixed(1)} g`; $('labRough').textContent = `rough ${(thr * 0.6).toFixed(1)} g`;
  $('stPeak').textContent = peakG ? peakG.toFixed(2) + ' g' : '—'; $('stRough').textContent = rough; $('stBreach').textContent = breaches;
  $('stBreach').style.color = breaches ? 'var(--red)' : ''; $('stRough').style.color = rough ? 'var(--amber)' : '';
  $('dmgSrc').textContent = impacts.length ? `${impacts.length} signed reading${impacts.length > 1 ? 's' : ''}` : '';
  // bar chart
  const W = 400, H = 110, n = Math.max(impacts.length, 1), bw = Math.min(40, (W - 10) / n - 6);
  const yThr = H - (thr / max) * H;
  let svg = `<line x1="0" x2="${W}" y1="${yThr}" y2="${yThr}" stroke="#E84142" stroke-dasharray="6 5" stroke-width="2"/>`;
  svg += `<line x1="0" x2="${W}" y1="${H - (thr * 0.6 / max) * H}" y2="${H - (thr * 0.6 / max) * H}" stroke="#f5a623" stroke-dasharray="3 5" stroke-width="1.5"/>`;
  impacts.forEach((e, i) => {
    const g = Number(e.args.milliG) / 1000, h = Math.min(g / max, 1) * (H - 14), x = 6 + i * ((W - 10) / n);
    svg += `<rect x="${x}" y="${H - h}" width="${bw}" height="${h}" rx="4" fill="${e.args.breached ? '#E84142' : '#f5a623'}"/>`;
    svg += `<text x="${x + bw / 2}" y="${H - h - 3}" fill="#3a2a14" font-size="10" text-anchor="middle">${g.toFixed(1)}</text>`;
  });
  if (!impacts.length) svg += `<text x="${W / 2}" y="${H / 2}" fill="#8a7553" font-size="12" text-anchor="middle">no impact readings yet</text>`;
  $('bars').innerHTML = svg;
}

function renderTimeline(p, evs, id) {
  const items = [];
  for (const e of evs) {
    const a = e.args, t = fmtTime(tsOf(e)).split(', ');
    let title, sub = '', node = '';
    if (e.name === 'PolicyCreated') { title = 'Shipment booked & insured'; sub = `${a.origin} → ${a.destination} · ${trim0(fmt(a.payout, 3))} AVAX cover`; node = 'n-blue'; }
    else if (e.name === 'Checkpoint') {
      title = ['Label created', 'Picked up', 'Hub scan · in transit', 'Out for delivery', 'Delivered'][Number(a.stage)];
      const lat = Number(a.latE5) / 1e5, lon = Number(a.lonE5) / 1e5;
      sub = `${a.place}${lat || lon ? ` · ${lat.toFixed(4)}, ${lon.toFixed(4)}` : ''}`; node = 'n-green';
    }
    else if (e.name === 'Impact') {
      const g = (Number(a.milliG) / 1000).toFixed(2);
      title = a.breached ? `💥 Damage-level impact: ${g} g` : `⚠️ Rough handling: ${g} g`;
      sub = a.breached ? 'Exceeded payout threshold' : 'Logged, below payout threshold'; node = a.breached ? 'n-red' : 'n-amber';
    }
    else if (e.name === 'PaidOut') { title = `💸 Seller paid automatically: ${trim0(fmt(a.amount, 3))} AVAX`; sub = `To ${short(a.beneficiary)} · same transaction as the impact`; node = 'n-red'; }
    else if (e.name === 'Delivered') { if (a.safe) { title = 'Insurance closed: no claim'; sub = 'Reserved cover released back to the pool'; node = 'n-green'; } else continue; }
    else continue;
    items.push(`<li><div class="time">${t[0] || ''}<br>${t[1] || ''}</div><div class="node ${node}"></div><div class="ev"><b>${escapeHtml(title)}</b><span>${escapeHtml(sub)}</span><br>${link(e.hash, 'tx ' + e.hash.slice(0, 10) + '…')}</div></li>`);
  }
  $('timeline').innerHTML = items.reverse().join('') || '<li class="mut">No events yet</li>';
}

async function renderInsurance(p, evs, st) {
  const paid = evs.find(e => e.name === 'PaidOut');
  $('iCover').textContent = trim0(fmt(p.payout, 4)) + ' AVAX';
  $('iPrem').textContent = trim0(fmt(p.premium, 5)) + ' AVAX';
  $('iThr').textContent = `impact ≥ ${(Number(p.thresholdMilliG) / 1000).toFixed(1)} g`;
  $('iClaim').innerHTML = st === 2 ? `<span style="color:var(--red);font-weight:700">Paid automatically</span> · ${paid ? link(paid.hash, 'tx') : ''}` : st === 3 ? '<span style="color:var(--green)">Closed, no damage</span>' : 'Active: monitoring';
  const mine = signer && p.beneficiary.toLowerCase() === signer.address.toLowerCase();
  $('iBen').innerHTML = alink(p.beneficiary) + (mine ? ` <span class="mine">${wallet && wallet.core ? 'your Core wallet' : 'your wallet'}</span>` : ''); $('iSeller').innerHTML = alink(p.insurer);
  $('iOracle').innerHTML = alink(S.meta.oracle); $('iContract').innerHTML = alink(S.meta.addr);
  const bal = Number(ethers.formatEther(await reader.getBalance(p.beneficiary)));
  const el = $('custBal');
  if (prevBalAddr === p.beneficiary && prevBal !== null && bal > prevBal + 1e-9) {
    animate(el, prevBal, bal); el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump');
    $('custDelta').textContent = `+${(bal - prevBal).toFixed(4)} AVAX just now`;
  } else if (prevBalAddr !== p.beneficiary) { el.firstChild.nodeValue = bal.toFixed(4); $('custDelta').textContent = ''; }
  prevBal = bal; prevBalAddr = p.beneficiary;
}
function animate(el, from, to) {
  const s = performance.now();
  const tick = n => { const k = Math.min((n - s) / 1200, 1), e = 1 - Math.pow(1 - k, 3); el.firstChild.nodeValue = (from + (to - from) * e).toFixed(4); if (k < 1) requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
}

// ---------- map ----------
let map = null, layer = null;
function renderMap(p, evs, id) {
  if (!map) {
    map = L.map('map', { zoomControl: true, attributionControl: true }).setView([30.4, 69.3], 5);
    L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png', { maxZoom: 18, subdomains: 'abcd',
      attribution: '&copy; OpenStreetMap contributors &copy; CARTO' }).addTo(map);
    layer = L.layerGroup().addTo(map);
  }
  layer.clearLayers();
  const icon = (cls, html = '') => L.divIcon({ className: '', html: `<div class="${cls}">${html}</div>`, iconSize: null });
  const o = coordsOf(p.origin), d = coordsOf(p.destination), pts = [];
  if (o && d) {
    const plan = [o, ...hubsBetween(p.origin, p.destination).map(coordsOf), d];
    L.polyline(plan, { color: '#8b8b9a', weight: 2, dashArray: '6 8', opacity: .7 }).addTo(layer);
  }
  if (o) { L.marker(o, { icon: icon('pin o') }).bindTooltip('Origin: ' + esc(p.origin)).addTo(layer); pts.push(o); }
  if (d) { L.marker(d, { icon: icon('pin d') }).bindTooltip('Destination: ' + esc(p.destination)).addTo(layer); pts.push(d); }
  // traveled path through signed scans
  let pos = o, path = o ? [o] : [];
  const impactsAt = [];
  for (const e of evs) {
    if (e.name === 'Checkpoint') {
      const c = [Number(e.args.latE5) / 1e5, Number(e.args.lonE5) / 1e5];
      if (c[0] || c[1]) { pos = c; path.push(c); pts.push(c);
        L.marker(c, { icon: icon('pin c') }).bindTooltip(`${esc(e.args.place)}<br>${esc(fmtTime(tsOf(e)))}`).addTo(layer); }
    } else if (e.name === 'Impact' && pos) impactsAt.push({ pos, e });
  }
  if (path.length > 1) L.polyline(path, { color: '#2ecc71', weight: 4, opacity: .9 }).addTo(layer);
  const stackAt = {};
  impactsAt.forEach(({ pos: c, e }) => {
    const g = (Number(e.args.milliG) / 1000).toFixed(1), k = c.join(','), n = stackAt[k] = (stackAt[k] || 0) + 1;
    const html = `<div class="boom${e.args.breached ? '' : ' minor'}" style="transform:translate(16px, ${-12 - (n - 1) * 30}px)">${e.args.breached ? '💥 ' : '⚠️ '}${g} g</div>`;
    L.marker(c, { icon: L.divIcon({ className: '', html, iconSize: null }), zIndexOffset: 1000 + n }).addTo(layer);
  });
  if (pos && Number(p.stage) < 4) L.marker(pos, { icon: icon('truck', '🚚'), zIndexOffset: 900 }).bindTooltip('Current position').addTo(layer);
  if (pts.length > 1) map.fitBounds(L.latLngBounds(pts).pad(0.25)); else if (pts.length) map.setView(pts[0], 8);
  $('mapNote').textContent = `${evs.filter(e => e.name === 'Checkpoint').length} signed scans`;
  setTimeout(() => map.invalidateSize(), 50);
}

// ---------- overlay ----------
function showOverlay(e) {
  const a = e.args;
  $('oNo').textContent = trackingNo(a.id) + ' · ' + (S.policies[Number(a.id)]?.label || '');
  $('oAmt').textContent = '+' + trim0(fmt(a.amount, 4)) + ' AVAX';
  $('oSub').textContent = `Impact ${(Number(a.milliG) / 1000).toFixed(2)} g · paid to ${short(a.beneficiary)} · no claim form`;
  $('oTx').textContent = 'Avalanche tx ' + e.hash;
  $('overlay').classList.add('show');
  setTimeout(() => $('overlay').classList.remove('show'), 9000);
}

const escapeHtml = esc;

// ---------- search / follow ----------
$('searchForm').onsubmit = e => {
  e.preventDefault();
  const id = idFromTracking($('search').value) ?? (/^\d+$/.test($('search').value.trim()) ? Number($('search').value.trim()) : null);
  if (id === null || id < 0 || id >= S.policies.length) { $('search').value = ''; $('search').placeholder = 'Not found. Try PP-100000'; return; }
  selected = id; lastRenderSig = ''; render();
};
$('followBtn').onclick = () => { selected = null; lastRenderSig = ''; render(); };
if (qs.get('track')) { const id = idFromTracking(qs.get('track')); if (id !== null) selected = id; }

// ---------- boot ----------
(async () => {
  ABI = (await POP.loadArtifact()).abi; iface = new ethers.Interface(ABI);
  const saved = store.get('contract');
  if (saved && ethers.isAddress(saved)) setContract(saved);
  else { $('setup').classList.add('open'); $('netState').textContent = 'no contract yet. Open Setup'; }
  setInterval(refresh, 1500);
})();
