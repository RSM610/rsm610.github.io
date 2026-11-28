// Local tests against an in-process ganache chain
const ganache = require('ganache');
const { ethers } = require('ethers');
const assert = require('assert');
const { abi, bytecode } = require('../build/ProofOfPulse.json');

const E = ethers.parseEther;
const LHR = [3152040, 7435870], KHI = [2486070, 6700110];
(async () => {
  const g = ganache.provider({ logging: { quiet: true }, wallet: { totalAccounts: 5 }, chain: { vmErrorsOnRPCResponse: true } });
  const provider = new ethers.BrowserProvider(g);
  const [owner, oracle, seller, customer, rando] = await Promise.all([0,1,2,3,4].map(i => provider.getSigner(i)));
  const cAddr = await customer.getAddress();

  const C = await new ethers.ContractFactory(abi, bytecode, owner).deploy(await oracle.getAddress(), { value: E('1') });
  await C.waitForDeployment();
  let pass = 0; const ok = (m) => { pass++; console.log('  ✓', m); };
  const create = (payout, thr, val, who = seller) => C.connect(who).createPolicy(cAddr, payout, thr, 'Ceramic set', 'Lahore', 'Karachi', { value: val });

  assert.ok((await C.deployBlock()) > 0n); ok('deployBlock recorded');
  await assert.rejects(C.connect(seller).createPolicy.staticCall(cAddr, E('0.1'), 2500, 'x', 'a', 'b', { value: E('0.001') }), /premium too low/); ok('rejects low premium');
  await assert.rejects(C.connect(seller).createPolicy.staticCall(cAddr, E('0.1'), 1000, 'x', 'a', 'b', { value: E('0.005') }), /threshold too low/); ok('rejects threshold < 1.2g');
  await assert.rejects(C.connect(seller).createPolicy.staticCall(cAddr, E('5'), 2500, 'x', 'a', 'b', { value: E('0.25') }), /pool too small/); ok('solvency check');

  await assert.rejects(C.connect(seller).createPolicy.staticCall(cAddr, E('0.1'), 2500, 'x'.repeat(81), 'a', 'b', { value: E('0.005') }), /text too long/); ok('rejects oversized text');
  await (await create(E('0.1'), 2500, E('0.005'))).wait();
  let p = await C.getPolicy(0);
  assert.equal(p.origin, 'Lahore'); assert.equal(p.destination, 'Karachi'); assert.equal(await C.reserved(), E('0.1')); ok('policy created with route, payout reserved');

  await assert.rejects(C.connect(rando).logCheckpoint.staticCall(0, 1, 'x', 0, 0), /not oracle/); ok('non-oracle cannot scan');
  await assert.rejects(C.connect(oracle).logCheckpoint.staticCall(0, 4, 'x', 0, 0), /bad stage/); ok('delivered only via markDelivered');
  await (await C.connect(oracle).logCheckpoint(0, 1, 'Lahore Hub', ...LHR)).wait();
  await (await C.connect(oracle).logCheckpoint(0, 2, 'Multan Sort Center', 3015750, 7152490)).wait();
  p = await C.getPolicy(0); assert.equal(p.stage, 2n); assert.equal(p.scans, 2n); ok('scans update stage');

  await assert.rejects(C.connect(rando).reportImpact.staticCall(0, 9000), /not oracle/); ok('non-oracle cannot report');
  await (await C.connect(oracle).reportImpact(0, 1800)).wait();
  p = await C.getPolicy(0); assert.equal(p.status, 1n); assert.equal(p.peakMilliG, 1800n); assert.equal(p.impacts, 1n); ok('rough handling logged, no payout');

  const before = await provider.getBalance(cAddr);
  const rc = await (await C.connect(oracle).reportImpact(0, 3400)).wait();
  assert.equal((await provider.getBalance(cAddr)) - before, E('0.1')); ok('breach pays beneficiary exactly 0.1');
  assert.ok(rc.logs.some(l => C.interface.parseLog(l)?.name === 'PaidOut')); ok('PaidOut event emitted');
  p = await C.getPolicy(0); assert.equal(p.status, 2n); assert.equal(await C.reserved(), 0n); assert.equal(await C.totalPaidOut(), E('0.1')); ok('status PaidOut, reserve released, total tracked');
  await assert.rejects(C.connect(oracle).reportImpact.staticCall(0, 9000), /not active/); ok('no double payout');

  await (await C.connect(oracle).logCheckpoint(0, 3, 'Karachi Depot', ...KHI)).wait(); ok('damaged parcel can still be tracked');
  await (await C.connect(oracle).markDelivered(0, 'Customer door', ...KHI)).wait();
  p = await C.getPolicy(0); assert.equal(p.stage, 4n); assert.equal(p.status, 2n); ok('delivered after payout keeps PaidOut status');
  await assert.rejects(C.connect(oracle).logCheckpoint.staticCall(0, 2, 'x', 0, 0), /already delivered/); ok('no scans after delivery');

  await (await create(E('0.1'), 2500, E('0.005'))).wait();
  await (await C.connect(oracle).markDelivered(1, 'Door', ...KHI)).wait();
  p = await C.getPolicy(1); assert.equal(p.status, 3n); assert.equal(await C.reserved(), 0n); ok('safe delivery releases reserve');

  await assert.rejects(C.connect(rando).setOracle.staticCall(cAddr), /not owner/); ok('only owner sets oracle');
  const free = await C.freeLiquidity();
  await assert.rejects(C.withdraw.staticCall(free + 1n), /funds reserved/); ok('cannot withdraw beyond free liquidity');
  await (await C.withdraw(free)).wait(); ok('owner withdraws free liquidity');

  console.log(`\nAll ${pass} tests passed`);
})().catch(e => { console.error(e); process.exit(1); });
