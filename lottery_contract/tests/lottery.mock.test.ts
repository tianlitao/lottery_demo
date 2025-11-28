import { hexFrom, Transaction, hashTypeToBytes } from '@ckb-ccc/core';
import { readFileSync } from 'fs';
import { Resource, Verifier, DEFAULT_SCRIPT_ALWAYS_SUCCESS, DEFAULT_SCRIPT_CKB_JS_VM, createHeaderViewTemplate } from 'ckb-testtool';

describe('lottery contract', () => {
  test('should execute successfully', async () => {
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

    const winnerCapacity = 1000n * 100_000_000n;
    const lockHash = alwaysSuccessScript.hash();
    const inputWinner = resource.mockCell(
      alwaysSuccessScript,
      mainScript,
      hexFrom('0x00' + hexFrom(lockHash).slice(2)),
      winnerCapacity,
    );
    const inputLoser = resource.mockCell(
      alwaysSuccessScript,
      mainScript,
      hexFrom('0x01' + hexFrom(lockHash).slice(2)),
      winnerCapacity,
    );
    tx.inputs.push(Resource.createCellInput(inputWinner));
    tx.inputs.push(Resource.createCellInput(inputLoser));

    const header0 = createHeaderViewTemplate();
    header0.number = '0x1';
    const header0Hash = resource.mockHeader(header0, '0x', [inputWinner, inputLoser]);

    const header1 = createHeaderViewTemplate();
    header1.number = '0x2';
    const header1Hash = resource.mockHeader(header1, '0x', []);
    tx.headerDeps.push(header0Hash);
    tx.headerDeps.push(header1Hash);

    tx.outputs.push(Resource.createCellOutput(alwaysSuccessScript, mainScript, winnerCapacity * 2n));
    tx.outputsData.push(hexFrom('0x'));

    const verifier = Verifier.from(resource, tx);
    verifier.setWasmDebuggerEnabled(true);
    await verifier.verifySuccess(true);
  });
});
