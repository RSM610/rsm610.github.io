// Compiles the contract and writes build/ProofOfPulse.json (abi + bytecode)
const solc = require('solc');
const fs = require('fs');
const path = require('path');

const src = fs.readFileSync(path.join(__dirname, '../contracts/ProofOfPulse.sol'), 'utf8');
const input = {
  language: 'Solidity',
  sources: { 'ProofOfPulse.sol': { content: src } },
  settings: {
    optimizer: { enabled: true, runs: 200 },
    evmVersion: 'paris', // safest target for Avalanche C-Chain
    outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object'] } },
  },
};
const out = JSON.parse(solc.compile(JSON.stringify(input)));
const errs = (out.errors || []).filter(e => e.severity === 'error');
(out.errors || []).forEach(e => console.log(e.formattedMessage));
if (errs.length) process.exit(1);
const c = out.contracts['ProofOfPulse.sol'].ProofOfPulse;
fs.mkdirSync(path.join(__dirname, '../build'), { recursive: true });
fs.writeFileSync(path.join(__dirname, '../build/ProofOfPulse.json'),
  JSON.stringify({ abi: c.abi, bytecode: '0x' + c.evm.bytecode.object }, null, 2));
console.log('compiled, bytecode bytes:', c.evm.bytecode.object.length / 2);
