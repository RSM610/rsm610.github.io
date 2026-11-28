# POP (Proof-of-Pulse)

**Parcel insurance for sellers on Avalanche.** A sensor rides inside a fragile parcel and signs every scan and hit onto the Avalanche C-Chain. If the parcel takes a damaging impact in transit, the smart contract pays the seller automatically, in the same transaction. No claim form, no dispute.

Live site: https://rsm610.github.io/proof-of-pulse/

## How it works

1. **The seller insures the parcel.** On the tracking page they book it and pay a premium of at least 5% of the cover. The full cover is locked in the contract's pool before the parcel moves.
2. **A sensor rides inside the box.** In this build the sensor is an ordinary cell phone: `device.html` reads the phone's accelerometer through the browser's DeviceMotion API and signs every scan and impact with the phone's own key.
3. **Every reading goes on-chain.** Nobody can edit it afterwards: not the courier, not the seller, not us.
4. **Damage pays out automatically.** A hit at or above the damage limit set at booking (2.5 g in the demo) pays the seller's wallet in the same transaction.

## What's in this folder

| Path | What it is |
| --- | --- |
| `contracts/ProofOfPulse.sol` | The smart contract (Solidity) |
| `ProofOfPulse.json` | Compiled ABI and bytecode of that contract, used by the tracking page to deploy it |
| `index.html`, `landing.css`, `landing.js` | Landing page |
| `dashboard.html`, `dashboard.js` | Seller's tracking page: setup, booking, live map, impact chart, history |
| `device.html`, `device.js` | Sensor page: turns a phone into the signing sensor |
| `waitlist.html`, `waitlist.js` | Waitlist page |
| `common.js` | Shared helpers (cities, route hubs, tracking numbers, statuses) |
| `vendor/` | ethers.js, Leaflet and QR Code Generator, served locally |
| `test/` | Contract tests and the end-to-end browser test |

## The contract

`ProofOfPulse.sol`, Solidity `^0.8.20` (tested with solc 0.8.24, `evmVersion: paris`, optimizer on).

- `createPolicy(...)`: the seller books a parcel, names the payout wallet, and pays the premium. Locks the full cover from the pool.
- `logCheckpoint(...)`: the sensor records a scan with its place.
- `reportImpact(...)`: the sensor reports a hit; at or above the limit it pays out in the same transaction.
- `markDelivered(...)`: final scan at the door; releases the locked cover if there was no payout.
- `fund()`, `withdraw()`, `setOracle()`: pool and sensor management by the owner.

Rules enforced in code:

- Only the registered sensor (the "oracle") can report scans and impacts.
- Premium must be at least 5% of the cover; damage limit at least 1.2 g.
- A parcel can only be booked if the pool has enough unlocked money for its full payout.
- A parcel is marked paid before money moves, so it can never pay twice.
- No payouts after delivery.
- The owner can only withdraw money that isn't locked for active parcels.

## Run the tests

```bash
npm install
npm test            # compiles the contract and runs 22 contract tests on a local Ganache chain
```

`test/e2e.py` is a full browser run with Playwright, from booking a parcel to the payout. It needs a local chain on port 8545 (chain ID 43113) and this folder served on port 8000.

## Security notes

- Every page has a strict content security policy: only its own scripts run.
- All text read from the chain is escaped before it's shown.
- Pages refuse to load inside other sites.
- The sensor's key is created on the device and never sent anywhere.
- **Testnet only.** The phone keeps its sensor key in browser storage, so never use a wallet with real funds. Production would use a secure chip that can't reveal its key.

## Status

Live on the Avalanche Fuji testnet. Not audited. Built for BASECAMP 2026.
