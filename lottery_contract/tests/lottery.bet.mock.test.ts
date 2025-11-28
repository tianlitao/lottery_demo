import { hexFrom, Transaction, hashTypeToBytes } from '@ckb-ccc/core';
import { readFileSync } from 'fs';
import { Resource, Verifier, DEFAULT_SCRIPT_ALWAYS_SUCCESS, DEFAULT_SCRIPT_CKB_JS_VM } from 'ckb-testtool';

describe('lottery contract bet', () => {
  test('bet output without group inputs should pass', async () => {
    const resource = Resource.default();
    const tx = Transaction.default();

    const mainScript = resource.deployCell(hexFrom(readFileSync(DEFAULT_SCRIPT_CKB_JS_VM)), tx, false);
    const alwaysSuccessScript = resource.deployCell(hexFrom(readFileSync(DEFAULT_SCRIPT_ALWAYS_SUCCESS)), tx, false);
    const contractScript = resource.deployCell(hexFrom(readFileSync('dist/lottery.bc')), tx, false);

    mainScript.args = hexFrom(
      '0x0000' +
        contractScript.codeHash.slice(2) +
        hexFrom(hashTypeToBytes(contractScript.hashType)).slice(2) +
        '0000000000000000000000000000000000000000000000000000000000000000',
    );

    const capacity = 1000n * 100_000_000n;
    const lockHash = alwaysSuccessScript.hash();
    const output = Resource.createCellOutput(alwaysSuccessScript, mainScript, capacity);
    tx.outputs.push(output);
    tx.outputsData.push(hexFrom('0x00' + hexFrom(lockHash).slice(2)));

    const verifier = Verifier.from(resource, tx);
    await verifier.verifySuccess(true);
  });
});

